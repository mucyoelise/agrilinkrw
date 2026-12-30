"""Community rules: who may post, what is public, reports and moderation (DEC-47 to DEC-50).

Moderators are platform staff (``is_staff``, DEC-13). Every moderator decision writes a
``ModerationAction`` row and an audit log line. Hidden content is kept, never deleted.
"""

import logging

from django.db import IntegrityError, transaction
from django.db.models import Count, Q
from django.utils import timezone
from django.utils.text import format_lazy
from django.utils.translation import gettext_lazy as _
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError

from apps.community.models import (
    Answer,
    Article,
    ArticleStatus,
    ContentLanguage,
    ExpertProfile,
    ModerationAction,
    ModerationActionType,
    Question,
    Report,
    ReportStatus,
)
from apps.marketplace.services import notify

audit = logging.getLogger("agrilink.audit")

KINDS = {"article": Article, "question": Question, "answer": Answer}


def is_moderator(user) -> bool:
    return bool(user and user.is_authenticated and user.is_staff)


def require_moderator(user) -> None:
    if not is_moderator(user):
        raise PermissionDenied(_("Only AgriLink moderators can do this."))


def active_expert(user) -> ExpertProfile | None:
    if not user or not user.is_authenticated:
        return None
    return ExpertProfile.objects.filter(user=user, revoked_at__isnull=True).first()


def require_expert(user) -> ExpertProfile:
    expert = active_expert(user)
    if expert is None:
        raise PermissionDenied(_("Only AgriLink experts can write articles."))
    return expert


# --- Public visibility ------------------------------------------------------------------------
def public_articles():
    return Article.objects.filter(status=ArticleStatus.PUBLISHED, hidden_at__isnull=True)


def public_questions():
    return Question.objects.filter(hidden_at__isnull=True)


def public_answers():
    return Answer.objects.filter(hidden_at__isnull=True, question__hidden_at__isnull=True)


def experts_by_user(user_ids) -> dict[int, str]:
    """Active experts' fields, for the badge next to author names."""
    return dict(
        ExpertProfile.objects.filter(
            user_id__in=set(user_ids), revoked_at__isnull=True
        ).values_list("user_id", "field")
    )


# --- Posting ----------------------------------------------------------------------------------
def save_article(user, data: dict, article: Article | None = None) -> Article:
    require_expert(user)
    if article is not None and article.hidden_at is not None:
        raise PermissionDenied(_("This article was hidden by a moderator and can't be edited."))
    article = article or Article(author=user)
    for field, value in data.items():
        setattr(article, field, value)
    if article.status == ArticleStatus.PUBLISHED and article.published_at is None:
        article.published_at = timezone.now()
    # A language review covers the text that was reviewed: any text change clears it.
    if article.pk and {"title", "summary", "body", "language"} & set(data):
        article.language_reviewed_at = None
        article.language_reviewed_by = None
    article.save()
    audit.info(
        "community.article_saved article=%s status=%s by=%s", article.pk, article.status, user.pk
    )
    return article


def edit_own(obj, user, data: dict):
    if obj.author_id != user.pk:
        raise PermissionDenied(_("You can only edit what you wrote."))
    if obj.hidden_at is not None:
        raise PermissionDenied(_("This was hidden by a moderator and can't be edited."))
    for field, value in data.items():
        setattr(obj, field, value)
    obj.save()
    return obj


def ask(user, data: dict) -> Question:
    question = Question.objects.create(author=user, last_activity_at=timezone.now(), **data)
    audit.info("community.question question=%s by=%s", question.pk, user.pk)
    return question


@transaction.atomic
def answer(question: Question, user, body: str, language: str) -> Answer:
    question = Question.objects.select_for_update().select_related("author").get(pk=question.pk)
    if question.hidden_at is not None:
        raise NotFound()
    item = Answer.objects.create(question=question, author=user, body=body, language=language)
    question.last_activity_at = item.created_at
    question.save(update_fields=["last_activity_at"])
    audit.info("community.answer answer=%s question=%s by=%s", item.pk, question.pk, user.pk)
    if question.author_id != user.pk:
        author, title, qid = question.author, question.title, question.pk
        transaction.on_commit(
            lambda: notify(
                author,
                _("New answer"),
                format_lazy(_("Someone answered your question “{title}”."), title=title),
                f"/community/questions/{qid}",
            )
        )
    return item


# --- Reports ----------------------------------------------------------------------------------
def report(user, target, reason: str, note: str) -> tuple[Report, bool]:
    """Report visible content. A repeat report by the same user returns the open one."""
    if target.author_id == user.pk:
        raise ValidationError({"detail": _("You can't report your own post.")})
    kind = type(target).__name__.lower()
    existing = Report.objects.filter(
        reporter=user, status=ReportStatus.OPEN, **{kind: target}
    ).first()
    if existing is not None:
        return existing, False
    try:
        with transaction.atomic():
            item = Report.objects.create(reporter=user, reason=reason, note=note, **{kind: target})
    except IntegrityError:  # a parallel duplicate
        return Report.objects.get(reporter=user, status=ReportStatus.OPEN, **{kind: target}), False
    audit.info(
        "community.report report=%s %s=%s reason=%s by=%s",
        item.pk,
        kind,
        target.pk,
        reason,
        user.pk,
    )
    return item, True


# --- Moderation -------------------------------------------------------------------------------
def get_target(kind: str, pk: int):
    model = KINDS.get(kind)
    if model is None:
        raise NotFound()
    obj = model.objects.select_for_update().filter(pk=pk).first()
    if obj is None:
        raise NotFound()
    return obj


def _log(moderator, action: str, target, reason: str = "") -> None:
    kind = type(target).__name__.lower()
    ModerationAction.objects.create(
        moderator=moderator, action=action, reason=reason[:300], **{kind: target}
    )
    audit.info(
        "community.moderation action=%s %s=%s reason=%r by=%s",
        action,
        kind,
        target.pk,
        reason,
        moderator.pk,
    )


def _resolve_reports(target, moderator, status: str) -> int:
    kind = type(target).__name__.lower()
    return Report.objects.filter(status=ReportStatus.OPEN, **{kind: target}).update(
        status=status, resolved_at=timezone.now(), resolved_by=moderator
    )


@transaction.atomic
def moderate(moderator, kind: str, pk: int, action: str, reason: str):
    require_moderator(moderator)
    target = get_target(kind, pk)
    if action == ModerationActionType.HIDE:
        if not reason:
            raise ValidationError({"reason": [_("Give a reason; the author sees it.")]})
        closed = _resolve_reports(target, moderator, ReportStatus.ACTIONED)
        if target.hidden_at is not None:
            if closed:
                _log(moderator, action, target, reason)  # late reports on hidden content
            return target
        target.hidden_at = timezone.now()
        target.hidden_reason = reason
        target.save(update_fields=["hidden_at", "hidden_reason", "updated_at"])
    elif action == ModerationActionType.RESTORE:
        if target.hidden_at is None:
            return target
        target.hidden_at = None
        target.hidden_reason = ""
        target.save(update_fields=["hidden_at", "hidden_reason", "updated_at"])
    elif action == ModerationActionType.DISMISS:
        if _resolve_reports(target, moderator, ReportStatus.DISMISSED) == 0:
            return target
    elif action == ModerationActionType.LANGUAGE_REVIEWED:
        if kind != "article" or target.language != ContentLanguage.RW:
            raise ValidationError({"detail": _("Only Kinyarwanda articles get a language review.")})
        if target.language_reviewed_at is not None:
            return target
        target.language_reviewed_at = timezone.now()
        target.language_reviewed_by = moderator
        target.save(update_fields=["language_reviewed_at", "language_reviewed_by", "updated_at"])
    else:
        raise ValidationError({"action": [_("Unknown action.")]})
    _log(moderator, action, target, reason)
    return target


def moderation_queue():
    """Items with open reports, most reported first."""
    rows = []
    for kind, model in KINDS.items():
        qs = (
            model.objects.annotate(
                open_reports=Count("reports", filter=Q(reports__status=ReportStatus.OPEN))
            )
            .filter(open_reports__gt=0)
            .select_related("author")
        )
        rows += [(kind, obj) for obj in qs]
    rows.sort(key=lambda row: (-row[1].open_reports, row[1].pk))
    return rows


def open_report_count() -> int:
    return Report.objects.filter(status=ReportStatus.OPEN).count()

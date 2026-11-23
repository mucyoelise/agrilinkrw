"""Community knowledge (Phase 6b, DEC-47 to DEC-50).

- **Experts** are users that platform admins approved, with a stated field. The badge says
  "AgriLink expert · <field>", never a government certification.
- **Articles** are written by experts only; **questions** and **answers** by any signed-in user
  with a confirmed email. Everything is plain text (rendered as text, never HTML).
- Users **report** content; **moderators** (platform staff, ``is_staff``) hide or restore it.
  Every moderator decision is a ``ModerationAction`` row (audit log). Hidden content
  disappears from public pages but is kept.
- Content can be English or Kinyarwanda. Moderators can mark a Kinyarwanda article as
  language-reviewed (CK-03).
"""

from django.conf import settings
from django.contrib.postgres.fields import ArrayField
from django.db import models
from django.db.models import Q


class Topic(models.TextChoices):
    CROPS = "crops", "Crop growing"
    SOIL = "soil", "Soil and fertility"
    PESTS = "pests", "Pests and crop diseases"
    LIVESTOCK = "livestock", "Livestock keeping"
    ANIMAL_HEALTH = "animal_health", "Animal health"
    POST_HARVEST = "post_harvest", "Harvest and storage"
    MARKETS = "markets", "Markets and prices"
    EQUIPMENT = "equipment", "Tools and equipment"
    FARM_BUSINESS = "farm_business", "Farm records and money"
    CLIMATE = "climate", "Weather and climate"
    OTHER = "other", "Other"


class ContentLanguage(models.TextChoices):
    EN = "en", "English"
    RW = "rw", "Kinyarwanda"


class ExpertField(models.TextChoices):
    AGRONOMIST = "agronomist", "Agronomist"
    VETERINARIAN = "veterinarian", "Veterinarian"
    EXTENSION = "extension", "Extension officer"
    OTHER = "other", "Other specialist"


MAX_TOPICS = 3


class ExpertProfile(models.Model):
    """Granted by platform admins in the Django admin only."""

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="expert_profile"
    )
    field = models.CharField(max_length=16, choices=ExpertField.choices)
    note = models.CharField(
        max_length=200, blank=True, default="", help_text="Internal: how the admin checked this."
    )
    approved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name="+"
    )
    approved_at = models.DateTimeField(auto_now_add=True)
    revoked_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=Q(field__in=ExpertField.values), name="community_expert_field_valid"
            ),
        ]

    def __str__(self) -> str:
        return f"Expert {self.user_id} ({self.field})"

    @property
    def active(self) -> bool:
        return self.revoked_at is None


class ModeratedContent(models.Model):
    """Shared fields: author, language, topics, moderation state."""

    author = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    language = models.CharField(
        max_length=2, choices=ContentLanguage.choices, default=ContentLanguage.EN
    )
    hidden_at = models.DateTimeField(null=True, blank=True)
    hidden_reason = models.CharField(max_length=300, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        abstract = True


class ArticleStatus(models.TextChoices):
    DRAFT = "draft", "Draft"
    PUBLISHED = "published", "Published"


class Article(ModeratedContent):
    title = models.CharField(max_length=150)
    summary = models.CharField(max_length=300)
    body = models.TextField(max_length=20000)
    topics = ArrayField(models.CharField(max_length=16, choices=Topic.choices))
    status = models.CharField(
        max_length=16, choices=ArticleStatus.choices, default=ArticleStatus.DRAFT
    )
    published_at = models.DateTimeField(null=True, blank=True)
    language_reviewed_at = models.DateTimeField(null=True, blank=True)
    language_reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )

    class Meta:
        ordering = ["-published_at", "-id"]
        constraints = [
            models.CheckConstraint(
                condition=Q(status__in=ArticleStatus.values), name="community_article_status"
            ),
            models.CheckConstraint(
                condition=Q(language__in=ContentLanguage.values),
                name="community_article_language",
            ),
            models.CheckConstraint(
                condition=~Q(status=ArticleStatus.PUBLISHED) | Q(published_at__isnull=False),
                name="community_article_published_has_date",
            ),
            models.CheckConstraint(condition=~Q(topics=[]), name="community_article_has_topic"),
            models.CheckConstraint(
                condition=Q(language_reviewed_at__isnull=True) | Q(language=ContentLanguage.RW),
                name="community_article_review_only_rw",
            ),
        ]

    def __str__(self) -> str:
        return self.title


class Question(ModeratedContent):
    title = models.CharField(max_length=150)
    body = models.TextField(max_length=4000)
    topics = ArrayField(models.CharField(max_length=16, choices=Topic.choices))
    last_activity_at = models.DateTimeField()

    class Meta:
        ordering = ["-last_activity_at", "-id"]
        constraints = [
            models.CheckConstraint(
                condition=Q(language__in=ContentLanguage.values),
                name="community_question_language",
            ),
            models.CheckConstraint(condition=~Q(topics=[]), name="community_question_has_topic"),
        ]

    def __str__(self) -> str:
        return self.title


class Answer(ModeratedContent):
    question = models.ForeignKey(Question, on_delete=models.PROTECT, related_name="answers")
    body = models.TextField(max_length=4000)

    class Meta:
        ordering = ["created_at", "id"]
        constraints = [
            models.CheckConstraint(
                condition=Q(language__in=ContentLanguage.values),
                name="community_answer_language",
            ),
        ]

    def __str__(self) -> str:
        return f"Answer {self.pk} to question {self.question_id}"


class ReportReason(models.TextChoices):
    SPAM = "spam", "Spam or advertising"
    HARMFUL = "harmful", "Dangerous or harmful advice"
    WRONG = "wrong", "Wrong or misleading information"
    ABUSE = "abuse", "Insulting or abusive"
    PRIVATE = "private", "Shares someone's private information"
    OTHER = "other", "Something else"


class ReportStatus(models.TextChoices):
    OPEN = "open", "Waiting for a moderator"
    ACTIONED = "actioned", "Content hidden"
    DISMISSED = "dismissed", "Dismissed"


def _one_target():
    return (
        Q(article__isnull=False, question__isnull=True, answer__isnull=True)
        | Q(article__isnull=True, question__isnull=False, answer__isnull=True)
        | Q(article__isnull=True, question__isnull=True, answer__isnull=False)
    )


class Report(models.Model):
    reporter = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+"
    )
    article = models.ForeignKey(
        Article, on_delete=models.CASCADE, null=True, blank=True, related_name="reports"
    )
    question = models.ForeignKey(
        Question, on_delete=models.CASCADE, null=True, blank=True, related_name="reports"
    )
    answer = models.ForeignKey(
        Answer, on_delete=models.CASCADE, null=True, blank=True, related_name="reports"
    )
    reason = models.CharField(max_length=16, choices=ReportReason.choices)
    note = models.CharField(max_length=500, blank=True, default="")
    status = models.CharField(
        max_length=16, choices=ReportStatus.choices, default=ReportStatus.OPEN
    )
    resolved_at = models.DateTimeField(null=True, blank=True)
    resolved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at", "id"]
        constraints = [
            models.CheckConstraint(condition=_one_target(), name="community_report_one_target"),
            models.CheckConstraint(
                condition=Q(reason__in=ReportReason.values), name="community_report_reason"
            ),
            models.CheckConstraint(
                condition=Q(status=ReportStatus.OPEN, resolved_at__isnull=True)
                | (~Q(status=ReportStatus.OPEN) & Q(resolved_at__isnull=False)),
                name="community_report_resolved_when_closed",
            ),
            # One open report per user and item (repeat reports are idempotent).
            models.UniqueConstraint(
                "reporter",
                "article",
                condition=Q(status="open", article__isnull=False),
                name="community_report_once_article",
            ),
            models.UniqueConstraint(
                "reporter",
                "question",
                condition=Q(status="open", question__isnull=False),
                name="community_report_once_question",
            ),
            models.UniqueConstraint(
                "reporter",
                "answer",
                condition=Q(status="open", answer__isnull=False),
                name="community_report_once_answer",
            ),
        ]

    def __str__(self) -> str:
        return f"Report {self.pk} ({self.reason})"


class ModerationActionType(models.TextChoices):
    HIDE = "hide", "Hidden"
    RESTORE = "restore", "Restored"
    DISMISS = "dismiss", "Reports dismissed"
    LANGUAGE_REVIEWED = "language_reviewed", "Kinyarwanda reviewed"


class ModerationAction(models.Model):
    """Audit log of moderator decisions. Never edited or deleted."""

    moderator = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+"
    )
    action = models.CharField(max_length=20, choices=ModerationActionType.choices)
    article = models.ForeignKey(
        Article, on_delete=models.PROTECT, null=True, blank=True, related_name="moderation"
    )
    question = models.ForeignKey(
        Question, on_delete=models.PROTECT, null=True, blank=True, related_name="moderation"
    )
    answer = models.ForeignKey(
        Answer, on_delete=models.PROTECT, null=True, blank=True, related_name="moderation"
    )
    reason = models.CharField(max_length=300, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        constraints = [
            models.CheckConstraint(condition=_one_target(), name="community_action_one_target"),
            models.CheckConstraint(
                condition=Q(action__in=ModerationActionType.values),
                name="community_action_valid",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.action} by {self.moderator_id}"

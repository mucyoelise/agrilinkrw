"""Community endpoints under ``/api/v1/community/`` (Phase 6b).

Public: published articles, questions and answers that are not hidden. Signed in with a
confirmed email: ask, answer, report. Experts: write articles. Moderators (staff): the report
queue, hide/restore/dismiss, Kinyarwanda review, and the moderation log.
"""

from django.db.models import Count, Q
from django.http import Http404
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema, inline_serializer
from rest_framework import serializers, status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response

from apps.community import services
from apps.community.models import (
    Article,
    ContentLanguage,
    ModerationAction,
    Report,
    ReportStatus,
    Topic,
)
from apps.community.serializers import (
    AnswerInputSerializer,
    AnswerSerializer,
    ArticleDetailSerializer,
    ArticleInputSerializer,
    ArticleListSerializer,
    ModerationInputSerializer,
    MyArticleSerializer,
    QuestionDetailSerializer,
    QuestionInputSerializer,
    QuestionListSerializer,
    ReportInputSerializer,
)
from apps.farms.scoped import choice_param
from apps.marketplace.serializers import buyer_label
from apps.marketplace.services import require_confirmed_email
from apps.marketplace.views import MarketView


class CommunityView(MarketView):
    throttle_scope = "community"

    def context_for(self, objects) -> dict:
        context = self.get_serializer_context()
        context["experts"] = services.experts_by_user(o.author_id for o in objects)
        return context

    def page_of(self, queryset, serializer_class) -> Response:
        page = self.paginate_queryset(queryset)
        data = serializer_class(page, many=True, context=self.context_for(page)).data
        return self.get_paginated_response(data)


def _filter(request, qs, text_fields):
    if q := request.query_params.get("q", "").strip()[:100]:
        for word in q.split()[:5]:
            cond = Q()
            for field in text_fields:
                cond |= Q(**{f"{field}__icontains": word})
            qs = qs.filter(cond)
    if topic := choice_param(request, "topic", Topic.values):
        qs = qs.filter(topics__contains=[topic])
    if language := choice_param(request, "language", ContentLanguage.values):
        qs = qs.filter(language=language)
    return qs


FILTERS = [
    OpenApiParameter("q", OpenApiTypes.STR),
    OpenApiParameter("topic", OpenApiTypes.STR, enum=Topic.values),
    OpenApiParameter("language", OpenApiTypes.STR, enum=ContentLanguage.values),
]


class CommunityMeView(CommunityView):
    permission_classes = [IsAuthenticated]
    serializer_class = None

    @extend_schema(
        summary="My community roles: moderator, expert field, open reports (moderators)",
        responses=inline_serializer(
            "CommunityMe",
            fields={
                "is_moderator": serializers.BooleanField(),
                "expert_field": serializers.CharField(allow_null=True),
                "open_reports": serializers.IntegerField(allow_null=True),
            },
        ),
    )
    def get(self, request: Request) -> Response:
        expert = services.active_expert(request.user)
        moderator = services.is_moderator(request.user)
        return Response(
            {
                "is_moderator": moderator,
                "expert_field": expert.field if expert else None,
                "open_reports": services.open_report_count() if moderator else None,
            }
        )


# --- Articles ---------------------------------------------------------------------------------
class ArticleListView(CommunityView):
    permission_classes = [AllowAny]
    serializer_class = ArticleListSerializer

    @extend_schema(
        summary="Published articles (public)",
        parameters=FILTERS,
        responses=ArticleListSerializer(many=True),
    )
    def get(self, request: Request) -> Response:
        qs = _filter(request, services.public_articles(), ["title", "summary", "body"])
        return self.page_of(
            qs.select_related("author").order_by("-published_at", "-id"), ArticleListSerializer
        )


class ArticleDetailView(CommunityView):
    permission_classes = [AllowAny]
    serializer_class = ArticleDetailSerializer

    @extend_schema(summary="A published article (public)")
    def get(self, request: Request, article_id: int) -> Response:
        article = services.public_articles().select_related("author").filter(pk=article_id).first()
        if article is None:
            raise Http404
        return Response(ArticleDetailSerializer(article, context=self.context_for([article])).data)


class MyArticlesView(CommunityView):
    permission_classes = [IsAuthenticated]
    serializer_class = ArticleInputSerializer

    @extend_schema(
        summary="My articles, all statuses (experts)", responses=MyArticleSerializer(many=True)
    )
    def get(self, request: Request) -> Response:
        services.require_expert(request.user)
        qs = Article.objects.filter(author=request.user).select_related("author")
        return self.page_of(qs.order_by("-updated_at", "-id"), MyArticleSerializer)

    @extend_schema(summary="Write an article (experts only)", responses=MyArticleSerializer)
    def post(self, request: Request) -> Response:
        services.require_expert(request.user)
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        article = services.save_article(request.user, serializer.validated_data)
        return Response(
            MyArticleSerializer(article, context=self.context_for([article])).data,
            status=status.HTTP_201_CREATED,
        )


class MyArticleDetailView(CommunityView):
    permission_classes = [IsAuthenticated]
    serializer_class = ArticleInputSerializer

    def _article(self, article_id) -> Article:
        article = Article.objects.filter(pk=article_id, author=self.request.user).first()
        if article is None:
            raise Http404
        return article

    @extend_schema(summary="One of my articles", responses=MyArticleSerializer)
    def get(self, request: Request, article_id: int) -> Response:
        article = self._article(article_id)
        return Response(MyArticleSerializer(article, context=self.context_for([article])).data)

    @extend_schema(summary="Edit, publish or unpublish my article", responses=MyArticleSerializer)
    def patch(self, request: Request, article_id: int) -> Response:
        article = self._article(article_id)
        serializer = self.get_serializer(data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        article = services.save_article(request.user, serializer.validated_data, article)
        return Response(MyArticleSerializer(article, context=self.context_for([article])).data)


# --- Questions and answers --------------------------------------------------------------------
def _answers(question):
    return services.public_answers().filter(question=question).select_related("author")


class QuestionListView(CommunityView):
    permission_classes = [AllowAny]
    serializer_class = QuestionInputSerializer

    def get_permissions(self):
        return [IsAuthenticated()] if self.request.method == "POST" else [AllowAny()]

    @extend_schema(
        summary="Questions (public)",
        parameters=[*FILTERS, OpenApiParameter("unanswered", OpenApiTypes.BOOL)],
        responses=QuestionListSerializer(many=True),
    )
    def get(self, request: Request) -> Response:
        qs = _filter(request, services.public_questions(), ["title", "body"]).annotate(
            answer_count=Count("answers", filter=Q(answers__hidden_at__isnull=True))
        )
        if request.query_params.get("unanswered") in ("1", "true"):
            qs = qs.filter(answer_count=0)
        return self.page_of(
            qs.select_related("author").order_by("-last_activity_at", "-id"),
            QuestionListSerializer,
        )

    @extend_schema(summary="Ask a question (confirmed email)", responses=QuestionDetailSerializer)
    def post(self, request: Request) -> Response:
        require_confirmed_email(request.user)
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        question = services.ask(request.user, serializer.validated_data)
        return _question_response(self, question.pk, status.HTTP_201_CREATED)


def _question_response(view, question_id, code=status.HTTP_200_OK) -> Response:
    question = (
        services.public_questions()
        .select_related("author")
        .annotate(answer_count=Count("answers", filter=Q(answers__hidden_at__isnull=True)))
        .filter(pk=question_id)
        .first()
    )
    if question is None:
        raise Http404
    answers = list(_answers(question))
    context = view.context_for([question, *answers])
    context["answers"] = answers
    return Response(QuestionDetailSerializer(question, context=context).data, status=code)


class QuestionDetailView(CommunityView):
    permission_classes = [AllowAny]
    serializer_class = QuestionInputSerializer

    def get_permissions(self):
        return [IsAuthenticated()] if self.request.method == "PATCH" else [AllowAny()]

    @extend_schema(
        summary="A question with its answers (public)", responses=QuestionDetailSerializer
    )
    def get(self, request: Request, question_id: int) -> Response:
        return _question_response(self, question_id)

    @extend_schema(summary="Edit my question", responses=QuestionDetailSerializer)
    def patch(self, request: Request, question_id: int) -> Response:
        question = services.public_questions().filter(pk=question_id).first()
        if question is None:
            raise Http404
        serializer = self.get_serializer(data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        services.edit_own(question, request.user, serializer.validated_data)
        return _question_response(self, question_id)


class AnswerCreateView(CommunityView):
    permission_classes = [IsAuthenticated]
    serializer_class = AnswerInputSerializer

    @extend_schema(
        summary="Answer a question (confirmed email)", responses=QuestionDetailSerializer
    )
    def post(self, request: Request, question_id: int) -> Response:
        require_confirmed_email(request.user)
        question = services.public_questions().filter(pk=question_id).first()
        if question is None:
            raise Http404
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        services.answer(question, request.user, data["body"], data["language"])
        return _question_response(self, question_id, status.HTTP_201_CREATED)


class AnswerDetailView(CommunityView):
    permission_classes = [IsAuthenticated]
    serializer_class = AnswerInputSerializer

    @extend_schema(summary="Edit my answer", responses=AnswerSerializer)
    def patch(self, request: Request, answer_id: int) -> Response:
        item = services.public_answers().select_related("author").filter(pk=answer_id).first()
        if item is None:
            raise Http404
        serializer = self.get_serializer(data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        services.edit_own(item, request.user, serializer.validated_data)
        return Response(AnswerSerializer(item, context=self.context_for([item])).data)


# --- Reports ----------------------------------------------------------------------------------
PUBLIC = {
    "article": services.public_articles,
    "question": services.public_questions,
    "answer": services.public_answers,
}


class ReportView(CommunityView):
    permission_classes = [IsAuthenticated]
    serializer_class = ReportInputSerializer

    @extend_schema(
        summary="Report an article, question or answer (confirmed email)",
        description="Reporting the same item again while your report is open returns 200.",
        responses=inline_serializer(
            "ReportCreated",
            fields={"id": serializers.IntegerField(), "status": serializers.CharField()},
        ),
    )
    def post(self, request: Request, kind: str, item_id: int) -> Response:
        require_confirmed_email(request.user)
        if kind not in PUBLIC:
            raise Http404
        target = PUBLIC[kind]().filter(pk=item_id).first()
        if target is None:
            raise Http404
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        report, created = services.report(
            request.user, target, data["reason"], data["note"].strip()
        )
        return Response(
            {"id": report.pk, "status": report.status},
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )


# --- Moderation (staff) -----------------------------------------------------------------------
def _summary(kind: str, obj) -> dict:
    text = getattr(obj, "title", None) or obj.body
    return {
        "kind": kind,
        "id": obj.pk,
        "question_id": obj.question_id if kind == "answer" else None,
        "title": text[:150],
        "excerpt": (obj.body if hasattr(obj, "body") else "")[:500],
        "author": buyer_label(obj.author),
        "language": obj.language,
        "hidden": obj.hidden_at is not None,
        "hidden_reason": obj.hidden_reason,
    }


class ModerationQueueView(CommunityView):
    permission_classes = [IsAuthenticated]
    serializer_class = None

    @extend_schema(
        summary="Reported content waiting for a moderator (staff only)",
        responses=inline_serializer(
            "ModerationQueue",
            fields={"results": serializers.ListField(child=serializers.DictField())},
        ),
    )
    def get(self, request: Request) -> Response:
        services.require_moderator(request.user)
        rows = services.moderation_queue()[:100]
        results = []
        for kind, obj in rows:
            reports = Report.objects.filter(status=ReportStatus.OPEN, **{kind: obj}).order_by("id")
            results.append(
                {
                    **_summary(kind, obj),
                    "open_reports": obj.open_reports,
                    "reports": [
                        {"reason": r.reason, "note": r.note, "created_at": r.created_at}
                        for r in reports
                    ],
                }
            )
        return Response({"results": results})


class ModerationActionView(CommunityView):
    permission_classes = [IsAuthenticated]
    serializer_class = ModerationInputSerializer
    throttle_scope = None  # staff actions are audited instead of rate limited

    @extend_schema(
        summary="Hide, restore, dismiss reports, or mark Kinyarwanda reviewed (staff only)",
        responses=inline_serializer("ModerationResult", fields={"item": serializers.DictField()}),
    )
    def post(self, request: Request, kind: str, item_id: int) -> Response:
        services.require_moderator(request.user)
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        target = services.moderate(
            request.user, kind, item_id, data["action"], data["reason"].strip()
        )
        return Response({"item": _summary(kind, target)})


class ModerationLogView(CommunityView):
    permission_classes = [IsAuthenticated]
    serializer_class = None

    @extend_schema(
        summary="Moderation log, newest first (staff only)",
        responses=inline_serializer(
            "ModerationLogEntry",
            fields={
                "id": serializers.IntegerField(),
                "action": serializers.CharField(),
                "kind": serializers.CharField(),
                "item_id": serializers.IntegerField(),
                "moderator": serializers.CharField(),
                "reason": serializers.CharField(),
                "created_at": serializers.DateTimeField(),
            },
            many=True,
        ),
    )
    def get(self, request: Request) -> Response:
        services.require_moderator(request.user)
        qs = ModerationAction.objects.select_related("moderator").order_by("-created_at", "-id")
        page = self.paginate_queryset(qs)
        data = [
            {
                "id": a.pk,
                "action": a.action,
                "kind": "article" if a.article_id else "question" if a.question_id else "answer",
                "item_id": a.article_id or a.question_id or a.answer_id,
                "moderator": buyer_label(a.moderator),
                "reason": a.reason,
                "created_at": a.created_at,
            }
            for a in page
        ]
        return self.get_paginated_response(data)

"""Community serializers. Authors are shown as "First L." with an expert badge when approved;
never an email or full name (DEC-34, DEC-48). Text is returned as plain text."""

from django.utils.translation import gettext_lazy as _
from rest_framework import serializers

from apps.community.models import (
    MAX_TOPICS,
    Answer,
    Article,
    ArticleStatus,
    ContentLanguage,
    ModerationActionType,
    Question,
    ReportReason,
    Topic,
)
from apps.marketplace.serializers import buyer_label


def _clean(value: str) -> str:
    value = value.strip()
    if not value:
        raise serializers.ValidationError(_("This field may not be blank."))
    return value


class TopicsField(serializers.ListField):
    child = serializers.ChoiceField(choices=Topic.choices)

    def __init__(self, **kwargs):
        super().__init__(min_length=1, max_length=MAX_TOPICS, **kwargs)

    def to_internal_value(self, data):
        return sorted(set(super().to_internal_value(data)))


class AuthorMixin(serializers.Serializer):
    author = serializers.SerializerMethodField()
    mine = serializers.SerializerMethodField()

    def get_author(self, obj) -> dict:
        experts = self.context.get("experts", {})
        return {"name": buyer_label(obj.author), "expert_field": experts.get(obj.author_id)}

    def get_mine(self, obj) -> bool:
        user = self.context["request"].user
        return user.is_authenticated and obj.author_id == user.pk


# --- Articles ---------------------------------------------------------------------------------
class ArticleListSerializer(AuthorMixin, serializers.ModelSerializer):
    language_reviewed = serializers.SerializerMethodField()

    class Meta:
        model = Article
        fields = [
            "id",
            "title",
            "summary",
            "topics",
            "language",
            "language_reviewed",
            "author",
            "mine",
            "published_at",
            "updated_at",
        ]

    def get_language_reviewed(self, article) -> bool:
        return article.language_reviewed_at is not None


class ArticleDetailSerializer(ArticleListSerializer):
    class Meta(ArticleListSerializer.Meta):
        fields = [*ArticleListSerializer.Meta.fields, "body"]


class MyArticleSerializer(ArticleDetailSerializer):
    """The expert's own article, including drafts and moderation state."""

    hidden = serializers.SerializerMethodField()

    class Meta(ArticleDetailSerializer.Meta):
        fields = [*ArticleDetailSerializer.Meta.fields, "status", "hidden", "hidden_reason"]

    def get_hidden(self, article) -> bool:
        return article.hidden_at is not None


class ArticleInputSerializer(serializers.Serializer):
    title = serializers.CharField(max_length=150)
    summary = serializers.CharField(max_length=300)
    body = serializers.CharField(max_length=20000)
    topics = TopicsField()
    language = serializers.ChoiceField(choices=ContentLanguage.choices)
    status = serializers.ChoiceField(choices=ArticleStatus.choices)

    validate_title = staticmethod(_clean)
    validate_summary = staticmethod(_clean)
    validate_body = staticmethod(_clean)


# --- Questions and answers --------------------------------------------------------------------
class AnswerSerializer(AuthorMixin, serializers.ModelSerializer):
    class Meta:
        model = Answer
        fields = ["id", "body", "language", "author", "mine", "created_at", "updated_at"]


class QuestionListSerializer(AuthorMixin, serializers.ModelSerializer):
    answer_count = serializers.IntegerField(read_only=True)

    class Meta:
        model = Question
        fields = [
            "id",
            "title",
            "topics",
            "language",
            "author",
            "mine",
            "answer_count",
            "created_at",
            "last_activity_at",
        ]


class QuestionDetailSerializer(QuestionListSerializer):
    answers = serializers.SerializerMethodField()

    class Meta(QuestionListSerializer.Meta):
        fields = [*QuestionListSerializer.Meta.fields, "body", "answers"]

    def get_answers(self, question) -> list[dict]:
        return AnswerSerializer(self.context["answers"], many=True, context=self.context).data


class QuestionInputSerializer(serializers.Serializer):
    title = serializers.CharField(max_length=150)
    body = serializers.CharField(max_length=4000)
    topics = TopicsField()
    language = serializers.ChoiceField(choices=ContentLanguage.choices, default="en")

    validate_title = staticmethod(_clean)
    validate_body = staticmethod(_clean)


class AnswerInputSerializer(serializers.Serializer):
    body = serializers.CharField(max_length=4000)
    language = serializers.ChoiceField(choices=ContentLanguage.choices, default="en")

    validate_body = staticmethod(_clean)


# --- Reports and moderation -------------------------------------------------------------------
class ReportInputSerializer(serializers.Serializer):
    reason = serializers.ChoiceField(choices=ReportReason.choices)
    note = serializers.CharField(max_length=500, required=False, allow_blank=True, default="")


class ModerationInputSerializer(serializers.Serializer):
    action = serializers.ChoiceField(choices=ModerationActionType.choices)
    reason = serializers.CharField(max_length=300, required=False, allow_blank=True, default="")

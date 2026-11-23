"""Community admin: experts are granted and revoked here. Content is moderated in the app's
moderation queue, so every decision is logged (ModerationAction); here it is read-only."""

from django.contrib import admin
from django.utils import timezone

from apps.community.models import (
    Answer,
    Article,
    ExpertProfile,
    ModerationAction,
    Question,
    Report,
)


@admin.register(ExpertProfile)
class ExpertProfileAdmin(admin.ModelAdmin):
    list_display = ["user", "field", "approved_at", "revoked_at"]
    list_filter = ["field", ("revoked_at", admin.EmptyFieldListFilter)]
    search_fields = ["user__email"]
    raw_id_fields = ["user"]
    readonly_fields = ["approved_by", "approved_at", "revoked_at"]
    actions = ["revoke", "restore"]

    def save_model(self, request, obj, form, change):
        if not change:
            obj.approved_by = request.user
        super().save_model(request, obj, form, change)

    @admin.action(description="Revoke expert status")
    def revoke(self, request, queryset):
        queryset.update(revoked_at=timezone.now())

    @admin.action(description="Restore expert status")
    def restore(self, request, queryset):
        queryset.update(revoked_at=None)


class ReadOnlyAdmin(admin.ModelAdmin):
    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(Article)
class ArticleAdmin(ReadOnlyAdmin):
    list_display = ["title", "language", "status", "hidden_at", "published_at"]
    list_filter = ["status", "language"]
    search_fields = ["title"]


@admin.register(Question)
class QuestionAdmin(ReadOnlyAdmin):
    list_display = ["title", "language", "hidden_at", "created_at"]
    search_fields = ["title"]


@admin.register(Answer)
class AnswerAdmin(ReadOnlyAdmin):
    list_display = ["id", "question", "hidden_at", "created_at"]


@admin.register(Report)
class ReportAdmin(ReadOnlyAdmin):
    list_display = ["id", "reason", "status", "created_at"]
    list_filter = ["status", "reason"]


@admin.register(ModerationAction)
class ModerationActionAdmin(ReadOnlyAdmin):
    list_display = ["id", "action", "moderator", "created_at"]
    list_filter = ["action"]

"""Transport admin: review badge and suspension for providers; requests are read-only."""

from django.contrib import admin, messages
from django.utils import timezone

from apps.marketplace.models import ReviewStatus
from apps.transport.models import TransportEvent, TransportProvider, TransportRequest


@admin.register(TransportProvider)
class TransportProviderAdmin(admin.ModelAdmin):
    list_display = ["business_name", "base_district", "review_status", "suspended_at"]
    list_filter = ["review_status", ("suspended_at", admin.EmptyFieldListFilter)]
    search_fields = ["business_name"]
    raw_id_fields = ["user", "base_district", "reviewed_by"]
    filter_horizontal = ["service_districts"]
    readonly_fields = ["review_status", "reviewed_at", "reviewed_by", "suspended_at"]
    actions = ["mark_reviewed", "clear_review", "suspend", "unsuspend"]

    @admin.action(description="Mark as reviewed by AgriLink (not a government verification)")
    def mark_reviewed(self, request, queryset):
        count = queryset.update(
            review_status=ReviewStatus.REVIEWED,
            reviewed_at=timezone.now(),
            reviewed_by=request.user,
        )
        self.message_user(request, f"{count} provider(s) marked as reviewed.", messages.SUCCESS)

    @admin.action(description="Remove the review badge")
    def clear_review(self, request, queryset):
        queryset.update(review_status=ReviewStatus.NOT_REVIEWED, reviewed_at=None, reviewed_by=None)

    @admin.action(description="Suspend (hide from the directory, no new requests)")
    def suspend(self, request, queryset):
        queryset.update(suspended_at=timezone.now())

    @admin.action(description="Lift suspension")
    def unsuspend(self, request, queryset):
        queryset.update(suspended_at=None)


class EventInline(admin.TabularInline):
    model = TransportEvent
    extra = 0
    can_delete = False
    readonly_fields = ["event", "actor", "from_status", "to_status", "note", "created_at"]

    def has_add_permission(self, request, obj=None):
        return False


@admin.register(TransportRequest)
class TransportRequestAdmin(admin.ModelAdmin):
    """Read-only: requests change only through the API rules."""

    list_display = ["id", "provider", "pickup_district", "dropoff_district", "status", "quote_rwf"]
    list_filter = ["status"]
    inlines = [EventInline]

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False

"""Marketplace admin. Inquiries are deliberately not registered: they are private between buyer
and seller (permissions.md: support access must be audited, which is not built yet)."""

from django.contrib import admin, messages
from django.utils import timezone

from apps.marketplace.models import Listing, ListingPhoto, SellerProfile
from apps.monitoring import reviews


@admin.register(SellerProfile)
class SellerProfileAdmin(admin.ModelAdmin):
    list_display = ["shop_name", "seller_type", "district", "review_status", "suspended_at"]
    list_filter = ["review_status", "seller_type", ("suspended_at", admin.EmptyFieldListFilter)]
    search_fields = ["shop_name"]
    raw_id_fields = ["user", "district", "reviewed_by"]
    readonly_fields = ["review_status", "reviewed_at", "reviewed_by", "suspended_at"]
    actions = ["mark_reviewed", "clear_review", "suspend", "unsuspend"]

    @admin.action(description="Mark as reviewed by AgriLink (not a government verification)")
    def mark_reviewed(self, request, queryset):
        count = sum(
            reviews.decide(reviews.SHOP, pk, True, request.user)
            for pk in queryset.values_list("pk", flat=True)
        )
        self.message_user(request, f"{count} shop(s) marked as reviewed.", messages.SUCCESS)

    @admin.action(description="Remove the review badge")
    def clear_review(self, request, queryset):
        for pk in queryset.values_list("pk", flat=True):
            reviews.decide(reviews.SHOP, pk, False, request.user)

    @admin.action(description="Suspend (hide the shop and its listings)")
    def suspend(self, request, queryset):
        queryset.update(suspended_at=timezone.now())

    @admin.action(description="Lift suspension")
    def unsuspend(self, request, queryset):
        queryset.update(suspended_at=None)


class PhotoInline(admin.TabularInline):
    model = ListingPhoto
    extra = 0
    fields = ["image", "width", "height", "position"]
    readonly_fields = ["image", "width", "height"]


@admin.register(Listing)
class ListingAdmin(admin.ModelAdmin):
    """For moderation: listings can be closed here; content is edited by sellers in the app."""

    list_display = ["title", "seller", "category", "status", "price_rwf", "unit", "district"]
    list_filter = ["status", "category"]
    search_fields = ["title", "seller__shop_name"]
    raw_id_fields = ["seller", "district", "source_cycle", "source_batch", "source_animal"]
    inlines = [PhotoInline]

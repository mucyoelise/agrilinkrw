"""Read-only admin views: offers, orders and stock change only through the API rules."""

from django.contrib import admin

from apps.commerce.models import Offer, Order, OrderEvent, StockMovement


class ReadOnlyAdmin(admin.ModelAdmin):
    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


class OrderEventInline(admin.TabularInline):
    model = OrderEvent
    extra = 0
    can_delete = False
    readonly_fields = ["event", "actor", "from_status", "to_status", "note", "created_at"]

    def has_add_permission(self, request, obj=None):
        return False


@admin.register(Order)
class OrderAdmin(ReadOnlyAdmin):
    list_display = ["id", "title", "seller", "status", "total_rwf", "created_at"]
    list_filter = ["status"]
    search_fields = ["title", "seller__shop_name"]
    inlines = [OrderEventInline]


@admin.register(Offer)
class OfferAdmin(ReadOnlyAdmin):
    list_display = ["id", "inquiry", "quantity", "unit_price_rwf", "status", "created_at"]
    list_filter = ["status"]


@admin.register(StockMovement)
class StockMovementAdmin(ReadOnlyAdmin):
    list_display = ["id", "listing", "kind", "quantity_change", "balance_after", "created_at"]
    list_filter = ["kind"]

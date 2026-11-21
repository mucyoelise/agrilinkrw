from django.contrib import admin

from apps.farms.models import Farm, FarmActivity, FarmMembership, FinancialTransaction, Plot


class FarmMembershipInline(admin.TabularInline):
    model = FarmMembership
    extra = 0
    raw_id_fields = ["user", "added_by"]


@admin.register(Farm)
class FarmAdmin(admin.ModelAdmin):
    list_display = ["name", "farm_type", "district", "archived_at", "created_at"]
    list_filter = ["farm_type", "archived_at"]
    search_fields = ["name"]
    raw_id_fields = ["district", "sector", "cell", "village", "created_by"]
    inlines = [FarmMembershipInline]


@admin.register(Plot)
class PlotAdmin(admin.ModelAdmin):
    list_display = ["name", "farm", "area_value", "area_unit", "archived_at"]
    list_filter = ["area_unit", "archived_at"]
    search_fields = ["name", "farm__name"]
    raw_id_fields = ["farm", "created_by"]


@admin.register(FarmActivity)
class FarmActivityAdmin(admin.ModelAdmin):
    list_display = ["title", "farm", "category", "date", "status"]
    list_filter = ["category", "status"]
    search_fields = ["title", "farm__name"]
    raw_id_fields = ["farm", "plot", "created_by"]
    date_hierarchy = "date"


@admin.register(FinancialTransaction)
class FinancialTransactionAdmin(admin.ModelAdmin):
    """Read-only: finance entries are corrected or voided by farm owners/managers in the app."""

    list_display = ["date", "farm", "kind", "category", "amount_rwf", "voided_at"]
    list_filter = ["kind", "category", "voided_at"]
    search_fields = ["farm__name", "description"]
    date_hierarchy = "date"

    def has_add_permission(self, request) -> bool:
        return False

    def has_change_permission(self, request, obj=None) -> bool:
        return False

    def has_delete_permission(self, request, obj=None) -> bool:
        return False

from django.contrib import admin

from apps.farms.models import Farm, FarmMembership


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

from django.contrib import admin

from apps.crops.models import CropInput, CropType, Harvest, PlantingCycle


@admin.register(CropType)
class CropTypeAdmin(admin.ModelAdmin):
    """Catalog entries have no farm; farm-specific additions show their farm."""

    list_display = ["name", "category", "farm"]
    list_filter = ["category", ("farm", admin.EmptyFieldListFilter)]
    search_fields = ["name"]
    raw_id_fields = ["farm", "created_by"]


class CropInputInline(admin.TabularInline):
    model = CropInput
    extra = 0
    raw_id_fields = ["transaction", "created_by"]
    readonly_fields = ["transaction"]


class HarvestInline(admin.TabularInline):
    model = Harvest
    extra = 0
    raw_id_fields = ["created_by"]


@admin.register(PlantingCycle)
class PlantingCycleAdmin(admin.ModelAdmin):
    list_display = ["crop_type", "farm", "plot", "season_year", "season", "status", "planting_date"]
    list_filter = ["status", "season"]
    search_fields = ["farm__name", "crop_type__name", "variety"]
    raw_id_fields = ["farm", "plot", "crop_type", "created_by"]
    inlines = [CropInputInline, HarvestInline]

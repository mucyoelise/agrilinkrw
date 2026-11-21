from django.contrib import admin

from apps.livestock.models import Animal, AnimalBatch, LivestockMovement, Species


@admin.register(Species)
class SpeciesAdmin(admin.ModelAdmin):
    """Catalog entries have no farm; farm-specific additions show their farm."""

    list_display = ["name", "default_tracking", "farm"]
    list_filter = ["default_tracking", ("farm", admin.EmptyFieldListFilter)]
    search_fields = ["name"]
    raw_id_fields = ["farm", "created_by"]


class MovementInline(admin.TabularInline):
    """Read-only: movements change through the app so counts and Finance stay in step."""

    model = LivestockMovement
    extra = 0
    fields = ["movement_type", "date", "count_change", "transaction", "notes"]
    readonly_fields = fields
    can_delete = False

    def has_add_permission(self, request, obj=None) -> bool:
        return False


@admin.register(Animal)
class AnimalAdmin(admin.ModelAdmin):
    list_display = ["tag", "species", "farm", "sex", "status"]
    list_filter = ["status", "sex", "species"]
    search_fields = ["tag", "name", "farm__name"]
    raw_id_fields = ["farm", "species", "mother", "created_by"]
    readonly_fields = ["status"]
    inlines = [MovementInline]


@admin.register(AnimalBatch)
class AnimalBatchAdmin(admin.ModelAdmin):
    list_display = ["name", "species", "farm", "started_on"]
    list_filter = ["species"]
    search_fields = ["name", "farm__name"]
    raw_id_fields = ["farm", "species", "created_by"]
    inlines = [MovementInline]

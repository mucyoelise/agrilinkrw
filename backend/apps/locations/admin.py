from django.contrib import admin

from apps.locations.models import AdministrativeArea


@admin.register(AdministrativeArea)
class AdministrativeAreaAdmin(admin.ModelAdmin):
    list_display = ["name", "level", "parent", "official_code"]
    list_filter = ["level"]
    search_fields = ["name", "official_code"]
    raw_id_fields = ["parent"]

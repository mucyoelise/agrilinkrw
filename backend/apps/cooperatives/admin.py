"""Cooperatives in the Django admin: look, and suspend as a fallback for the admin portal.

Applications are decided in the admin portal, which also creates the first manager. Members are
personal data and not registered.
"""

from django.contrib import admin

from apps.cooperatives import services
from apps.cooperatives.models import Cooperative, CooperativeStatus


@admin.register(Cooperative)
class CooperativeAdmin(admin.ModelAdmin):
    list_display = ["name", "district", "status", "suspended_at"]
    list_filter = ["status", ("suspended_at", admin.EmptyFieldListFilter)]
    search_fields = ["name", "registration_number"]
    actions = ["suspend", "unsuspend"]

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False

    def get_readonly_fields(self, request, obj=None):
        return [field.name for field in self.model._meta.fields]

    def _set(self, request, queryset, suspended: bool) -> None:
        for pk in queryset.filter(status=CooperativeStatus.APPROVED).values_list("pk", flat=True):
            services.set_suspended(pk, suspended, request.user)

    @admin.action(description="Suspend (hide the cooperative and close its portal)")
    def suspend(self, request, queryset):
        self._set(request, queryset, True)

    @admin.action(description="Lift suspension")
    def unsuspend(self, request, queryset):
        self._set(request, queryset, False)

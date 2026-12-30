"""Building blocks for farm-scoped API views (Phase 2+).

``FarmScopedView`` resolves the requesting user's membership before any handler runs, so
non-members always get 404 and handlers never see a farm the user cannot access.
"""

from datetime import date

from django.db.models import QuerySet
from django.http import Http404
from django.utils.translation import gettext_lazy as _
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter
from rest_framework.exceptions import ValidationError
from rest_framework.generics import GenericAPIView
from rest_framework.request import Request
from rest_framework.response import Response

from apps.farms.access import EDITORS, get_membership
from apps.farms.models import FarmMembership

DATE_PARAMS = [
    OpenApiParameter("date_from", OpenApiTypes.DATE, description="Inclusive start date"),
    OpenApiParameter("date_to", OpenApiTypes.DATE, description="Inclusive end date"),
]


def date_param(request: Request, name: str) -> date | None:
    raw = request.query_params.get(name)
    if not raw:
        return None
    try:
        return date.fromisoformat(raw)
    except ValueError:
        raise ValidationError({name: [_("Use the date format YYYY-MM-DD.")]}) from None


def date_range(request: Request) -> tuple[date | None, date | None]:
    date_from = date_param(request, "date_from")
    date_to = date_param(request, "date_to")
    if date_from and date_to and date_from > date_to:
        raise ValidationError({"date_to": [_("The end date must not be before the start date.")]})
    return date_from, date_to


def choice_param(request: Request, name: str, choices) -> str | None:
    raw = request.query_params.get(name)
    if not raw:
        return None
    if raw not in choices:
        raise ValidationError({name: [_('"{input}" is not a valid choice.').format(input=raw)]})
    return raw


def choices_param(request: Request, name: str, choices) -> list[str]:
    """A comma-separated list of choices, e.g. ``crop,mixed``."""
    values = [v for v in request.query_params.get(name, "").split(",") if v]
    for value in values:
        if value not in choices:
            raise ValidationError(
                {name: [_('"{input}" is not a valid choice.').format(input=value)]}
            )
    return values


def int_param(request: Request, name: str) -> int | None:
    raw = request.query_params.get(name)
    if not raw:
        return None
    if not raw.isdigit():
        raise ValidationError({name: [_("Must be a numeric id.")]})
    return int(raw)


class FarmScopedView(GenericAPIView):
    """Resolves the requesting user's membership once per request (404 for non-members)."""

    membership: FarmMembership

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        self.membership = get_membership(request.user, kwargs["farm_id"])

    @property
    def farm(self):
        return self.membership.farm

    @property
    def is_editor(self) -> bool:
        return self.membership.role in EDITORS

    def get_serializer_context(self):
        context = super().get_serializer_context()
        if not getattr(self, "swagger_fake_view", False) and hasattr(self, "membership"):
            context["farm"] = self.farm
        return context

    def get_object_or_404(self, queryset: QuerySet, pk):
        obj = queryset.filter(pk=pk).first()
        if obj is None:
            raise Http404
        return obj

    def paginated(self, queryset: QuerySet) -> Response:
        page = self.paginate_queryset(queryset)
        return self.get_paginated_response(self.get_serializer(page, many=True).data)

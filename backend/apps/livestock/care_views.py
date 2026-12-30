"""Care endpoints under ``/farms/{farm_id}/`` (Phase 3c).

Access (DEC-30): membership is resolved first (non-members get 404). Any member records care.
Only owners/managers give or see costs. Workers may change or delete only records they created
that have no cost. Owners/managers may change or delete any record.
"""

from datetime import timedelta

from django.utils import timezone
from django.utils.translation import gettext_lazy as _
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema, inline_serializer
from rest_framework import serializers, status
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.request import Request
from rest_framework.response import Response

from apps.farms.scoped import date_range, int_param
from apps.livestock import care
from apps.livestock.care_serializers import (
    BreedingRecordSerializer,
    FeedingRecordSerializer,
    HealthRecordSerializer,
    ProductionRecordSerializer,
)
from apps.livestock.models import (
    Animal,
    AnimalBatch,
    BreedingRecord,
    FeedingRecord,
    HealthKind,
    HealthRecord,
    ProductionRecord,
    ProductType,
)
from apps.livestock.views import LivestockView

COST_DENIED = _("Only farm owners and managers can record costs.")
OWN_ONLY = _("Workers can only change care records they created that have no cost.")
REMINDER_DAYS_MAX = 366


class CareListView(LivestockView):
    model = None
    filter_field = None  # extra choice filter, e.g. "kind" or "product"
    filter_choices = ()

    def get_queryset(self):
        related = ["animal__species", "created_by"]
        if any(f.name == "batch" for f in self.model._meta.get_fields()):
            related.append("batch")
        if hasattr(self.model, "transaction"):
            related.append("transaction")
        return self.model.objects.filter(farm=self.farm).select_related(*related)

    def get(self, request: Request, farm_id: int) -> Response:
        qs = self.get_queryset()
        if (animal := int_param(request, "animal")) is not None:
            qs = qs.filter(animal_id=animal)
        if self.model is not BreedingRecord and (batch := int_param(request, "batch")) is not None:
            qs = qs.filter(batch_id=batch)
        date_from, date_to = date_range(request)
        if date_from:
            qs = qs.filter(date__gte=date_from)
        if date_to:
            qs = qs.filter(date__lte=date_to)
        if self.filter_field and (value := request.query_params.get(self.filter_field)):
            if value not in self.filter_choices:
                raise ValidationError(
                    {self.filter_field: [_('"{input}" is not a valid choice.').format(input=value)]}
                )
            qs = qs.filter(**{self.filter_field: value})
        return self.paginated(qs.order_by("-date", "-id"))

    def post(self, request: Request, farm_id: int) -> Response:
        cost_given = request.data.get("cost_rwf") not in (None, "")
        if cost_given and not self.is_editor:
            raise PermissionDenied(COST_DENIED)
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = dict(serializer.validated_data)
        cost = data.pop("cost_rwf", None)
        record = self.model(farm=self.farm, created_by=request.user, **data)
        care.save_record(record, cost is not None, cost, request.user)
        return Response(self.get_serializer(record).data, status=status.HTTP_201_CREATED)


class CareDetailView(LivestockView):
    model = None

    def _record(self, record_id):
        return self.get_object_or_404(self.model.objects.filter(farm=self.farm), record_id)

    def _check_change(self, record) -> None:
        if self.is_editor:
            return
        if record.created_by_id != self.request.user.pk or care.record_cost(record) is not None:
            raise PermissionDenied(OWN_ONLY)

    def get(self, request: Request, farm_id: int, record_id: int) -> Response:
        return Response(self.get_serializer(self._record(record_id)).data)

    def patch(self, request: Request, farm_id: int, record_id: int) -> Response:
        record = self._record(record_id)
        self._check_change(record)
        if "cost_rwf" in request.data and not self.is_editor:
            raise PermissionDenied(COST_DENIED)
        serializer = self.get_serializer(record, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        data = dict(serializer.validated_data)
        cost_given = "cost_rwf" in data
        cost = data.pop("cost_rwf", None)
        for field, value in data.items():
            setattr(record, field, value)
        care.save_record(record, cost_given, cost, request.user)
        return Response(self.get_serializer(record).data)

    def delete(self, request: Request, farm_id: int, record_id: int) -> Response:
        record = self._record(record_id)
        self._check_change(record)
        care.delete_record(record, request.user)
        return Response(status=status.HTTP_204_NO_CONTENT)


FILTERS = [
    OpenApiParameter("animal", OpenApiTypes.INT),
    OpenApiParameter("batch", OpenApiTypes.INT),
    OpenApiParameter("date_from", OpenApiTypes.DATE),
    OpenApiParameter("date_to", OpenApiTypes.DATE),
]


def _care_views(model, serializer, label, filter_field=None, choices=()):
    """Build a list view and a detail view for one kind of care record."""
    params = list(FILTERS)
    if filter_field:
        params.append(OpenApiParameter(filter_field, OpenApiTypes.STR, enum=list(choices)))
    if model is BreedingRecord:
        params = [p for p in params if p.name != "batch"]

    list_view = type(
        f"{model.__name__}ListView",
        (CareListView,),
        {
            "model": model,
            "serializer_class": serializer,
            "filter_field": filter_field,
            "filter_choices": tuple(choices),
            "get": extend_schema(
                summary=f"List {label}", parameters=params, responses=serializer(many=True)
            )(CareListView.get),
            "post": extend_schema(summary=f"Record {label} (any member; costs: owner/manager)")(
                CareListView.post
            ),
        },
    )
    detail_view = type(
        f"{model.__name__}DetailView",
        (CareDetailView,),
        {
            "model": model,
            "serializer_class": serializer,
            "get": extend_schema(summary=f"One of the {label}")(CareDetailView.get),
            "patch": extend_schema(summary=f"Update one of the {label}")(CareDetailView.patch),
            "delete": extend_schema(
                summary=f"Delete one of the {label} (a linked cost is voided)",
                responses={204: None},
            )(CareDetailView.delete),
        },
    )
    return list_view, detail_view


HealthListView, HealthDetailView = _care_views(
    HealthRecord, HealthRecordSerializer, "health records", "kind", HealthKind.values
)
FeedingListView, FeedingDetailView = _care_views(
    FeedingRecord, FeedingRecordSerializer, "feeding records"
)
ProductionListView, ProductionDetailView = _care_views(
    ProductionRecord,
    ProductionRecordSerializer,
    "production records",
    "product",
    ProductType.values,
)
BreedingListView, BreedingDetailView = _care_views(
    BreedingRecord, BreedingRecordSerializer, "breeding records"
)


# --- Reminders and totals ---------------------------------------------------------------------
_reminder = inline_serializer(
    "CareReminder",
    fields={
        "type": serializers.ChoiceField(choices=["health", "birth"]),
        "record_id": serializers.IntegerField(),
        "due_date": serializers.DateField(),
        "kind": serializers.CharField(),
        "title": serializers.CharField(),
        "target": inline_serializer(
            "CareTarget",
            fields={
                "kind": serializers.ChoiceField(choices=["animal", "batch"]),
                "id": serializers.IntegerField(),
                "label": serializers.CharField(),
            },
        ),
        "overdue": serializers.BooleanField(),
    },
    many=True,
)


class CareRemindersView(LivestockView):
    serializer_class = None

    @extend_schema(
        summary="Open care reminders: health follow-ups and expected births (any member)",
        description="Overdue reminders plus those due within `days` (default 30).",
        parameters=[OpenApiParameter("days", OpenApiTypes.INT)],
        responses=_reminder,
    )
    def get(self, request: Request, farm_id: int) -> Response:
        days = int_param(request, "days")
        days = 30 if days is None else min(days, REMINDER_DAYS_MAX)
        until = timezone.localdate() + timedelta(days=days)
        return Response(care.reminders(self.farm, until))


class ResolveReminderView(LivestockView):
    serializer_class = None
    model = None

    @extend_schema(
        summary="Dismiss a reminder (any member)",
        request=None,
        responses={204: None},
    )
    def post(self, request: Request, farm_id: int, record_id: int) -> Response:
        record = self.get_object_or_404(self.model.objects.filter(farm=self.farm), record_id)
        record.reminder_resolved_at = timezone.now()
        record.save(update_fields=["reminder_resolved_at", "updated_at"])
        return Response(status=status.HTTP_204_NO_CONTENT)


class ResolveHealthReminderView(ResolveReminderView):
    model = HealthRecord


class ResolveBirthReminderView(ResolveReminderView):
    model = BreedingRecord


class CareSummaryView(LivestockView):
    serializer_class = None

    @extend_schema(
        summary="Production, feed and care costs for an animal, a batch or the whole farm",
        description="Default range: last 30 days. `costs` is null for workers. Units are never "
        "added together.",
        parameters=FILTERS,
        responses=inline_serializer(
            "CareSummary",
            fields={
                "date_from": serializers.DateField(),
                "date_to": serializers.DateField(),
                "production": serializers.ListField(child=serializers.DictField()),
                "feed": serializers.ListField(child=serializers.DictField()),
                "health_events": serializers.IntegerField(),
                "costs": serializers.DictField(allow_null=True),
            },
        ),
    )
    def get(self, request: Request, farm_id: int) -> Response:
        target_filter = {}
        if (animal := int_param(request, "animal")) is not None:
            self.get_object_or_404(Animal.objects.filter(farm=self.farm), animal)
            target_filter = {"animal_id": animal}
        elif (batch := int_param(request, "batch")) is not None:
            self.get_object_or_404(AnimalBatch.objects.filter(farm=self.farm), batch)
            target_filter = {"batch_id": batch}
        date_from, date_to = date_range(request)
        default_from, default_to = care.default_range()
        return Response(
            care.care_totals(
                self.farm,
                target_filter,
                date_from or default_from,
                date_to or default_to,
                with_money=self.is_editor,
            )
        )

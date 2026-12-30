"""Crop endpoints under ``/farms/{farm_id}/`` (Phase 3a).

Access (docs/permissions.md, DEC-24). Membership is resolved first (``FarmScopedView``), so
non-members get 404, and every record id is looked up inside the farm in the URL.

| Resource                | Owner / manager        | Worker                                        |
|-------------------------|------------------------|-----------------------------------------------|
| Crop types              | read, add/edit/delete own farm's | read                                |
| Planting cycles         | read + write           | read (no money figures)                       |
| Inputs                  | read + write, costs    | read and add without cost; edit/delete own    |
|                         |                        | inputs that have no cost                      |
| Harvests                | read + write           | read, add, edit/delete own                    |
| Season summary          | read                   | 403                                           |
"""

from django.db import transaction
from django.db.models import ProtectedError
from django.utils.translation import gettext_lazy as _
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema, inline_serializer
from rest_framework import serializers, status
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.request import Request
from rest_framework.response import Response

from apps.crops import finance
from apps.crops.models import CropInput as CropInputModel
from apps.crops.models import CropType, CycleStatus, Harvest, PlantingCycle, Season
from apps.crops.serializers import (
    CropInputSerializer,
    CropTypeSerializer,
    HarvestSerializer,
    PlantingCycleSerializer,
)
from apps.crops.summaries import harvest_totals, season_summary, with_figures
from apps.farms.access import EDITORS, require_role
from apps.farms.scoped import FarmScopedView, choice_param, int_param

EDIT_CROPS = _("Only farm owners and managers can change crop types and planting cycles.")
COST_DENIED = _("Only farm owners and managers can record costs.")
OWN_ONLY = _("Workers can only change records they created themselves.")
COSTED_INPUT = _("This input has a cost in Finance. Ask an owner or manager to change it.")
FINANCE_DENIED = _("Only farm owners and managers can see crop finances.")


class CropView(FarmScopedView):
    def get_serializer_context(self):
        context = super().get_serializer_context()
        context["can_see_finance"] = hasattr(self, "membership") and self.is_editor
        return context


# --- Crop types -------------------------------------------------------------------------------
class CropTypeListView(CropView):
    serializer_class = CropTypeSerializer
    pagination_class = None

    def get_queryset(self):
        return CropType.objects.available_to(self.farm).order_by("name", "id")

    @extend_schema(summary="Crop catalog plus this farm's own crop types")
    def get(self, request: Request, farm_id: int) -> Response:
        return Response(self.get_serializer(self.get_queryset(), many=True).data)

    @extend_schema(summary="Add a crop type for this farm (owner/manager)")
    def post(self, request: Request, farm_id: int) -> Response:
        require_role(self.membership, EDITORS, EDIT_CROPS)
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        crop = serializer.save(farm=self.farm, created_by=request.user)
        return Response(self.get_serializer(crop).data, status=status.HTTP_201_CREATED)


class CropTypeDetailView(CropView):
    serializer_class = CropTypeSerializer

    def _own_type(self, crop_type_id) -> CropType:
        crop = self.get_object_or_404(CropType.objects.available_to(self.farm), crop_type_id)
        require_role(self.membership, EDITORS, EDIT_CROPS)
        if crop.farm_id is None:
            raise PermissionDenied(_("Crops from the shared catalog cannot be changed."))
        return crop

    @extend_schema(summary="Rename or recategorize this farm's crop type (owner/manager)")
    def patch(self, request: Request, farm_id: int, crop_type_id: int) -> Response:
        crop = self._own_type(crop_type_id)
        serializer = self.get_serializer(crop, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)

    @extend_schema(summary="Delete an unused crop type of this farm (owner/manager)")
    def delete(self, request: Request, farm_id: int, crop_type_id: int) -> Response:
        crop = self._own_type(crop_type_id)
        try:
            crop.delete()
        except ProtectedError:
            raise ValidationError(
                {"detail": _("This crop is used by planting cycles and cannot be deleted.")}
            ) from None
        return Response(status=status.HTTP_204_NO_CONTENT)


# --- Planting cycles --------------------------------------------------------------------------
class CycleQuerysetMixin:
    def get_queryset(self):
        return with_figures(
            PlantingCycle.objects.filter(farm=self.farm).select_related("crop_type", "plot")
        )

    def cycle_context(self, cycles) -> dict:
        context = self.get_serializer_context()
        context["harvest_totals"] = harvest_totals(c.pk for c in cycles)
        return context


class PlantingCycleListView(CycleQuerysetMixin, CropView):
    serializer_class = PlantingCycleSerializer

    @extend_schema(
        summary="List planting cycles",
        parameters=[
            OpenApiParameter("status", OpenApiTypes.STR, enum=CycleStatus.values),
            OpenApiParameter("plot", OpenApiTypes.INT),
            OpenApiParameter("crop_type", OpenApiTypes.INT),
            OpenApiParameter("season_year", OpenApiTypes.INT),
            OpenApiParameter("season", OpenApiTypes.STR, enum=Season.values),
        ],
        responses=PlantingCycleSerializer(many=True),
    )
    def get(self, request: Request, farm_id: int) -> Response:
        qs = self.get_queryset()
        if value := choice_param(request, "status", CycleStatus.values):
            qs = qs.filter(status=value)
        for name in ("plot", "crop_type", "season_year"):
            if (value := int_param(request, name)) is not None:
                qs = qs.filter(**{name: value})
        if value := choice_param(request, "season", Season.values):
            qs = qs.filter(season=value)
        page = self.paginate_queryset(qs.order_by("-planting_date", "-id"))
        data = PlantingCycleSerializer(page, many=True, context=self.cycle_context(page)).data
        return self.get_paginated_response(data)

    @extend_schema(summary="Start a planting cycle (owner/manager)")
    def post(self, request: Request, farm_id: int) -> Response:
        require_role(self.membership, EDITORS, EDIT_CROPS)
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        cycle = serializer.save(farm=self.farm, created_by=request.user)
        return Response(self._detail(cycle.pk), status=status.HTTP_201_CREATED)

    def _detail(self, pk):
        cycle = self.get_queryset().get(pk=pk)
        return PlantingCycleSerializer(cycle, context=self.cycle_context([cycle])).data


class PlantingCycleDetailView(CycleQuerysetMixin, CropView):
    serializer_class = PlantingCycleSerializer

    def _cycle(self, cycle_id) -> PlantingCycle:
        return self.get_object_or_404(self.get_queryset(), cycle_id)

    def _data(self, cycle_id):
        cycle = self._cycle(cycle_id)
        return PlantingCycleSerializer(cycle, context=self.cycle_context([cycle])).data

    @extend_schema(summary="Planting cycle with counts, harvest totals and recorded money")
    def get(self, request: Request, farm_id: int, cycle_id: int) -> Response:
        return Response(self._data(cycle_id))

    @extend_schema(summary="Update a planting cycle (owner/manager)")
    def patch(self, request: Request, farm_id: int, cycle_id: int) -> Response:
        cycle = self._cycle(cycle_id)
        require_role(self.membership, EDITORS, EDIT_CROPS)
        serializer = self.get_serializer(cycle, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(self._data(cycle_id))

    @extend_schema(
        summary="Delete an empty planting cycle (owner/manager)",
        description="Cycles with inputs, harvests or Finance entries cannot be deleted; "
        "mark them failed or harvested instead.",
        responses={204: None},
    )
    def delete(self, request: Request, farm_id: int, cycle_id: int) -> Response:
        cycle = self._cycle(cycle_id)
        require_role(self.membership, EDITORS, EDIT_CROPS)
        if cycle.input_count or cycle.harvest_count or cycle.transactions.exists():
            raise ValidationError(
                {
                    "detail": _(
                        "This cycle has records. Mark it as failed or harvested instead "
                        "of deleting it."
                    )
                }
            )
        cycle.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


# --- Inputs and harvests (nested under a cycle) -----------------------------------------------
class CycleRecordView(CropView):
    """Resolves ``cycle_id`` inside the farm (404 otherwise) before the handler runs."""

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        self.cycle = self.get_object_or_404(
            PlantingCycle.objects.filter(farm=self.farm).select_related(
                "crop_type", "plot", "farm"
            ),
            kwargs["cycle_id"],
        )

    def get_serializer_context(self):
        context = super().get_serializer_context()
        if hasattr(self, "cycle"):
            context["cycle"] = self.cycle
        return context

    def check_owner_or_editor(self, record) -> None:
        if not self.is_editor and record.created_by_id != self.request.user.pk:
            raise PermissionDenied(OWN_ONLY)


class CropInputListView(CycleRecordView):
    serializer_class = CropInputSerializer

    def get_queryset(self):
        return CropInputModel.objects.filter(cycle=self.cycle).select_related(
            "created_by", "transaction", "cycle__crop_type"
        )

    @extend_schema(
        summary="Inputs used on a planting cycle", responses=CropInputSerializer(many=True)
    )
    def get(self, request: Request, farm_id: int, cycle_id: int) -> Response:
        return self.paginated(self.get_queryset())

    @extend_schema(
        summary="Record an input (any member; only owners/managers may give a cost)",
        responses=CropInputSerializer,
    )
    def post(self, request: Request, farm_id: int, cycle_id: int) -> Response:
        if request.data.get("cost_rwf") not in (None, "") and not self.is_editor:
            raise PermissionDenied(COST_DENIED)
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        cost = serializer.validated_data.get("cost_rwf")
        with transaction.atomic():
            item = serializer.save(cycle=self.cycle, created_by=request.user)
            if cost is not None:
                finance.sync_input_cost(item, cost, request.user)
        return Response(self.get_serializer(item).data, status=status.HTTP_201_CREATED)


class CropInputDetailView(CycleRecordView):
    serializer_class = CropInputSerializer

    def _input(self, input_id) -> CropInputModel:
        return self.get_object_or_404(
            CropInputModel.objects.filter(cycle=self.cycle).select_related("transaction"),
            input_id,
        )

    def _check_change(self, item: CropInputModel) -> None:
        if self.is_editor:
            return
        self.check_owner_or_editor(item)
        if finance.input_cost(item) is not None:
            raise PermissionDenied(COSTED_INPUT)

    @extend_schema(summary="Input details")
    def get(self, request: Request, farm_id: int, cycle_id: int, input_id: int) -> Response:
        return Response(self.get_serializer(self._input(input_id)).data)

    @extend_schema(
        summary="Update an input",
        description="A new `cost_rwf` updates the linked Finance entry; null voids it.",
    )
    def patch(self, request: Request, farm_id: int, cycle_id: int, input_id: int) -> Response:
        item = self._input(input_id)
        self._check_change(item)
        if "cost_rwf" in request.data and not self.is_editor:
            raise PermissionDenied(COST_DENIED)
        serializer = self.get_serializer(item, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        with transaction.atomic():
            item = serializer.save()
            if "cost_rwf" in serializer.validated_data:
                cost = serializer.validated_data["cost_rwf"]
            else:
                cost = finance.input_cost(item)  # keep the cost; refresh date/description
            if cost is not None or item.transaction_id is not None:
                finance.sync_input_cost(item, cost, request.user)
        return Response(self.get_serializer(item).data)

    @extend_schema(
        summary="Delete an input (its Finance entry is voided and kept)", responses={204: None}
    )
    def delete(self, request: Request, farm_id: int, cycle_id: int, input_id: int) -> Response:
        item = self._input(input_id)
        self._check_change(item)
        finance.delete_input(item, request.user)
        return Response(status=status.HTTP_204_NO_CONTENT)


class HarvestListView(CycleRecordView):
    serializer_class = HarvestSerializer

    def get_queryset(self):
        return Harvest.objects.filter(cycle=self.cycle).select_related("created_by")

    @extend_schema(summary="Harvests of a planting cycle", responses=HarvestSerializer(many=True))
    def get(self, request: Request, farm_id: int, cycle_id: int) -> Response:
        return self.paginated(self.get_queryset())

    @extend_schema(summary="Record a harvest (any member)")
    def post(self, request: Request, farm_id: int, cycle_id: int) -> Response:
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        harvest = serializer.save(cycle=self.cycle, created_by=request.user)
        return Response(self.get_serializer(harvest).data, status=status.HTTP_201_CREATED)


class HarvestDetailView(CycleRecordView):
    serializer_class = HarvestSerializer

    def _harvest(self, harvest_id) -> Harvest:
        return self.get_object_or_404(Harvest.objects.filter(cycle=self.cycle), harvest_id)

    @extend_schema(summary="Update a harvest (owner/manager, or the worker who recorded it)")
    def patch(self, request: Request, farm_id: int, cycle_id: int, harvest_id: int) -> Response:
        harvest = self._harvest(harvest_id)
        self.check_owner_or_editor(harvest)
        serializer = self.get_serializer(harvest, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)

    @extend_schema(
        summary="Delete a harvest (owner/manager, or the worker who recorded it)",
        responses={204: None},
    )
    def delete(self, request: Request, farm_id: int, cycle_id: int, harvest_id: int) -> Response:
        harvest = self._harvest(harvest_id)
        self.check_owner_or_editor(harvest)
        harvest.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


# --- Season summary ---------------------------------------------------------------------------
_money = serializers.DecimalField(max_digits=16, decimal_places=2)


class CropSummaryView(CycleQuerysetMixin, CropView):
    serializer_class = None

    @extend_schema(
        summary="Recorded costs, income and profit per planting cycle (owner/manager)",
        description="Filter by `season_year` and `season` (A, B or C). Only Finance entries "
        "linked to a cycle count; profit covers recorded entries only.",
        parameters=[
            OpenApiParameter("season_year", OpenApiTypes.INT),
            OpenApiParameter("season", OpenApiTypes.STR, enum=Season.values),
        ],
        responses=inline_serializer(
            "CropSummary",
            fields={
                "season_year": serializers.IntegerField(allow_null=True),
                "season": serializers.CharField(),
                "totals": inline_serializer(
                    "CropSummaryTotals",
                    fields={
                        "currency": serializers.CharField(),
                        "recorded_cost": _money,
                        "recorded_income": _money,
                        "profit": _money,
                        "cycle_count": serializers.IntegerField(),
                    },
                ),
                "harvest_by_crop": inline_serializer(
                    "HarvestByCrop",
                    many=True,
                    fields={
                        "crop": serializers.CharField(),
                        "unit": serializers.CharField(),
                        "quantity": serializers.DecimalField(max_digits=16, decimal_places=3),
                    },
                ),
                "cycles": PlantingCycleSerializer(many=True),
                "seasons": serializers.ListField(child=serializers.CharField()),
            },
        ),
    )
    def get(self, request: Request, farm_id: int) -> Response:
        require_role(self.membership, EDITORS, FINANCE_DENIED)
        year = int_param(request, "season_year")
        season = choice_param(request, "season", Season.values) or ""
        qs = self.get_queryset()
        if year is not None:
            qs = qs.filter(season_year=year)
        if season:
            qs = qs.filter(season=season)
        summary = season_summary(qs.order_by("crop_type__name", "planting_date", "id"))
        context = self.get_serializer_context()
        context["harvest_totals"] = summary["harvest_totals"]
        seasons = (
            PlantingCycle.objects.filter(farm=self.farm)
            .exclude(season="")
            .values_list("season_year", "season")
            .distinct()
            .order_by("-season_year", "-season")
        )
        return Response(
            {
                "season_year": year,
                "season": season,
                "totals": summary["totals"],
                "harvest_by_crop": summary["harvest_by_crop"],
                "cycles": PlantingCycleSerializer(
                    summary["cycles"], many=True, context=context
                ).data,
                "seasons": [f"{y}{s}" for y, s in seasons],
            }
        )

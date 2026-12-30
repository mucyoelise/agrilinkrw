"""Livestock endpoints under ``/farms/{farm_id}/`` (Phase 3b).

Access (docs/permissions.md, DEC-27). Membership is resolved first (``FarmScopedView``): non-members
get 404, and every id is looked up inside the farm in the URL.

- Species: anyone reads; owners/managers add, rename or delete the farm's own species.
- Animals and batches: anyone reads (prices only for owners/managers); owners/managers write.
- Movements: owners/managers record any type, correct and remove them; workers record births
  and deaths only, without a price.
- Livestock summary: counts only, any member.
"""

from collections import defaultdict
from datetime import timedelta

from django.db.models import Count, ProtectedError, Q, Sum
from django.db.models.functions import Coalesce
from django.utils import timezone
from django.utils.translation import gettext_lazy as _
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema, inline_serializer
from rest_framework import serializers, status
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.request import Request
from rest_framework.response import Response

from apps.farms.access import EDITORS, require_role
from apps.farms.scoped import FarmScopedView, choice_param, int_param
from apps.livestock import services
from apps.livestock.models import (
    OUT_TYPES,
    Animal,
    AnimalBatch,
    AnimalStatus,
    LivestockMovement,
    MovementType,
    Sex,
    Species,
)
from apps.livestock.serializers import (
    AnimalSerializer,
    BatchSerializer,
    MovementInputSerializer,
    MovementSerializer,
    MovementUpdateSerializer,
    SpeciesSerializer,
)
from apps.livestock.summaries import livestock_counts

EDIT_LIVESTOCK = _("Only farm owners and managers can register or change animals and batches.")
WORKER_MOVEMENTS = frozenset({MovementType.BIRTH, MovementType.DEATH})
WORKER_DENIED = _("Workers can record births and deaths only, without a price.")
EDIT_MOVEMENTS = _("Only farm owners and managers can change or remove recorded movements.")


class LivestockView(FarmScopedView):
    def get_serializer_context(self):
        context = super().get_serializer_context()
        context["can_see_finance"] = hasattr(self, "membership") and self.is_editor
        return context

    def require_editor(self, message=EDIT_LIVESTOCK) -> None:
        require_role(self.membership, EDITORS, message)

    def check_worker_movement(self, data: dict) -> None:
        if self.is_editor:
            return
        if data["movement_type"] not in WORKER_MOVEMENTS or data.get("price_rwf") is not None:
            raise PermissionDenied(WORKER_DENIED)


# --- Species ----------------------------------------------------------------------------------
class SpeciesListView(LivestockView):
    serializer_class = SpeciesSerializer
    pagination_class = None

    @extend_schema(summary="Species catalog plus this farm's own species")
    def get(self, request: Request, farm_id: int) -> Response:
        qs = Species.objects.available_to(self.farm).order_by("name", "id")
        return Response(self.get_serializer(qs, many=True).data)

    @extend_schema(summary="Add a species for this farm (owner/manager)")
    def post(self, request: Request, farm_id: int) -> Response:
        self.require_editor()
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        species = serializer.save(farm=self.farm, created_by=request.user)
        return Response(self.get_serializer(species).data, status=status.HTTP_201_CREATED)


class SpeciesDetailView(LivestockView):
    serializer_class = SpeciesSerializer

    def _own(self, species_id) -> Species:
        species = self.get_object_or_404(Species.objects.available_to(self.farm), species_id)
        self.require_editor()
        if species.farm_id is None:
            raise PermissionDenied(_("Species from the shared catalog cannot be changed."))
        return species

    @extend_schema(summary="Rename this farm's species (owner/manager)")
    def patch(self, request: Request, farm_id: int, species_id: int) -> Response:
        species = self._own(species_id)
        serializer = self.get_serializer(species, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)

    @extend_schema(summary="Delete an unused species of this farm (owner/manager)")
    def delete(self, request: Request, farm_id: int, species_id: int) -> Response:
        species = self._own(species_id)
        try:
            species.delete()
        except ProtectedError:
            raise ValidationError(
                {"detail": _("This species has animals or batches and cannot be deleted.")}
            ) from None
        return Response(status=status.HTTP_204_NO_CONTENT)


# --- Animals ----------------------------------------------------------------------------------
class AnimalQuerysetMixin:
    def get_queryset(self):
        return (
            Animal.objects.filter(farm=self.farm)
            .select_related("species", "mother")
            .prefetch_related("movements__transaction", "movements__created_by")
        )


class AnimalListView(AnimalQuerysetMixin, LivestockView):
    serializer_class = AnimalSerializer

    @extend_schema(
        summary="List individual animals",
        parameters=[
            OpenApiParameter(
                "status",
                OpenApiTypes.STR,
                enum=["all", *AnimalStatus.values],
                description="Default: active (on the farm)",
            ),
            OpenApiParameter("species", OpenApiTypes.INT),
            OpenApiParameter("sex", OpenApiTypes.STR, enum=Sex.values),
            OpenApiParameter("q", OpenApiTypes.STR, description="Search tag, name or breed"),
        ],
        responses=AnimalSerializer(many=True),
    )
    def get(self, request: Request, farm_id: int) -> Response:
        qs = self.get_queryset()
        state = choice_param(request, "status", ["all", *AnimalStatus.values]) or "active"
        if state != "all":
            qs = qs.filter(status=state)
        if (species := int_param(request, "species")) is not None:
            qs = qs.filter(species_id=species)
        if value := choice_param(request, "sex", Sex.values):
            qs = qs.filter(sex=value)
        if q := request.query_params.get("q", "").strip():
            qs = qs.filter(Q(tag__icontains=q) | Q(name__icontains=q) | Q(breed__icontains=q))
        return self.paginated(qs.order_by("tag", "id"))

    @extend_schema(summary="Register an animal with its arrival (owner/manager)")
    def post(self, request: Request, farm_id: int) -> Response:
        self.require_editor()
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = dict(serializer.validated_data)
        origin = data.pop("origin")
        arrived_on = data.pop("arrived_on")
        price = data.pop("price_rwf", None)
        animal = services.register_animal(
            {**data, "farm": self.farm}, origin, arrived_on, price, request.user
        )
        return Response(
            self.get_serializer(self.get_queryset().get(pk=animal.pk)).data,
            status=status.HTTP_201_CREATED,
        )


class AnimalDetailView(AnimalQuerysetMixin, LivestockView):
    serializer_class = AnimalSerializer

    def _animal(self, animal_id) -> Animal:
        return self.get_object_or_404(self.get_queryset(), animal_id)

    @extend_schema(summary="Animal details with arrival and departure")
    def get(self, request: Request, farm_id: int, animal_id: int) -> Response:
        return Response(self.get_serializer(self._animal(animal_id)).data)

    @extend_schema(summary="Update an animal's details (owner/manager)")
    def patch(self, request: Request, farm_id: int, animal_id: int) -> Response:
        animal = self._animal(animal_id)
        self.require_editor()
        serializer = self.get_serializer(animal, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(self.get_serializer(self._animal(animal_id)).data)

    @extend_schema(
        summary="Delete an animal registered by mistake (owner/manager)",
        description="Only animals without a departure. Their purchase entry is voided.",
        responses={204: None},
    )
    def delete(self, request: Request, farm_id: int, animal_id: int) -> Response:
        animal = self._animal(animal_id)
        self.require_editor()
        services.delete_record(animal, request.user)
        return Response(status=status.HTTP_204_NO_CONTENT)


# --- Batches ----------------------------------------------------------------------------------
class BatchQuerysetMixin:
    def get_queryset(self):
        return (
            AnimalBatch.objects.filter(farm=self.farm)
            .select_related("species")
            .annotate(
                current_count=Coalesce(Sum("movements__count_change"), 0),
                movement_count=Count("movements"),
            )
        )


class BatchListView(BatchQuerysetMixin, LivestockView):
    serializer_class = BatchSerializer

    @extend_schema(
        summary="List batches with their current count",
        parameters=[
            OpenApiParameter("species", OpenApiTypes.INT),
            OpenApiParameter(
                "active", OpenApiTypes.BOOL, description="true: only batches with animals left"
            ),
        ],
        responses=BatchSerializer(many=True),
    )
    def get(self, request: Request, farm_id: int) -> Response:
        qs = self.get_queryset()
        if (species := int_param(request, "species")) is not None:
            qs = qs.filter(species_id=species)
        if request.query_params.get("active") == "true":
            qs = qs.filter(current_count__gt=0)
        return self.paginated(qs.order_by("-started_on", "-id"))

    @extend_schema(summary="Start a batch with its first arrival (owner/manager)")
    def post(self, request: Request, farm_id: int) -> Response:
        self.require_editor()
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = dict(serializer.validated_data)
        origin = data.pop("origin")
        count = data.pop("initial_count")
        price = data.pop("price_rwf", None)
        batch = services.create_batch(
            {**data, "farm": self.farm}, origin, count, price, request.user
        )
        return Response(
            self.get_serializer(self.get_queryset().get(pk=batch.pk)).data,
            status=status.HTTP_201_CREATED,
        )


class BatchDetailView(BatchQuerysetMixin, LivestockView):
    serializer_class = BatchSerializer

    def _batch(self, batch_id) -> AnimalBatch:
        return self.get_object_or_404(self.get_queryset(), batch_id)

    @extend_schema(summary="Batch details with its current count")
    def get(self, request: Request, farm_id: int, batch_id: int) -> Response:
        return Response(self.get_serializer(self._batch(batch_id)).data)

    @extend_schema(summary="Rename or describe a batch (owner/manager)")
    def patch(self, request: Request, farm_id: int, batch_id: int) -> Response:
        batch = self._batch(batch_id)
        self.require_editor()
        serializer = self.get_serializer(batch, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(self.get_serializer(self._batch(batch_id)).data)

    @extend_schema(
        summary="Delete a batch started by mistake (owner/manager)",
        description="Only batches with no movement besides the first one.",
        responses={204: None},
    )
    def delete(self, request: Request, farm_id: int, batch_id: int) -> Response:
        batch = self._batch(batch_id)
        self.require_editor()
        services.delete_record(batch, request.user)
        return Response(status=status.HTTP_204_NO_CONTENT)


# --- Movements --------------------------------------------------------------------------------
class TargetMovementView(LivestockView):
    """Movements of one animal or batch, resolved inside the farm before the handler runs."""

    target_model = None
    target_kwarg = ""

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        self.target = self.get_object_or_404(
            self.target_model.objects.filter(farm=self.farm).select_related("species"),
            kwargs[self.target_kwarg],
        )

    def movements(self):
        field = "animal" if self.target_model is Animal else "batch"
        return LivestockMovement.objects.filter(**{field: self.target}).select_related(
            "transaction", "created_by"
        )

    def get_serializer_class(self):
        return MovementSerializer


class TargetMovementListMixin:
    @extend_schema(summary="Movements, newest first", responses=MovementSerializer(many=True))
    def get(self, request: Request, farm_id: int, **kwargs) -> Response:
        return self.paginated(self.movements().order_by("-date", "-id"))


class AnimalMovementListView(TargetMovementListMixin, TargetMovementView):
    target_model = Animal
    target_kwarg = "animal_id"

    @extend_schema(
        summary="Record an animal's departure (sale, death, slaughter, transfer)",
        description="Workers may record deaths only. A sale price posts a linked income entry.",
        request=MovementInputSerializer,
        responses=MovementSerializer,
    )
    def post(self, request: Request, farm_id: int, animal_id: int) -> Response:
        serializer = MovementInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        self.check_worker_movement(data)
        if data["movement_type"] not in OUT_TYPES:
            raise ValidationError(
                {"movement_type": [_("An animal's arrival is recorded when it is registered.")]}
            )
        movement = services.record_departure(
            self.target,
            data["movement_type"],
            data["date"],
            data.get("price_rwf"),
            data["notes"],
            request.user,
        )
        return Response(
            MovementSerializer(movement, context=self.get_serializer_context()).data,
            status=status.HTTP_201_CREATED,
        )


class BatchMovementListView(TargetMovementListMixin, TargetMovementView):
    target_model = AnimalBatch
    target_kwarg = "batch_id"

    @extend_schema(
        summary="Record a change in a batch's count",
        description="Workers may record births and deaths only. Counts never go below zero.",
        request=MovementInputSerializer,
        responses=MovementSerializer,
    )
    def post(self, request: Request, farm_id: int, batch_id: int) -> Response:
        serializer = MovementInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        self.check_worker_movement(data)
        if data["date"] < self.target.started_on:
            raise ValidationError({"date": [_("This date is before the batch started.")]})
        movement = services.record_batch_movement(
            self.target,
            data["movement_type"],
            data["date"],
            data["count_change"],
            data.get("price_rwf"),
            data["notes"],
            request.user,
        )
        return Response(
            MovementSerializer(movement, context=self.get_serializer_context()).data,
            status=status.HTTP_201_CREATED,
        )


class MovementDetailMixin:
    def _movement(self, movement_id) -> LivestockMovement:
        movement = self.get_object_or_404(self.movements(), movement_id)
        self.require_editor(EDIT_MOVEMENTS)
        return movement

    def _check_dates(self, movement: LivestockMovement, new_date) -> None:
        if self.target_model is AnimalBatch:
            if new_date < self.target.started_on:
                raise ValidationError({"date": [_("This date is before the batch started.")]})
            return
        others = self.movements().exclude(pk=movement.pk)
        if movement.count_change > 0:
            departure = others.filter(count_change__lt=0).first()
            if departure and new_date > departure.date:
                raise ValidationError({"date": [_("The arrival cannot be after the departure.")]})
            birth = self.target.birth_date
            if birth and new_date < birth:
                raise ValidationError({"date": [_("The arrival cannot be before the birth date.")]})
        else:
            arrival = others.filter(count_change__gt=0).first()
            if arrival and new_date < arrival.date:
                raise ValidationError({"date": [_("The departure cannot be before the arrival.")]})

    @extend_schema(
        summary="Correct a movement (owner/manager)",
        description="`price_rwf` updates or (null) voids the linked Finance entry.",
        request=MovementUpdateSerializer,
        responses=MovementSerializer,
    )
    def patch(self, request: Request, farm_id: int, movement_id: int, **kwargs) -> Response:
        movement = self._movement(movement_id)
        serializer = MovementUpdateSerializer(data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        data = dict(serializer.validated_data)
        changes = {}
        if "date" in data:
            self._check_dates(movement, data["date"])
            changes["date"] = data["date"]
        if "notes" in data:
            changes["notes"] = data["notes"]
        if "count" in data:
            if movement.animal_id:
                raise ValidationError(
                    {"count": [_("An animal movement always counts one animal.")]}
                )
            sign = 1 if movement.count_change > 0 else -1
            changes["count_change"] = sign * data["count"]
        price_given = "price_rwf" in data
        movement = services.update_movement(
            movement, changes, price_given, data.get("price_rwf"), request.user
        )
        return Response(MovementSerializer(movement, context=self.get_serializer_context()).data)

    @extend_schema(
        summary="Remove a movement (owner/manager)",
        description="Removing an animal's departure brings it back on the farm. Linked Finance "
        "entries are voided.",
        responses={204: None},
    )
    def delete(self, request: Request, farm_id: int, movement_id: int, **kwargs) -> Response:
        movement = self._movement(movement_id)
        services.delete_movement(movement, request.user)
        return Response(status=status.HTTP_204_NO_CONTENT)


class AnimalMovementDetailView(MovementDetailMixin, TargetMovementView):
    target_model = Animal
    target_kwarg = "animal_id"


class BatchMovementDetailView(MovementDetailMixin, TargetMovementView):
    target_model = AnimalBatch
    target_kwarg = "batch_id"


# --- Summary ----------------------------------------------------------------------------------
class LivestockSummaryView(LivestockView):
    serializer_class = None

    @extend_schema(
        summary="Head counts per species and recent movements (any member)",
        responses=inline_serializer(
            "LivestockSummary",
            fields={
                "by_species": inline_serializer(
                    "SpeciesCount",
                    many=True,
                    fields={
                        "species": inline_serializer(
                            "SpeciesRef",
                            fields={
                                "id": serializers.IntegerField(),
                                "name": serializers.CharField(),
                            },
                        ),
                        "animals": serializers.IntegerField(),
                        "in_batches": serializers.IntegerField(),
                        "total": serializers.IntegerField(),
                    },
                ),
                "head_count": serializers.IntegerField(),
                "animals": serializers.IntegerField(),
                "active_batches": serializers.IntegerField(),
                "last_30_days": serializers.DictField(child=serializers.IntegerField()),
            },
        ),
    )
    def get(self, request: Request, farm_id: int) -> Response:
        data = livestock_counts(self.farm)
        since = timezone.localdate() - timedelta(days=29)
        recent: dict[str, int] = defaultdict(int)
        for item in (
            LivestockMovement.objects.filter(farm=self.farm, date__gte=since)
            .values("movement_type")
            .annotate(n=Sum("count_change"))
        ):
            recent[item["movement_type"]] = abs(item["n"] or 0)
        data["last_30_days"] = dict(recent)
        return Response(data)

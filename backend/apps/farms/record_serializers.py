"""Serializers for farm records: plots, activities and financial transactions (Phase 2).

Every serializer receives the farm in its context (``context["farm"]``). Related plots are looked up
**only inside that farm**, so an id from another farm is rejected like a non-existent one.
"""

from decimal import Decimal

from django.utils import timezone
from django.utils.translation import gettext_lazy as _
from rest_framework import serializers

from apps.crops.refs import FarmCycleField
from apps.farms.models import (
    CATEGORIES_BY_KIND,
    ActivityStatus,
    FarmActivity,
    FinancialTransaction,
    Plot,
    TransactionSource,
)
from apps.livestock.care import target_ref


def _farm(serializer: serializers.Serializer):
    return serializer.context.get("farm")


def _final(serializer: serializers.Serializer, attrs: dict, field: str):
    """The value a field will have after this (possibly partial) update."""
    if field in attrs:
        return attrs[field]
    return getattr(serializer.instance, field, None) if serializer.instance else None


class PlotRefSerializer(serializers.ModelSerializer):
    archived = serializers.SerializerMethodField()

    class Meta:
        model = Plot
        fields = ["id", "name", "archived"]

    def get_archived(self, plot: Plot) -> bool:
        return plot.archived_at is not None


class UserRefSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    full_name = serializers.CharField()


class FarmPlotField(serializers.PrimaryKeyRelatedField):
    """A plot of the current farm that is not archived."""

    def get_queryset(self):
        farm = self.context.get("farm")
        if farm is None:
            return Plot.objects.none()
        return Plot.objects.filter(farm=farm, archived_at__isnull=True)

    def use_pk_only_optimization(self) -> bool:
        return False

    def to_representation(self, value: Plot):
        return PlotRefSerializer(value).data


class PlotSerializer(serializers.ModelSerializer):
    area_value = serializers.DecimalField(
        max_digits=12, decimal_places=4, min_value=Decimal("0.0001")
    )
    area_hectares = serializers.SerializerMethodField()

    class Meta:
        model = Plot
        fields = [
            "id",
            "name",
            "area_value",
            "area_unit",
            "area_hectares",
            "notes",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "created_at", "updated_at"]
        extra_kwargs = {"notes": {"max_length": 1000}}

    def get_area_hectares(self, plot: Plot) -> str:
        return f"{plot.area_hectares:.4f}"

    def validate_name(self, value: str) -> str:
        value = value.strip()
        if not value:
            raise serializers.ValidationError(_("This field may not be blank."))
        duplicates = Plot.objects.filter(
            farm=_farm(self), archived_at__isnull=True, name__iexact=value
        )
        if self.instance is not None:
            duplicates = duplicates.exclude(pk=self.instance.pk)
        if duplicates.exists():
            raise serializers.ValidationError(_("This farm already has a plot with this name."))
        return value


class ActivitySerializer(serializers.ModelSerializer):
    plot = FarmPlotField(required=False, allow_null=True)
    created_by = serializers.SerializerMethodField()

    class Meta:
        model = FarmActivity
        fields = [
            "id",
            "title",
            "category",
            "date",
            "status",
            "plot",
            "details",
            "completed_at",
            "created_by",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "completed_at", "created_at", "updated_at"]
        extra_kwargs = {"details": {"max_length": 2000}}

    def get_created_by(self, activity: FarmActivity) -> dict | None:
        user = activity.created_by
        return {"id": user.pk, "full_name": user.full_name} if user else None

    def validate_title(self, value: str) -> str:
        value = value.strip()
        if not value:
            raise serializers.ValidationError(_("This field may not be blank."))
        return value

    def validate(self, attrs):
        status = _final(self, attrs, "status") or ActivityStatus.PLANNED
        previous = self.instance.status if self.instance else None
        if status == ActivityStatus.DONE and previous != ActivityStatus.DONE:
            attrs["completed_at"] = timezone.now()
        elif status == ActivityStatus.PLANNED:
            attrs["completed_at"] = None
        return attrs


class TransactionSerializer(serializers.ModelSerializer):
    amount_rwf = serializers.DecimalField(
        max_digits=14, decimal_places=2, min_value=Decimal("0.01")
    )
    plot = FarmPlotField(required=False, allow_null=True)
    planting_cycle = FarmCycleField(required=False, allow_null=True)
    origin = serializers.SerializerMethodField()
    created_by = serializers.SerializerMethodField()

    class Meta:
        model = FinancialTransaction
        fields = [
            "id",
            "kind",
            "category",
            "amount_rwf",
            "date",
            "description",
            "plot",
            "planting_cycle",
            "source",
            "origin",
            "created_by",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "source", "created_at", "updated_at"]

    def get_created_by(self, txn: FinancialTransaction) -> dict | None:
        user = txn.created_by
        return {"id": user.pk, "full_name": user.full_name} if user else None

    def get_origin(self, txn: FinancialTransaction) -> dict | None:
        """The record that posted this entry (DEC-25), for linking back to it; null if manual."""
        if txn.source == TransactionSource.CROP_INPUT and txn.planting_cycle_id:
            ref = FarmCycleField().to_representation(txn.planting_cycle)
            return {"kind": "planting_cycle", **ref}
        if txn.source == TransactionSource.LIVESTOCK:
            movement = getattr(txn, "livestock_movement", None)
            if movement is not None and movement.animal_id:
                animal = movement.animal
                label = f"{animal.species.name} #{animal.tag}"
                return {"kind": "animal", "id": animal.pk, "label": label}
            if movement is not None and movement.batch_id:
                return {"kind": "batch", "id": movement.batch_id, "label": movement.batch.name}
            for related in ("health_record", "feeding_record"):
                record = getattr(txn, related, None)
                if record is not None:
                    return target_ref(record)
        if txn.source == TransactionSource.MARKETPLACE:
            # Only the active link is kept on the order; a removed (voided) entry has none.
            for related in ("sale_order", "purchase_order"):
                order = getattr(txn, related, None)
                if order is not None:
                    return {
                        "kind": "marketplace_order",
                        "id": order.pk,
                        "label": f"order #{order.pk}",
                    }
        if txn.source == TransactionSource.TRANSPORT:
            for related in ("transport_as_requester", "transport_as_provider"):
                job = getattr(txn, related, None)
                if job is not None:
                    label = f"transport request #{job.pk}"
                    return {"kind": "transport_request", "id": job.pk, "label": label}
        return None

    def validate_description(self, value: str) -> str:
        return value.strip()

    def validate(self, attrs):
        kind = _final(self, attrs, "kind")
        category = _final(self, attrs, "category")
        if kind and category and category not in CATEGORIES_BY_KIND[kind]:
            raise serializers.ValidationError(
                {
                    "category": [
                        _("This category cannot be used for {kind} entries.").format(kind=kind)
                    ]
                }
            )
        cycle = attrs.get("planting_cycle")
        if cycle is not None:
            # An entry for a planting cycle belongs to that cycle's plot.
            plot = attrs.get("plot", serializers.empty)
            if plot is serializers.empty or plot is None:
                attrs["plot"] = cycle.plot
            elif plot != cycle.plot:
                raise serializers.ValidationError(
                    {"plot": [_("This plot does not match the planting cycle's plot.")]}
                )
        return attrs


class MyTransactionSerializer(TransactionSerializer):
    """Read-only entry in the all-farms finance list, with the farm it belongs to."""

    farm = serializers.SerializerMethodField()

    class Meta(TransactionSerializer.Meta):
        fields = [*TransactionSerializer.Meta.fields, "farm"]
        read_only_fields = fields

    def get_farm(self, txn: FinancialTransaction) -> dict:
        return {"id": txn.farm_id, "name": txn.farm.name}

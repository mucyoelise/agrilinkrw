"""Crop serializers. Context: ``farm`` (always), ``cycle`` (inputs/harvests), ``can_see_finance``.

Related records are only looked up inside the farm in the context, so ids from another farm are
rejected exactly like ids that do not exist.
"""

from decimal import Decimal

from django.utils.translation import gettext_lazy as _
from rest_framework import serializers

from apps.crops.finance import input_cost
from apps.crops.models import CropInput as CropInputModel
from apps.crops.models import CropType, Harvest, PlantingCycle
from apps.farms.record_serializers import FarmPlotField

MONEY = {"max_digits": 16, "decimal_places": 2}


def _final(serializer: serializers.Serializer, attrs: dict, field: str):
    if field in attrs:
        return attrs[field]
    return getattr(serializer.instance, field, None) if serializer.instance else None


def _created_by(obj) -> dict | None:
    user = obj.created_by
    return {"id": user.pk, "full_name": user.full_name} if user else None


class CropTypeSerializer(serializers.ModelSerializer):
    custom = serializers.SerializerMethodField()

    class Meta:
        model = CropType
        fields = ["id", "name", "category", "custom"]
        read_only_fields = ["id"]

    def get_custom(self, crop: CropType) -> bool:
        return crop.farm_id is not None

    def validate_name(self, value: str) -> str:
        value = value.strip()
        if not value:
            raise serializers.ValidationError(_("This field may not be blank."))
        clash = CropType.objects.available_to(self.context["farm"]).filter(name__iexact=value)
        if self.instance is not None:
            clash = clash.exclude(pk=self.instance.pk)
        if clash.exists():
            raise serializers.ValidationError(_("This crop is already in the list."))
        return value


class FarmCropTypeField(serializers.PrimaryKeyRelatedField):
    def get_queryset(self):
        farm = self.context.get("farm")
        return CropType.objects.available_to(farm) if farm else CropType.objects.none()

    def use_pk_only_optimization(self) -> bool:
        return False

    def to_representation(self, value: CropType):
        return CropTypeSerializer(value).data


class PlantingCycleSerializer(serializers.ModelSerializer):
    crop_type = FarmCropTypeField()
    plot = FarmPlotField()
    season_year = serializers.IntegerField(
        required=False, allow_null=True, min_value=2000, max_value=2100
    )
    season_label = serializers.CharField(read_only=True)
    harvest_totals = serializers.SerializerMethodField()
    input_count = serializers.SerializerMethodField()
    harvest_count = serializers.SerializerMethodField()
    finance = serializers.SerializerMethodField()

    class Meta:
        model = PlantingCycle
        fields = [
            "id",
            "crop_type",
            "variety",
            "plot",
            "season_year",
            "season",
            "season_label",
            "planting_date",
            "expected_harvest_date",
            "ended_on",
            "status",
            "notes",
            "input_count",
            "harvest_count",
            "harvest_totals",
            "finance",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "created_at", "updated_at"]
        extra_kwargs = {"notes": {"max_length": 2000}, "variety": {"max_length": 120}}

    def get_harvest_totals(self, cycle) -> list[dict]:
        totals = self.context.get("harvest_totals", {}).get(cycle.pk, [])
        return [{"unit": unit, "quantity": f"{qty.normalize():f}"} for unit, qty in totals]

    def get_input_count(self, cycle) -> int:
        return getattr(cycle, "input_count", 0) or 0

    def get_harvest_count(self, cycle) -> int:
        return getattr(cycle, "harvest_count", 0) or 0

    def get_finance(self, cycle) -> dict | None:
        """Recorded money for this cycle; null for members who may not see finances."""
        if not self.context.get("can_see_finance"):
            return None
        cost = getattr(cycle, "recorded_cost", None) or Decimal("0")
        income = getattr(cycle, "recorded_income", None) or Decimal("0")
        return {
            "currency": "RWF",
            "recorded_cost": f"{cost:.2f}",
            "recorded_income": f"{income:.2f}",
            "profit": f"{income - cost:.2f}",
            "entry_count": getattr(cycle, "entry_count", 0) or 0,
        }

    def validate_variety(self, value: str) -> str:
        return value.strip()

    def validate(self, attrs):
        errors = {}
        year = _final(self, attrs, "season_year")
        season = _final(self, attrs, "season") or ""
        if bool(year) != bool(season):
            errors["season" if year else "season_year"] = [
                _("Give both the season and its year, or neither.")
            ]
        planting = _final(self, attrs, "planting_date")
        for field in ("expected_harvest_date", "ended_on"):
            value = _final(self, attrs, field)
            if planting and value and value < planting:
                errors[field] = [_("This date cannot be before the planting date.")]
        if errors:
            raise serializers.ValidationError(errors)
        if not season:
            attrs["season"] = ""
        if (
            self.instance is not None
            and "plot" in attrs
            and attrs["plot"] != self.instance.plot
            and (self.instance.inputs.exists() or self.instance.harvests.exists())
        ):
            raise serializers.ValidationError(
                {"plot": [_("The plot cannot change once inputs or harvests are recorded.")]}
            )
        return attrs


class CropInputSerializer(serializers.ModelSerializer):
    quantity = serializers.DecimalField(max_digits=12, decimal_places=3, min_value=Decimal("0.001"))
    cost_rwf = serializers.DecimalField(
        max_digits=14,
        decimal_places=2,
        min_value=Decimal("0.01"),
        required=False,
        allow_null=True,
        help_text="Posted to Finance as one linked expense. Hidden from workers.",
    )
    created_by = serializers.SerializerMethodField()

    class Meta:
        model = CropInputModel
        fields = [
            "id",
            "date",
            "input_type",
            "product_name",
            "quantity",
            "unit",
            "cost_rwf",
            "notes",
            "created_by",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "created_at", "updated_at"]

    def get_created_by(self, obj) -> dict | None:
        return _created_by(obj)

    def validate_product_name(self, value: str) -> str:
        value = value.strip()
        if not value:
            raise serializers.ValidationError(_("This field may not be blank."))
        return value

    def to_representation(self, instance):
        data = super().to_representation(instance)
        if self.context.get("can_see_finance"):
            cost = input_cost(instance)
            data["cost_rwf"] = f"{cost:.2f}" if cost is not None else None
        else:
            data.pop("cost_rwf", None)
        return data

    def create(self, validated_data):
        validated_data.pop("cost_rwf", None)
        return super().create(validated_data)

    def update(self, instance, validated_data):
        validated_data.pop("cost_rwf", None)
        return super().update(instance, validated_data)


class HarvestSerializer(serializers.ModelSerializer):
    quantity = serializers.DecimalField(max_digits=12, decimal_places=3, min_value=Decimal("0.001"))
    created_by = serializers.SerializerMethodField()

    class Meta:
        model = Harvest
        fields = [
            "id",
            "date",
            "quantity",
            "unit",
            "notes",
            "created_by",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "created_at", "updated_at"]

    def get_created_by(self, obj) -> dict | None:
        return _created_by(obj)

    def validate_date(self, value):
        cycle = self.context["cycle"]
        if value < cycle.planting_date:
            raise serializers.ValidationError(_("A harvest cannot be before the planting date."))
        return value

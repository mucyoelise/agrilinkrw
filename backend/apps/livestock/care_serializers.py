"""Serializers for care records. Context: ``farm``, ``can_see_finance``.

The animal or batch is chosen on creation and cannot change afterwards. Ids are looked up inside
the farm, so another farm's animal or batch is rejected like a missing one.
"""

from datetime import timedelta
from decimal import Decimal

from django.utils.translation import gettext_lazy as _
from rest_framework import serializers

from apps.livestock import care
from apps.livestock.models import (
    AnimalBatch,
    BreedingOutcome,
    BreedingRecord,
    FeedingRecord,
    HealthRecord,
    ProductionRecord,
    ProductType,
    ProductUnit,
    Sex,
)
from apps.livestock.serializers import FarmAnimalField

COST = {
    "max_digits": 14,
    "decimal_places": 2,
    "min_value": Decimal("0.01"),
    "required": False,
    "allow_null": True,
    "write_only": True,
}
QUANTITY = {"max_digits": 12, "decimal_places": 3, "min_value": Decimal("0.001")}

UNITS_FOR_PRODUCT = {
    ProductType.MILK: {ProductUnit.LITRE},
    ProductType.EGGS: {ProductUnit.EGG, ProductUnit.TRAY},
    ProductType.MEAT: {ProductUnit.KG},
    ProductType.MANURE: {ProductUnit.KG},
    ProductType.OTHER: set(ProductUnit.values),
}


class FarmBatchField(serializers.PrimaryKeyRelatedField):
    def get_queryset(self):
        farm = self.context.get("farm")
        return AnimalBatch.objects.filter(farm=farm) if farm else AnimalBatch.objects.none()

    def use_pk_only_optimization(self) -> bool:
        return False

    def to_representation(self, value: AnimalBatch):
        return {"id": value.pk, "name": value.name}


def _final(serializer, attrs, field):
    if field in attrs:
        return attrs[field]
    return getattr(serializer.instance, field, None) if serializer.instance else None


class CareSerializer(serializers.ModelSerializer):
    animal = FarmAnimalField(required=False, allow_null=True)
    batch = FarmBatchField(required=False, allow_null=True)
    target = serializers.SerializerMethodField()
    created_by = serializers.SerializerMethodField()

    target_fields = ("animal", "batch")
    common_fields = ["id", "animal", "batch", "target", "date", "notes", "created_by", "created_at"]

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        if self.instance is not None and not isinstance(self.instance, list | tuple):
            for field in self.target_fields:
                if field in self.fields:
                    self.fields[field].read_only = True

    def get_target(self, record) -> dict:
        return care.target_ref(record)

    def get_created_by(self, record) -> dict | None:
        user = record.created_by
        return {"id": user.pk, "full_name": user.full_name} if user else None

    def validate(self, attrs):
        animal = _final(self, attrs, "animal")
        batch = _final(self, attrs, "batch") if "batch" in self.fields else None
        if bool(animal) == bool(batch):
            raise serializers.ValidationError(
                {"animal": [_("Choose either one animal or one batch.")]}
            )
        when = _final(self, attrs, "date")
        if when is not None:
            care.check_date_on_farm(animal or batch, when)
        for field in ("title", "feed", "given_by", "sire_details"):
            if isinstance(attrs.get(field), str):
                attrs[field] = attrs[field].strip()
        return attrs

    def to_representation(self, instance):
        data = super().to_representation(instance)
        if "cost_rwf" in self.fields:
            if self.context.get("can_see_finance"):
                cost = care.record_cost(instance)
                data["cost_rwf"] = f"{cost:.2f}" if cost is not None else None
            else:
                data.pop("cost_rwf", None)
        return data


class HealthRecordSerializer(CareSerializer):
    cost_rwf = serializers.DecimalField(**COST)
    reminder_open = serializers.SerializerMethodField()

    class Meta:
        model = HealthRecord
        fields = [
            *CareSerializer.common_fields,
            "kind",
            "title",
            "given_by",
            "next_due_date",
            "reminder_open",
            "cost_rwf",
        ]

    def get_reminder_open(self, record) -> bool:
        return record.next_due_date is not None and record.reminder_resolved_at is None

    def validate(self, attrs):
        attrs = super().validate(attrs)
        if not (attrs.get("title") or getattr(self.instance, "title", "")):
            raise serializers.ValidationError({"title": [_("This field may not be blank.")]})
        due = _final(self, attrs, "next_due_date")
        when = _final(self, attrs, "date")
        if due and when and due <= when:
            raise serializers.ValidationError(
                {"next_due_date": [_("The next due date must be after the date of this record.")]}
            )
        if "next_due_date" in attrs and self.instance is not None:
            attrs["reminder_resolved_at"] = None  # a new due date opens the reminder again
        return attrs


class FeedingRecordSerializer(CareSerializer):
    quantity = serializers.DecimalField(**QUANTITY)
    cost_rwf = serializers.DecimalField(**COST)

    class Meta:
        model = FeedingRecord
        fields = [*CareSerializer.common_fields, "feed", "quantity", "unit", "cost_rwf"]

    def validate(self, attrs):
        attrs = super().validate(attrs)
        if not (attrs.get("feed") or getattr(self.instance, "feed", "")):
            raise serializers.ValidationError({"feed": [_("This field may not be blank.")]})
        return attrs


class ProductionRecordSerializer(CareSerializer):
    quantity = serializers.DecimalField(**QUANTITY)

    class Meta:
        model = ProductionRecord
        fields = [*CareSerializer.common_fields, "product", "quantity", "unit"]

    def validate(self, attrs):
        attrs = super().validate(attrs)
        product = _final(self, attrs, "product")
        unit = _final(self, attrs, "unit")
        if product and unit and unit not in UNITS_FOR_PRODUCT[product]:
            raise serializers.ValidationError(
                {
                    "unit": [
                        _("This unit cannot be used for {product}.").format(
                            product=ProductType(product).label.lower()
                        )
                    ]
                }
            )
        return attrs


class BreedingRecordSerializer(CareSerializer):
    sire = FarmAnimalField(required=False, allow_null=True)
    batch = None
    target_fields = ("animal",)

    class Meta:
        model = BreedingRecord
        fields = [
            "id",
            "animal",
            "target",
            "date",
            "method",
            "sire",
            "sire_details",
            "expected_birth_date",
            "outcome",
            "outcome_date",
            "offspring_count",
            "notes",
            "created_by",
            "created_at",
        ]
        extra_kwargs = {"animal": {"required": True}}

    def validate(self, attrs):
        attrs = super().validate(attrs)
        mother = _final(self, attrs, "animal")
        if mother.sex != Sex.FEMALE:
            raise serializers.ValidationError({"animal": [_("Breeding is recorded on a female.")]})
        sire = attrs.get("sire")
        if sire is not None:
            if sire.sex != Sex.MALE:
                raise serializers.ValidationError({"sire": [_("The sire must be a male.")]})
            if sire.species_id != mother.species_id:
                raise serializers.ValidationError(
                    {"sire": [_("The sire must be the same species.")]}
                )
        when = _final(self, attrs, "date")
        expected = _final(self, attrs, "expected_birth_date")
        if self.instance is None and expected is None and mother.species.gestation_days:
            attrs["expected_birth_date"] = when + timedelta(days=mother.species.gestation_days)
        elif expected and when and expected <= when:
            raise serializers.ValidationError(
                {"expected_birth_date": [_("The expected birth must be after the mating date.")]}
            )
        outcome = _final(self, attrs, "outcome") or BreedingOutcome.PENDING
        outcome_date = _final(self, attrs, "outcome_date")
        if outcome == BreedingOutcome.PENDING:
            attrs["outcome_date"] = None
            attrs["offspring_count"] = None
        else:
            if outcome_date is None:
                raise serializers.ValidationError(
                    {"outcome_date": [_("Give the date of the outcome.")]}
                )
            if outcome_date < when:
                raise serializers.ValidationError(
                    {"outcome_date": [_("The outcome cannot be before the mating date.")]}
                )
            if outcome != BreedingOutcome.BORN:
                attrs["offspring_count"] = None
        return attrs

"""Livestock serializers. Context: ``farm`` (always), ``can_see_finance`` (owners/managers)."""

from decimal import Decimal

from django.utils import timezone
from django.utils.translation import gettext_lazy as _
from rest_framework import serializers

from apps.livestock.models import (
    IN_TYPES,
    OUT_TYPES,
    PRICED_TYPES,
    Animal,
    AnimalBatch,
    LivestockMovement,
    MovementType,
    Species,
)
from apps.livestock.services import movement_price

PRICE = {
    "max_digits": 14,
    "decimal_places": 2,
    "min_value": Decimal("0.01"),
    "required": False,
    "allow_null": True,
}


def _created_by(obj) -> dict | None:
    user = obj.created_by
    return {"id": user.pk, "full_name": user.full_name} if user else None


class SpeciesSerializer(serializers.ModelSerializer):
    custom = serializers.SerializerMethodField()

    class Meta:
        model = Species
        fields = ["id", "name", "default_tracking", "custom"]
        read_only_fields = ["id"]

    def get_custom(self, species: Species) -> bool:
        return species.farm_id is not None

    def validate_name(self, value: str) -> str:
        value = value.strip()
        if not value:
            raise serializers.ValidationError(_("This field may not be blank."))
        clash = Species.objects.available_to(self.context["farm"]).filter(name__iexact=value)
        if self.instance is not None:
            clash = clash.exclude(pk=self.instance.pk)
        if clash.exists():
            raise serializers.ValidationError(_("This species is already in the list."))
        return value


class FarmSpeciesField(serializers.PrimaryKeyRelatedField):
    def get_queryset(self):
        farm = self.context.get("farm")
        return Species.objects.available_to(farm) if farm else Species.objects.none()

    def use_pk_only_optimization(self) -> bool:
        return False

    def to_representation(self, value: Species):
        return SpeciesSerializer(value).data


class FarmAnimalField(serializers.PrimaryKeyRelatedField):
    """An animal of the current farm."""

    def get_queryset(self):
        farm = self.context.get("farm")
        return Animal.objects.filter(farm=farm) if farm else Animal.objects.none()

    def use_pk_only_optimization(self) -> bool:
        return False

    def to_representation(self, value: Animal):
        return {"id": value.pk, "tag": value.tag, "name": value.name}


class MovementSerializer(serializers.ModelSerializer):
    """Read shape of a movement; ``price_rwf`` only for members who may see finances."""

    count = serializers.SerializerMethodField()
    created_by = serializers.SerializerMethodField()

    class Meta:
        model = LivestockMovement
        fields = [
            "id",
            "movement_type",
            "date",
            "count",
            "count_change",
            "notes",
            "created_by",
            "created_at",
        ]

    def get_count(self, movement) -> int:
        return abs(movement.count_change)

    def get_created_by(self, obj) -> dict | None:
        return _created_by(obj)

    def to_representation(self, instance):
        data = super().to_representation(instance)
        if self.context.get("can_see_finance"):
            price = movement_price(instance)
            data["price_rwf"] = f"{price:.2f}" if price is not None else None
        return data


def _arrival_departure(animal: Animal) -> tuple:
    arrival = departure = None
    for movement in animal.movements.all():  # prefetched
        if movement.count_change > 0:
            arrival = movement
        else:
            departure = movement
    return arrival, departure


class AnimalSerializer(serializers.ModelSerializer):
    species = FarmSpeciesField()
    mother = FarmAnimalField(required=False, allow_null=True)
    # Arrival, used on creation only.
    origin = serializers.ChoiceField(
        choices=[(t.value, t.label) for t in MovementType if t in IN_TYPES], write_only=True
    )
    arrived_on = serializers.DateField(write_only=True)
    price_rwf = serializers.DecimalField(write_only=True, **PRICE)
    arrival = serializers.SerializerMethodField()
    departure = serializers.SerializerMethodField()

    class Meta:
        model = Animal
        fields = [
            "id",
            "species",
            "tag",
            "name",
            "breed",
            "sex",
            "birth_date",
            "birth_date_estimated",
            "mother",
            "status",
            "notes",
            "origin",
            "arrived_on",
            "price_rwf",
            "arrival",
            "departure",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "status", "created_at", "updated_at"]
        extra_kwargs = {"notes": {"max_length": 2000}}

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        if self.instance is not None and not isinstance(self.instance, list | tuple):
            # Arrival details are changed through the arrival movement, not the animal.
            for field in ("origin", "arrived_on", "price_rwf"):
                self.fields.pop(field, None)

    def _movement(self, movement) -> dict | None:
        if movement is None:
            return None
        return MovementSerializer(movement, context=self.context).data

    def get_arrival(self, animal) -> dict | None:
        return self._movement(_arrival_departure(animal)[0])

    def get_departure(self, animal) -> dict | None:
        return self._movement(_arrival_departure(animal)[1])

    def validate_tag(self, value: str) -> str:
        value = value.strip()
        if not value:
            raise serializers.ValidationError(_("This field may not be blank."))
        clash = Animal.objects.filter(farm=self.context["farm"], tag__iexact=value)
        if self.instance is not None:
            clash = clash.exclude(pk=self.instance.pk)
        if clash.exists():
            raise serializers.ValidationError(_("Another animal on this farm has this tag."))
        return value

    def validate_birth_date(self, value):
        if value and value > timezone.localdate():
            raise serializers.ValidationError(_("The birth date cannot be in the future."))
        return value

    def validate(self, attrs):
        mother = attrs.get("mother")
        if mother is not None:
            if self.instance is not None and mother.pk == self.instance.pk:
                raise serializers.ValidationError(
                    {"mother": [_("An animal cannot be its own mother.")]}
                )
            species = attrs.get("species") or (self.instance.species if self.instance else None)
            if species is not None and mother.species_id != species.pk:
                raise serializers.ValidationError(
                    {"mother": [_("The mother must be of the same species.")]}
                )
            if mother.sex == "male":
                raise serializers.ValidationError({"mother": [_("The mother must be female.")]})
        if self.instance is None:
            birth = attrs.get("birth_date")
            if birth and attrs["arrived_on"] < birth:
                raise serializers.ValidationError(
                    {"arrived_on": [_("The arrival date cannot be before the birth date.")]}
                )
            if attrs.get("price_rwf") is not None and attrs["origin"] != MovementType.PURCHASE:
                raise serializers.ValidationError(
                    {"price_rwf": [_("Only bought animals have a purchase price.")]}
                )
        for field in ("name", "breed"):
            if field in attrs:
                attrs[field] = attrs[field].strip()
        return attrs


class BatchSerializer(serializers.ModelSerializer):
    species = FarmSpeciesField()
    origin = serializers.ChoiceField(
        choices=[(t.value, t.label) for t in MovementType if t in IN_TYPES], write_only=True
    )
    initial_count = serializers.IntegerField(min_value=1, max_value=1_000_000, write_only=True)
    price_rwf = serializers.DecimalField(write_only=True, **PRICE)
    current_count = serializers.SerializerMethodField()
    movement_count = serializers.SerializerMethodField()

    class Meta:
        model = AnimalBatch
        fields = [
            "id",
            "species",
            "name",
            "purpose",
            "started_on",
            "notes",
            "origin",
            "initial_count",
            "price_rwf",
            "current_count",
            "movement_count",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "created_at", "updated_at"]
        extra_kwargs = {"notes": {"max_length": 2000}}

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        if self.instance is not None and not isinstance(self.instance, list | tuple):
            # The first movement sets these; afterwards counts change through movements only.
            for field in ("origin", "initial_count", "price_rwf"):
                self.fields.pop(field)
            for field in ("started_on", "species"):
                self.fields[field].read_only = True

    def get_current_count(self, batch) -> int:
        return getattr(batch, "current_count", 0) or 0

    def get_movement_count(self, batch) -> int:
        return getattr(batch, "movement_count", 0) or 0

    def validate_name(self, value: str) -> str:
        value = value.strip()
        if not value:
            raise serializers.ValidationError(_("This field may not be blank."))
        clash = AnimalBatch.objects.filter(farm=self.context["farm"], name__iexact=value)
        if self.instance is not None:
            clash = clash.exclude(pk=self.instance.pk)
        if clash.exists():
            raise serializers.ValidationError(_("Another batch on this farm has this name."))
        return value

    def validate(self, attrs):
        if self.instance is None:
            if attrs.get("price_rwf") is not None and attrs["origin"] != MovementType.PURCHASE:
                raise serializers.ValidationError(
                    {"price_rwf": [_("Only bought animals have a purchase price.")]}
                )
            if attrs["started_on"] > timezone.localdate():
                raise serializers.ValidationError(
                    {"started_on": [_("The start date cannot be in the future.")]}
                )
        return attrs


class MovementInputSerializer(serializers.Serializer):
    """New movement. For a ``correction``, ``direction`` says whether animals are added/removed."""

    movement_type = serializers.ChoiceField(choices=MovementType.choices)
    date = serializers.DateField()
    count = serializers.IntegerField(min_value=1, max_value=1_000_000, required=False, default=1)
    direction = serializers.ChoiceField(choices=["increase", "decrease"], required=False)
    price_rwf = serializers.DecimalField(**PRICE)
    notes = serializers.CharField(max_length=500, required=False, allow_blank=True, default="")

    def validate_date(self, value):
        if value > timezone.localdate():
            raise serializers.ValidationError(_("Movements cannot be recorded in the future."))
        return value

    def validate(self, attrs):
        kind = attrs["movement_type"]
        if kind == MovementType.CORRECTION:
            if "direction" not in attrs:
                raise serializers.ValidationError(
                    {"direction": [_("Say whether the correction adds or removes animals.")]}
                )
            sign = 1 if attrs["direction"] == "increase" else -1
        else:
            sign = 1 if kind in IN_TYPES else -1
        attrs["count_change"] = sign * attrs["count"]
        if attrs.get("price_rwf") is not None and kind not in PRICED_TYPES:
            raise serializers.ValidationError(
                {"price_rwf": [_("Only purchases and sales have a price.")]}
            )
        return attrs


class MovementUpdateSerializer(serializers.Serializer):
    date = serializers.DateField(required=False)
    count = serializers.IntegerField(min_value=1, max_value=1_000_000, required=False)
    price_rwf = serializers.DecimalField(**PRICE)
    notes = serializers.CharField(max_length=500, required=False, allow_blank=True)

    def validate_date(self, value):
        if value > timezone.localdate():
            raise serializers.ValidationError(_("Movements cannot be recorded in the future."))
        return value


DEPARTURE_TYPES = sorted(OUT_TYPES)

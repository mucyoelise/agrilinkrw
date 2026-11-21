"""Planting-cycle references shared with Finance (kept free of farms imports to avoid cycles)."""

from rest_framework import serializers

from apps.crops.models import PlantingCycle


class CycleRefSerializer(serializers.ModelSerializer):
    """Short reference to a planting cycle, e.g. in Finance entries."""

    label = serializers.SerializerMethodField()

    class Meta:
        model = PlantingCycle
        fields = ["id", "label"]

    def get_label(self, cycle: PlantingCycle) -> str:
        parts = [cycle.crop_type.name]
        if cycle.variety:
            parts[0] += f" ({cycle.variety})"
        parts.append(cycle.plot.name)
        if cycle.season_label:
            parts.append(cycle.season_label)
        return " · ".join(parts)


class FarmCycleField(serializers.PrimaryKeyRelatedField):
    """A planting cycle of the current farm."""

    def get_queryset(self):
        farm = self.context.get("farm")
        if farm is None:
            return PlantingCycle.objects.none()
        return PlantingCycle.objects.filter(farm=farm).select_related("crop_type", "plot")

    def use_pk_only_optimization(self) -> bool:
        return False

    def to_representation(self, value: PlantingCycle):
        return CycleRefSerializer(value).data

from decimal import Decimal

from django.utils.translation import gettext_lazy as _
from rest_framework import serializers

from apps.accounts.models import User
from apps.farms.models import Farm, FarmMembership, FarmRole
from apps.locations.models import AdministrativeArea, AreaLevel
from apps.locations.serializers import AreaRefSerializer


def _area_field(level: str, required: bool) -> serializers.PrimaryKeyRelatedField:
    return serializers.PrimaryKeyRelatedField(
        queryset=AdministrativeArea.objects.filter(level=level),
        required=required,
        allow_null=not required,
    )


class FarmSerializer(serializers.ModelSerializer):
    district = _area_field(AreaLevel.DISTRICT, required=True)
    sector = _area_field(AreaLevel.SECTOR, required=False)
    cell = _area_field(AreaLevel.CELL, required=False)
    village = _area_field(AreaLevel.VILLAGE, required=False)
    my_role = serializers.CharField(read_only=True)
    member_count = serializers.IntegerField(read_only=True)
    area_hectares = serializers.DecimalField(
        max_digits=10,
        decimal_places=4,
        min_value=Decimal("0.0001"),
        required=False,
        allow_null=True,
    )

    class Meta:
        model = Farm
        fields = [
            "id",
            "name",
            "farm_type",
            "description",
            "area_hectares",
            "district",
            "sector",
            "cell",
            "village",
            "location_details",
            "my_role",
            "member_count",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "created_at", "updated_at"]
        extra_kwargs = {"description": {"max_length": 2000}}

    def validate_name(self, value: str) -> str:
        value = value.strip()
        if not value:
            raise serializers.ValidationError(_("This field may not be blank."))
        return value

    def validate(self, attrs):
        def final(field):
            if field in attrs:
                return attrs[field]
            return getattr(self.instance, field) if self.instance else None

        chain = [
            ("district", final("district")),
            ("sector", final("sector")),
            ("cell", final("cell")),
            ("village", final("village")),
        ]
        errors = {}
        for (parent_name, parent), (child_name, child) in zip(chain, chain[1:], strict=False):
            if child is None:
                continue
            if parent is None:
                errors[child_name] = [_("Select a {parent} first.").format(parent=parent_name)]
            elif child.parent_id != parent.pk:
                errors[child_name] = [
                    _("This {child} is not in the selected {parent}.").format(
                        child=child_name, parent=parent_name
                    )
                ]
        if errors:
            raise serializers.ValidationError(errors)
        return attrs

    def to_representation(self, instance: Farm):
        data = super().to_representation(instance)
        for field in ("district", "sector", "cell", "village"):
            area = getattr(instance, field)
            data[field] = AreaRefSerializer(area).data if area else None
        data["province"] = AreaRefSerializer(instance.district.parent).data
        return data


class MemberUserSerializer(serializers.ModelSerializer):
    full_name = serializers.CharField(read_only=True)

    class Meta:
        model = User
        fields = ["id", "email", "full_name"]


class FarmMembershipSerializer(serializers.ModelSerializer):
    user = MemberUserSerializer(read_only=True)

    class Meta:
        model = FarmMembership
        fields = ["id", "user", "role", "created_at"]
        read_only_fields = ["id", "user", "created_at"]


class AddMemberSerializer(serializers.Serializer):
    email = serializers.EmailField()
    role = serializers.ChoiceField(choices=FarmRole.choices)


class ChangeRoleSerializer(serializers.Serializer):
    role = serializers.ChoiceField(choices=FarmRole.choices)

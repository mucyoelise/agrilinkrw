"""Explicit projections (DEC-65). ``MemberSerializer`` is everything a manager may see of a person:
name, phone and district. Never add email, farms or finance to it."""

from django.db.models.functions import Lower
from django.utils.translation import gettext_lazy as _
from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from apps.cooperatives.models import (
    OPEN_MEMBERSHIPS,
    Announcement,
    CollectionCentre,
    Cooperative,
    CooperativeMembership,
    CooperativeStatus,
    MemberRole,
)
from apps.locations.models import AdministrativeArea, AreaLevel

DISTRICTS = AdministrativeArea.objects.filter(level=AreaLevel.DISTRICT)


class DistrictSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    name = serializers.CharField()
    province = serializers.CharField(source="parent.name")
    province_id = serializers.IntegerField(source="parent_id")


class DistrictInput(serializers.PrimaryKeyRelatedField):
    """Takes a district id, answers with the district."""

    def __init__(self, **kwargs):
        if not kwargs.get("read_only"):
            kwargs.setdefault("queryset", DISTRICTS)
        super().__init__(**kwargs)


class _DistrictOut(serializers.ModelSerializer):
    district_detail = DistrictSerializer(source="district", read_only=True)


class CooperativeSerializer(serializers.ModelSerializer):
    """What any signed-in person sees when searching."""

    district = DistrictSerializer()
    my_status = serializers.SerializerMethodField()

    class Meta:
        model = Cooperative
        fields = ["id", "name", "description", "district", "my_status"]
        read_only_fields = fields

    @extend_schema_field(serializers.ChoiceField(choices=OPEN_MEMBERSHIPS, allow_null=True))
    def get_my_status(self, cooperative: Cooperative) -> str | None:
        return self.context["my_statuses"].get(cooperative.pk)


class ApplicationInputSerializer(_DistrictOut):
    district = DistrictInput()

    class Meta:
        model = Cooperative
        fields = [
            "id",
            "name",
            "description",
            "district",
            "district_detail",
            "address",
            "registration_number",
            "status",
        ]
        read_only_fields = ["id", "status"]

    def validate_name(self, value: str) -> str:
        taken = (
            Cooperative.objects.exclude(status=CooperativeStatus.REJECTED)
            .annotate(lower=Lower("name"))
            .filter(lower=value.lower())
        )
        if taken.exists():
            raise serializers.ValidationError(_("A cooperative with this name already exists."))
        return value


class CooperativeProfileSerializer(_DistrictOut):
    """Managers may change these. The approved name and registration number stay as approved."""

    district = DistrictInput()

    class Meta:
        model = Cooperative
        fields = [
            "id",
            "name",
            "description",
            "district",
            "district_detail",
            "address",
            "registration_number",
        ]
        read_only_fields = ["id", "name", "registration_number"]


class CentreSerializer(_DistrictOut):
    district = DistrictInput()

    class Meta:
        model = CollectionCentre
        fields = ["id", "name", "district", "district_detail", "address"]

    def validate_name(self, value: str) -> str:
        same = CollectionCentre.objects.filter(
            cooperative=self.context["cooperative"], archived_at__isnull=True, name__iexact=value
        )
        if self.instance:
            same = same.exclude(pk=self.instance.pk)
        if same.exists():
            raise serializers.ValidationError(
                _("This cooperative already has a centre by this name.")
            )
        return value


class AnnouncementSerializer(serializers.ModelSerializer):
    class Meta:
        model = Announcement
        fields = ["id", "title", "body", "created_at", "updated_at"]
        read_only_fields = ["id", "created_at", "updated_at"]


class CooperativeDetailSerializer(serializers.ModelSerializer):
    """What members see."""

    district = DistrictSerializer()
    centres = serializers.SerializerMethodField()
    my_role = serializers.SerializerMethodField()

    class Meta:
        model = Cooperative
        fields = ["id", "name", "description", "district", "address", "centres", "my_role"]
        read_only_fields = fields

    @extend_schema_field(CentreSerializer(many=True))
    def get_centres(self, cooperative: Cooperative):
        centres = cooperative.centres.filter(archived_at__isnull=True)
        return CentreSerializer(centres.select_related("district__parent"), many=True).data

    @extend_schema_field(serializers.ChoiceField(choices=MemberRole.choices))
    def get_my_role(self, cooperative: Cooperative) -> str:
        return self.context["membership"].role


class MemberSerializer(serializers.ModelSerializer):
    """The only personal data a manager sees: name, phone and district."""

    name = serializers.CharField(source="user.full_name")
    phone_number = serializers.CharField(source="user.phone_number")
    district = serializers.CharField(source="district.name")
    is_me = serializers.SerializerMethodField()

    class Meta:
        model = CooperativeMembership
        fields = [
            "id",
            "name",
            "phone_number",
            "district",
            "role",
            "status",
            "requested_at",
            "is_me",
        ]
        read_only_fields = fields

    def get_is_me(self, membership: CooperativeMembership) -> bool:
        return membership.user_id == self.context["request"].user.pk


class JoinSerializer(serializers.Serializer):
    district = DistrictInput()


class RoleSerializer(serializers.Serializer):
    role = serializers.ChoiceField(choices=MemberRole.choices)


class RequestDecisionSerializer(serializers.Serializer):
    decision = serializers.ChoiceField(choices=["approve", "reject"])


class MyMembershipSerializer(serializers.ModelSerializer):
    cooperative_id = serializers.IntegerField()
    name = serializers.CharField(source="cooperative.name")
    district = serializers.CharField(source="cooperative.district.name")
    suspended = serializers.SerializerMethodField()
    pending_requests = serializers.SerializerMethodField(
        help_text="Join requests waiting; null unless I manage this cooperative."
    )

    class Meta:
        model = CooperativeMembership
        fields = [
            "cooperative_id",
            "name",
            "district",
            "role",
            "status",
            "suspended",
            "pending_requests",
        ]
        read_only_fields = fields

    def get_suspended(self, membership: CooperativeMembership) -> bool:
        return membership.cooperative.suspended_at is not None

    def get_pending_requests(self, membership: CooperativeMembership) -> int | None:
        if membership.role != MemberRole.MANAGER:
            return None
        return self.context["pending"].get(membership.cooperative_id, 0)


class MyApplicationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Cooperative
        fields = ["id", "name", "status", "decision_note", "created_at"]
        read_only_fields = fields


class MyCooperativesSerializer(serializers.Serializer):
    memberships = MyMembershipSerializer(many=True)
    applications = MyApplicationSerializer(many=True)

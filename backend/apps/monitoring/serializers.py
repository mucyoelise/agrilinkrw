from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from apps.accounts.models import ApprovalStatus, PlatformRole, RoleRequest, User
from apps.cooperatives.models import Cooperative, CooperativeStatus
from apps.farms.models import Farm, FarmType
from apps.marketplace.models import ReviewStatus
from apps.monitoring.models import ReviewDecision


def _counts(name: str, *fields: str):
    """A serializer class made only of integer totals."""
    return type(name, (serializers.Serializer,), {f: serializers.IntegerField() for f in fields})


FarmTypeCounts = _counts("MonitoringFarmTypeCounts", "crop", "livestock", "mixed")
RoleCounts = _counts("MonitoringRoleCounts", "farmer", "buyer", "supplier", "transporter")
OrderCounts = _counts("MonitoringOrderCounts", "confirmed", "fulfilled", "completed", "cancelled")
ProfileCounts = _counts("MonitoringProfileCounts", "total", "not_reviewed", "suspended")
CommunityCounts = _counts(
    "MonitoringCommunityCounts", "published_articles", "questions", "open_reports"
)


CooperativeCounts = _counts(
    "MonitoringCooperativeCounts",
    "approved",
    "new_last_7_days",
    "pending",
    "suspended",
    "members",
    "centres",
    "districts",
)


class MonitoringSystemSerializer(serializers.Serializer):
    version = serializers.CharField()
    database_latency_ms = serializers.FloatField()
    database_size_bytes = serializers.IntegerField()
    debug = serializers.BooleanField()
    email_provider = serializers.CharField()
    media_storage = serializers.CharField()
    registration_restricted = serializers.BooleanField()


class MonitoringUsersSerializer(serializers.Serializer):
    total = serializers.IntegerField()
    new_last_7_days = serializers.IntegerField()
    signed_in_last_30_days = serializers.IntegerField()
    pending = serializers.IntegerField()
    role_requests = serializers.IntegerField()
    unconfirmed_email = serializers.IntegerField()
    deactivated = serializers.IntegerField()
    administrators = serializers.IntegerField()
    by_role = RoleCounts()


class MonitoringSignupsSerializer(serializers.Serializer):
    date = serializers.DateField()
    count = serializers.IntegerField()


class MonitoringFarmsSerializer(serializers.Serializer):
    total = serializers.IntegerField()
    new_last_7_days = serializers.IntegerField()
    by_type = FarmTypeCounts()
    growing_cycles = serializers.IntegerField()
    tracked_animals = serializers.IntegerField()
    animal_batches = serializers.IntegerField()


class MonitoringMarketplaceSerializer(serializers.Serializer):
    shops = ProfileCounts()
    published_listings = serializers.IntegerField()
    inquiries_waiting = serializers.IntegerField()
    orders = OrderCounts()


class MonitoringTransportSerializer(serializers.Serializer):
    providers = ProfileCounts()
    open_requests = serializers.IntegerField()
    total_requests = serializers.IntegerField()


class MonitoringOverviewSerializer(serializers.Serializer):
    generated_at = serializers.DateTimeField()
    system = MonitoringSystemSerializer()
    users = MonitoringUsersSerializer()
    signups = MonitoringSignupsSerializer(many=True)
    farms = MonitoringFarmsSerializer()
    marketplace = MonitoringMarketplaceSerializer()
    transport = MonitoringTransportSerializer()
    community = CommunityCounts()
    cooperatives = CooperativeCounts()


class AdminAccountFarmSerializer(serializers.Serializer):
    id = serializers.IntegerField(source="farm.pk")
    name = serializers.CharField(source="farm.name")
    role = serializers.CharField()


class AdminAccountSerializer(serializers.ModelSerializer):
    full_name = serializers.CharField()
    email_verified = serializers.BooleanField(source="is_email_verified")
    is_system_admin = serializers.BooleanField(source="is_superuser")
    roles = serializers.SerializerMethodField()
    farms = AdminAccountFarmSerializer(source="active_farms", many=True)

    class Meta:
        model = User
        fields = [
            "id",
            "full_name",
            "email",
            "email_verified",
            "phone_number",
            "roles",
            "farms",
            "approval_status",
            "is_active",
            "is_system_admin",
            "date_joined",
            "last_login",
        ]
        read_only_fields = fields

    @extend_schema_field(serializers.ListField(child=serializers.CharField()))
    def get_roles(self, user: User) -> list[str]:
        return sorted(r.role for r in user.platform_roles.all())


class AccountFilterSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=ApprovalStatus.choices, required=False)
    role = serializers.ChoiceField(choices=PlatformRole.choices, required=False)
    email_verified = serializers.BooleanField(required=False, allow_null=True, default=None)
    q = serializers.CharField(max_length=100, required=False, allow_blank=True)


class RegistrationDecisionSerializer(serializers.Serializer):
    decision = serializers.ChoiceField(choices=["approve", "reject"])


class AdminFarmSerializer(serializers.ModelSerializer):
    district = serializers.CharField(source="district.name")
    province = serializers.CharField(source="province.name")
    owners = serializers.SerializerMethodField()
    members = serializers.IntegerField(source="member_total")
    plots = serializers.IntegerField(source="plot_total")
    growing_cycles = serializers.IntegerField(source="growing_total")
    animals = serializers.IntegerField(source="animal_total")

    class Meta:
        model = Farm
        fields = [
            "id",
            "name",
            "farm_type",
            "district",
            "province",
            "area_hectares",
            "owners",
            "members",
            "plots",
            "growing_cycles",
            "animals",
            "created_at",
        ]
        read_only_fields = fields

    @extend_schema_field(serializers.ListField(child=serializers.CharField()))
    def get_owners(self, farm: Farm) -> list[str]:
        return [m.user.full_name or m.user.email for m in farm.owner_memberships]


class FarmFilterSerializer(serializers.Serializer):
    farm_type = serializers.ChoiceField(choices=FarmType.choices, required=False)
    q = serializers.CharField(max_length=100, required=False, allow_blank=True)


class ReportLivestockSerializer(serializers.Serializer):
    species = serializers.CharField()
    animals = serializers.IntegerField()
    in_batches = serializers.IntegerField()
    total = serializers.IntegerField()


class ReportCropSerializer(serializers.Serializer):
    crop = serializers.CharField()
    cycles = serializers.IntegerField()
    farms = serializers.IntegerField()


class ReportDistrictSerializer(serializers.Serializer):
    district = serializers.CharField()
    province = serializers.CharField()
    farms = serializers.IntegerField()
    crop = serializers.IntegerField()
    livestock = serializers.IntegerField()
    mixed = serializers.IntegerField()


class MonitoringReportSerializer(serializers.Serializer):
    generated_at = serializers.DateTimeField()
    farm_count = serializers.IntegerField()
    livestock = ReportLivestockSerializer(many=True)
    crops = ReportCropSerializer(many=True)
    districts = ReportDistrictSerializer(many=True)


# --- Reviews of shops and transport companies (DEC-64) ------------------------------------------
REVIEW_KINDS = ["shop", "transport"]


class ReviewDecisionSerializer(serializers.ModelSerializer):
    decided_by = serializers.SerializerMethodField()

    class Meta:
        model = ReviewDecision
        fields = ["approved", "note", "decided_by", "decided_at"]
        read_only_fields = fields

    def get_decided_by(self, decision: ReviewDecision) -> str | None:
        return _person(decision.decided_by)


def _person(user: User | None) -> str | None:
    return (user.full_name or user.email) if user else None


class ReviewOwnerSerializer(serializers.Serializer):
    full_name = serializers.CharField()
    email = serializers.CharField()
    email_verified = serializers.BooleanField(source="is_email_verified")
    phone_number = serializers.CharField()


class ReviewItemSerializer(serializers.Serializer):
    kind = serializers.ChoiceField(choices=REVIEW_KINDS)
    id = serializers.IntegerField(source="profile.pk")
    name = serializers.CharField()
    description = serializers.CharField(source="profile.description")
    seller_type = serializers.SerializerMethodField()
    vehicle_types = serializers.SerializerMethodField()
    district = serializers.CharField(source="district.name")
    province = serializers.CharField(source="district.parent.name")
    owner = ReviewOwnerSerializer(source="profile.user")
    reviewed = serializers.SerializerMethodField()
    reviewed_at = serializers.DateTimeField(source="profile.reviewed_at", allow_null=True)
    reviewed_by = serializers.SerializerMethodField()
    suspended = serializers.SerializerMethodField()
    created_at = serializers.DateTimeField(source="profile.created_at")
    history = ReviewDecisionSerializer(source="profile.decisions", many=True)

    def get_seller_type(self, item: dict) -> str | None:
        return getattr(item["profile"], "seller_type", None)

    def get_vehicle_types(self, item: dict) -> list[str]:
        return getattr(item["profile"], "vehicle_types", [])

    def get_reviewed(self, item: dict) -> bool:
        return item["profile"].review_status == ReviewStatus.REVIEWED

    def get_reviewed_by(self, item: dict) -> str | None:
        return _person(item["profile"].reviewed_by)

    def get_suspended(self, item: dict) -> bool:
        return item["profile"].suspended_at is not None


class ReviewFilterSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=["waiting", "reviewed"], default="waiting")
    kind = serializers.ChoiceField(choices=REVIEW_KINDS, required=False)
    q = serializers.CharField(max_length=100, required=False, allow_blank=True)


class ReviewActionSerializer(serializers.Serializer):
    decision = serializers.ChoiceField(choices=["approve", "remove"])
    note = serializers.CharField(max_length=500, required=False, allow_blank=True, default="")


# --- Cooperatives (DEC-65) ----------------------------------------------------------------------
class AdminCooperativeSerializer(serializers.ModelSerializer):
    """The application, its applicant and totals. Administrators never see who the members are."""

    district = serializers.CharField(source="district.name")
    province = serializers.CharField(source="district.parent.name")
    applicant = ReviewOwnerSerializer(allow_null=True)
    decided_by = serializers.SerializerMethodField()
    suspended = serializers.SerializerMethodField()
    members = serializers.IntegerField()
    managers = serializers.IntegerField()
    join_requests = serializers.IntegerField()
    centres = serializers.IntegerField(source="centre_count")
    announcements = serializers.IntegerField(source="announcement_count")

    class Meta:
        model = Cooperative
        fields = [
            "id",
            "name",
            "description",
            "district",
            "province",
            "address",
            "registration_number",
            "status",
            "applicant",
            "decided_by",
            "decided_at",
            "decision_note",
            "suspended",
            "members",
            "managers",
            "join_requests",
            "centres",
            "announcements",
            "created_at",
        ]
        read_only_fields = fields

    def get_decided_by(self, cooperative: Cooperative) -> str | None:
        return _person(cooperative.decided_by)

    def get_suspended(self, cooperative: Cooperative) -> bool:
        return cooperative.suspended_at is not None


class CooperativeFilterSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=CooperativeStatus.choices, required=False)
    suspended = serializers.BooleanField(required=False, allow_null=True, default=None)
    q = serializers.CharField(max_length=100, required=False, allow_blank=True)


class DecisionWithNoteSerializer(serializers.Serializer):
    decision = serializers.ChoiceField(choices=["approve", "reject"])
    note = serializers.CharField(
        max_length=500, required=False, allow_blank=True, default="", help_text="Sent by email."
    )


class CooperativeSuspensionSerializer(serializers.Serializer):
    suspended = serializers.BooleanField()


# --- Role requests (DEC-66) ---------------------------------------------------------------------
class AdminRoleRequestSerializer(serializers.ModelSerializer):
    person = ReviewOwnerSerializer(source="user")
    current_roles = serializers.SerializerMethodField()
    decided_by = serializers.SerializerMethodField()

    class Meta:
        model = RoleRequest
        fields = [
            "id",
            "person",
            "current_roles",
            "role",
            "reason",
            "status",
            "created_at",
            "decided_at",
            "decided_by",
            "decision_note",
        ]
        read_only_fields = fields

    @extend_schema_field(serializers.ListField(child=serializers.ChoiceField(PlatformRole.choices)))
    def get_current_roles(self, request: RoleRequest) -> list[str]:
        return sorted(row.role for row in request.user.platform_roles.all())

    def get_decided_by(self, request: RoleRequest) -> str | None:
        return _person(request.decided_by)


class RoleRequestFilterSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=ApprovalStatus.choices, required=False)

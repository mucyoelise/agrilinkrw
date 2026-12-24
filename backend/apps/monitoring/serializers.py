from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from apps.accounts.models import ApprovalStatus, PlatformRole, User
from apps.farms.models import Farm, FarmType


def _counts(name: str, *fields: str):
    """A serializer class made only of integer totals."""
    return type(name, (serializers.Serializer,), {f: serializers.IntegerField() for f in fields})


FarmTypeCounts = _counts("MonitoringFarmTypeCounts", "crop", "livestock", "mixed")
RoleCounts = _counts("MonitoringRoleCounts", "farmer", "buyer", "supplier")
OrderCounts = _counts("MonitoringOrderCounts", "confirmed", "fulfilled", "completed", "cancelled")
ProfileCounts = _counts("MonitoringProfileCounts", "total", "not_reviewed", "suspended")
CommunityCounts = _counts(
    "MonitoringCommunityCounts", "published_articles", "questions", "open_reports"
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

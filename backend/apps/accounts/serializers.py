from django.conf import settings
from django.contrib.auth import password_validation
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from django.utils.translation import gettext_lazy as _
from rest_framework import serializers

from apps.accounts.models import (
    ApprovalStatus,
    Language,
    PlatformRole,
    RoleRequest,
    User,
    UserRole,
)
from apps.accounts.phone import normalize_rwanda_phone
from apps.cooperatives.services import manages_any


def _validate_phone(value: str) -> str:
    if not value:
        return ""
    try:
        return normalize_rwanda_phone(value)
    except DjangoValidationError as exc:
        raise serializers.ValidationError(exc.messages) from exc


class RolesField(serializers.ListField):
    child = serializers.ChoiceField(choices=PlatformRole.choices)

    def to_internal_value(self, data):
        return sorted(set(super().to_internal_value(data)))


class CurrentUserSerializer(serializers.ModelSerializer):
    """The signed-in user's own profile. Never used to expose other users."""

    email_verified = serializers.BooleanField(source="is_email_verified", read_only=True)
    phone_verified = serializers.SerializerMethodField()
    # Read-only: a new role has to be requested and approved (DEC-66).
    roles = RolesField(read_only=True)
    is_system_admin = serializers.BooleanField(source="is_superuser", read_only=True)
    portals = serializers.SerializerMethodField()
    idle_timeout_seconds = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            "id",
            "email",
            "email_verified",
            "first_name",
            "last_name",
            "phone_number",
            "phone_verified",
            "preferred_language",
            "roles",
            "date_joined",
            "is_system_admin",
            "portals",
            "idle_timeout_seconds",
        ]
        read_only_fields = ["id", "email", "date_joined"]
        extra_kwargs = {
            "first_name": {"max_length": 150},
            "last_name": {"max_length": 150},
            "phone_number": {"required": False, "allow_blank": True},
        }

    def get_portals(self, user: User) -> list[str]:
        """Which portals the app offers (DEC-63). Navigation only: every endpoint checks access.

        Approved roles open portals, and so do real links: being on a farm's team, or having
        a transport profile from before the transport role existed.
        """
        if user.is_superuser:
            return ["system"]
        roles = set(user.platform_roles.values_list("role", flat=True))
        transports = PlatformRole.TRANSPORTER in roles or hasattr(user, "transport_provider")
        portals = []
        if (
            roles - {PlatformRole.TRANSPORTER}
            or not transports
            or user.farm_memberships.filter(farm__archived_at__isnull=True).exists()
        ):
            portals.append("user")
        if transports:
            portals.append("transport")
        # Only real managers get this portal; there is no platform role for it (DEC-65).
        if manages_any(user):
            portals.append("coop")
        return portals

    def get_idle_timeout_seconds(self, user: User) -> int:
        """When the app signs an inactive user out; the server enforces the same limit (DEC-69)."""
        return settings.SESSION_IDLE_TIMEOUT

    def get_phone_verified(self, user: User) -> bool:
        return user.phone_verified_at is not None and bool(user.phone_number)

    def to_representation(self, instance):
        data = super().to_representation(instance)
        data["roles"] = sorted(instance.platform_roles.values_list("role", flat=True))
        return data

    def validate_phone_number(self, value: str) -> str:
        return _validate_phone(value)

    def validate_first_name(self, value: str) -> str:
        return value.strip()

    def validate_last_name(self, value: str) -> str:
        return value.strip()

    @transaction.atomic
    def update(self, instance: User, validated_data):
        new_phone = validated_data.get("phone_number")
        if new_phone is not None and new_phone != instance.phone_number:
            # A changed number must be re-verified once SMS OTP exists.
            instance.phone_verified_at = None
        return super().update(instance, validated_data)


class RegisterSerializer(serializers.Serializer):
    email = serializers.EmailField(max_length=254)
    password = serializers.CharField(write_only=True, trim_whitespace=False, max_length=128)
    first_name = serializers.CharField(max_length=150)
    last_name = serializers.CharField(max_length=150, required=False, allow_blank=True)
    phone_number = serializers.CharField(max_length=32, required=False, allow_blank=True)
    preferred_language = serializers.ChoiceField(
        choices=Language.choices, required=False, default=Language.ENGLISH
    )
    roles = RolesField(required=False, default=list)

    def validate_email(self, value: str) -> str:
        email = value.strip().lower()
        if User.objects.filter(email__iexact=email).exists():
            raise serializers.ValidationError(_("An account with this email already exists."))
        return email

    def validate_first_name(self, value: str) -> str:
        value = value.strip()
        if not value:
            raise serializers.ValidationError(_("This field may not be blank."))
        return value

    def validate_phone_number(self, value: str) -> str:
        return _validate_phone(value)

    def validate(self, attrs):
        candidate = User(
            email=attrs["email"],
            first_name=attrs.get("first_name", ""),
            last_name=attrs.get("last_name", ""),
        )
        try:
            password_validation.validate_password(attrs["password"], user=candidate)
        except DjangoValidationError as exc:
            raise serializers.ValidationError({"password": exc.messages}) from exc
        return attrs

    @transaction.atomic
    def create(self, validated_data) -> User:
        roles = validated_data.pop("roles", [])
        password = validated_data.pop("password")
        user = User.objects.create_user(
            password=password,
            is_active=False,
            approval_status=ApprovalStatus.PENDING,
            **validated_data,
        )
        UserRole.objects.bulk_create([UserRole(user=user, role=role) for role in roles])
        return user


class RoleRequestSerializer(serializers.ModelSerializer):
    """The person's own request."""

    class Meta:
        model = RoleRequest
        fields = ["id", "role", "reason", "status", "decision_note", "created_at", "decided_at"]
        read_only_fields = ["id", "status", "decision_note", "created_at", "decided_at"]


class LoginSerializer(serializers.Serializer):
    email = serializers.EmailField()
    password = serializers.CharField(trim_whitespace=False, max_length=128)


class PasswordChangeSerializer(serializers.Serializer):
    current_password = serializers.CharField(trim_whitespace=False, max_length=128)
    new_password = serializers.CharField(trim_whitespace=False, max_length=128)

    def validate_current_password(self, value: str) -> str:
        if not self.context["request"].user.check_password(value):
            raise serializers.ValidationError(_("Your current password is incorrect."))
        return value

    def validate_new_password(self, value: str) -> str:
        try:
            password_validation.validate_password(value, user=self.context["request"].user)
        except DjangoValidationError as exc:
            raise serializers.ValidationError(exc.messages) from exc
        return value


class PasswordResetRequestSerializer(serializers.Serializer):
    email = serializers.EmailField()


class PasswordResetConfirmSerializer(serializers.Serializer):
    uid = serializers.CharField(max_length=64)
    token = serializers.CharField(max_length=128)
    new_password = serializers.CharField(trim_whitespace=False, max_length=128)


class EmailVerifySerializer(serializers.Serializer):
    token = serializers.CharField(max_length=512)


class DetailSerializer(serializers.Serializer):
    detail = serializers.CharField()

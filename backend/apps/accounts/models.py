from django.contrib.auth.models import AbstractUser, BaseUserManager
from django.db import models
from django.db.models import Q
from django.db.models.functions import Lower
from django.utils.translation import gettext_lazy as _


class UserManager(BaseUserManager["User"]):
    """Manager for email-based accounts (no username)."""

    use_in_migrations = True

    def _create_user(self, email: str, password: str | None, **extra_fields):
        if not email:
            raise ValueError("An email address is required.")
        email = self.normalize_email(email).lower()
        user = self.model(email=email, **extra_fields)
        user.set_password(password)
        user.save(using=self._db)
        return user

    def create_user(self, email: str, password: str | None = None, **extra_fields):
        extra_fields.setdefault("is_staff", False)
        extra_fields.setdefault("is_superuser", False)
        return self._create_user(email, password, **extra_fields)

    def create_superuser(self, email: str, password: str | None = None, **extra_fields):
        extra_fields.setdefault("is_staff", True)
        extra_fields.setdefault("is_superuser", True)
        if extra_fields.get("is_staff") is not True or extra_fields.get("is_superuser") is not True:
            raise ValueError("Superuser must have is_staff=True and is_superuser=True.")
        return self._create_user(email, password, **extra_fields)

    def get_by_natural_key(self, username: str):
        # Case-insensitive login by email.
        return self.get(email__iexact=username)


class Language(models.TextChoices):
    ENGLISH = "en", "English"
    KINYARWANDA = "rw", "Kinyarwanda"


class ApprovalStatus(models.TextChoices):
    PENDING = "pending", "Waiting for approval"
    APPROVED = "approved", "Approved"
    REJECTED = "rejected", "Rejected"


class User(AbstractUser):
    """Platform account. Signs in with email (DEC-12).

    Profile fields live on the user (one-to-one, minimal personal data). ``phone_number`` is
    optional and **unverified** until SMS OTP verification exists; ``phone_verified_at`` is never
    set by the application yet. Only verified numbers must be unique, so an unverified claim
    cannot block the real owner of a number.
    """

    username = None
    email = models.EmailField(_("email address"), unique=True)
    email_verified_at = models.DateTimeField(null=True, blank=True)
    phone_number = models.CharField(
        max_length=16,
        blank=True,
        default="",
        help_text="E.164 format, e.g. +250788123456. Unverified unless phone_verified_at is set.",
    )
    phone_verified_at = models.DateTimeField(null=True, blank=True)
    preferred_language = models.CharField(
        max_length=8, choices=Language.choices, default=Language.ENGLISH
    )

    # Registrations wait for a system administrator (DEC-61). Until approval ``is_active`` is
    # False, so Django itself refuses sign-in and existing sessions.
    approval_status = models.CharField(
        max_length=10, choices=ApprovalStatus.choices, default=ApprovalStatus.APPROVED
    )
    approval_decided_at = models.DateTimeField(null=True, blank=True)
    approval_decided_by = models.ForeignKey(
        "self", on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )

    USERNAME_FIELD = "email"
    EMAIL_FIELD = "email"
    REQUIRED_FIELDS: list[str] = []

    objects = UserManager()

    class Meta:
        db_table = "accounts_user"
        verbose_name = "user"
        verbose_name_plural = "users"
        constraints = [
            models.UniqueConstraint(Lower("email"), name="accounts_user_email_ci_unique"),
            models.UniqueConstraint(
                fields=["phone_number"],
                condition=Q(phone_verified_at__isnull=False),
                name="accounts_user_verified_phone_unique",
            ),
            models.CheckConstraint(
                condition=Q(phone_verified_at__isnull=True) | ~Q(phone_number=""),
                name="accounts_user_phone_verified_requires_number",
            ),
            models.CheckConstraint(
                condition=Q(is_active=False) | Q(approval_status="approved"),
                name="accounts_user_active_requires_approval",
                violation_error_message="Only approved accounts can be active.",
            ),
        ]

    def __str__(self) -> str:
        return self.email

    def save(self, *args, **kwargs):
        if self.email:
            self.email = self.email.strip().lower()
        super().save(*args, **kwargs)

    @property
    def is_email_verified(self) -> bool:
        return self.email_verified_at is not None

    @property
    def full_name(self) -> str:
        return f"{self.first_name} {self.last_name}".strip()


class PlatformRole(models.TextChoices):
    """How someone uses the platform: chosen at registration, later added by request (DEC-66).

    They drive navigation and who may start a farm, shop or transport profile, never access to
    private data.
    """

    FARMER = "farmer", _("Farmer")
    BUYER = "buyer", _("Buyer")
    SUPPLIER = "supplier", _("Supplier")
    TRANSPORTER = "transporter", _("Transport company")


class UserRole(models.Model):
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="platform_roles")
    role = models.CharField(max_length=20, choices=PlatformRole.choices)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["user", "role"], name="accounts_userrole_unique"),
        ]
        ordering = ["role"]

    def __str__(self) -> str:
        return f"{self.user} — {self.role}"


class RoleRequest(models.Model):
    """Someone asking for one more role (DEC-66). Decided requests are kept as history."""

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="role_requests")
    role = models.CharField(max_length=20, choices=PlatformRole.choices)
    reason = models.CharField(max_length=500, blank=True, default="")
    status = models.CharField(
        max_length=10, choices=ApprovalStatus.choices, default=ApprovalStatus.PENDING
    )
    created_at = models.DateTimeField(auto_now_add=True)
    decided_at = models.DateTimeField(null=True, blank=True)
    decided_by = models.ForeignKey(
        User, on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    decision_note = models.CharField(
        max_length=500, blank=True, default="", help_text="Shown to the person."
    )

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["user", "role"],
                condition=Q(status="pending"),
                name="accounts_one_pending_role_request",
            ),
            models.CheckConstraint(
                condition=Q(role__in=PlatformRole.values) & Q(status__in=ApprovalStatus.values),
                name="accounts_role_request_valid",
            ),
            models.CheckConstraint(
                condition=Q(status="pending", decided_at__isnull=True)
                | (~Q(status="pending") & Q(decided_at__isnull=False)),
                name="accounts_role_request_decided_has_date",
            ),
        ]
        ordering = ["-created_at", "-id"]

    def __str__(self) -> str:
        return f"{self.user} asks for {self.role} ({self.status})"

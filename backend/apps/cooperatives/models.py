"""Cooperatives (DEC-65): organisations that farmers join and managers run.

Nothing here points at a farm: a cooperative never gives access to a member's farm records.
Rows are never deleted by the app; leaving, removal and deletion change a status or a date.
"""

from django.conf import settings
from django.db import models
from django.db.models import Q
from django.db.models.functions import Lower

from apps.locations.models import AdministrativeArea

USER = settings.AUTH_USER_MODEL


def _district():
    return models.ForeignKey(
        AdministrativeArea,
        on_delete=models.PROTECT,
        related_name="+",
        limit_choices_to={"level": "district"},
    )


def _person():
    return models.ForeignKey(
        USER, on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )


class CooperativeStatus(models.TextChoices):
    PENDING = "pending", "Waiting for approval"
    APPROVED = "approved", "Approved"
    REJECTED = "rejected", "Rejected"


class CooperativeQuerySet(models.QuerySet):
    def open(self):
        """Approved and not suspended: the only cooperatives people can find, join or run."""
        return self.filter(status=CooperativeStatus.APPROVED, suspended_at__isnull=True)


class Cooperative(models.Model):
    name = models.CharField(max_length=120)
    description = models.TextField(blank=True, default="", max_length=1000)
    district = _district()
    address = models.CharField(max_length=255, blank=True, default="")
    registration_number = models.CharField(max_length=60, blank=True, default="")
    status = models.CharField(
        max_length=10, choices=CooperativeStatus.choices, default=CooperativeStatus.PENDING
    )
    applicant = models.ForeignKey(
        USER, on_delete=models.SET_NULL, null=True, related_name="cooperative_applications"
    )
    decided_by = _person()
    decided_at = models.DateTimeField(null=True, blank=True)
    decision_note = models.CharField(
        max_length=500, blank=True, default="", help_text="Shown to the applicant."
    )
    suspended_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    objects = CooperativeQuerySet.as_manager()

    class Meta:
        ordering = ["name", "id"]
        constraints = [
            # A rejected application frees its name, so the applicant can apply again.
            models.UniqueConstraint(
                Lower("name"),
                condition=~Q(status="rejected"),
                name="cooperatives_name_unique",
            ),
            models.UniqueConstraint(
                fields=["applicant"],
                condition=Q(status="pending"),
                name="cooperatives_one_pending_application",
            ),
            models.CheckConstraint(
                condition=Q(status__in=CooperativeStatus.values), name="cooperatives_status_valid"
            ),
            models.CheckConstraint(
                condition=Q(status="pending", decided_at__isnull=True)
                | (~Q(status="pending") & Q(decided_at__isnull=False)),
                name="cooperatives_decided_has_date",
            ),
        ]

    def __str__(self) -> str:
        return self.name


class MemberRole(models.TextChoices):
    MANAGER = "manager", "Manager"
    MEMBER = "member", "Member"


class MembershipStatus(models.TextChoices):
    PENDING = "pending", "Asked to join"
    ACTIVE = "active", "Member"
    REJECTED = "rejected", "Refused"
    LEFT = "left", "Left"
    REMOVED = "removed", "Removed"


OPEN_MEMBERSHIPS = [MembershipStatus.PENDING, MembershipStatus.ACTIVE]


class CooperativeMembership(models.Model):
    cooperative = models.ForeignKey(
        Cooperative, on_delete=models.PROTECT, related_name="memberships"
    )
    user = models.ForeignKey(USER, on_delete=models.CASCADE, related_name="cooperative_memberships")
    # Accounts have no district, so the person gives one when asking to join.
    district = _district()
    role = models.CharField(max_length=10, choices=MemberRole.choices, default=MemberRole.MEMBER)
    status = models.CharField(
        max_length=10, choices=MembershipStatus.choices, default=MembershipStatus.PENDING
    )
    requested_at = models.DateTimeField(auto_now_add=True)
    decided_by = _person()
    decided_at = models.DateTimeField(null=True, blank=True)
    ended_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["cooperative", "requested_at", "id"]
        constraints = [
            models.UniqueConstraint(
                fields=["cooperative", "user"],
                condition=Q(status__in=["pending", "active"]),
                name="cooperatives_one_open_membership",
            ),
            models.CheckConstraint(
                condition=Q(role__in=MemberRole.values) & Q(status__in=MembershipStatus.values),
                name="cooperatives_membership_valid",
            ),
            models.CheckConstraint(
                condition=Q(role="member") | Q(status="active"),
                name="cooperatives_manager_is_active",
            ),
            models.CheckConstraint(
                condition=Q(status__in=["pending", "active"], ended_at__isnull=True)
                | (~Q(status__in=["pending", "active"]) & Q(ended_at__isnull=False)),
                name="cooperatives_membership_end_date",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.user} @ {self.cooperative} ({self.role}, {self.status})"


class CollectionCentre(models.Model):
    cooperative = models.ForeignKey(Cooperative, on_delete=models.PROTECT, related_name="centres")
    name = models.CharField(max_length=120)
    district = _district()
    address = models.CharField(max_length=255)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    archived_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["name", "id"]
        constraints = [
            models.UniqueConstraint(
                "cooperative",
                Lower("name"),
                condition=Q(archived_at__isnull=True),
                name="cooperatives_centre_name_unique",
            )
        ]

    def __str__(self) -> str:
        return self.name


class Announcement(models.Model):
    cooperative = models.ForeignKey(
        Cooperative, on_delete=models.PROTECT, related_name="announcements"
    )
    title = models.CharField(max_length=120)
    body = models.TextField(max_length=3000)
    author = _person()
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    archived_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        constraints = [
            models.CheckConstraint(
                condition=~Q(title="") & ~Q(body=""), name="cooperatives_announcement_not_empty"
            )
        ]

    def __str__(self) -> str:
        return self.title

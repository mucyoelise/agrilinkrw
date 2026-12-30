"""Cooperative access and state changes (DEC-65).

Access rules, checked here for every endpoint:
- Only approved cooperatives that aren't suspended can be opened. Anyone who isn't an active
  member gets 404; members who aren't managers get 403 on manager pages.
- Every change to who is in a cooperative locks the cooperative row first, so two managers can't
  decide at the same time and the last manager can't disappear.
"""

import logging

from django.db import IntegrityError, transaction
from django.http import Http404
from django.utils import timezone
from django.utils.translation import gettext_lazy as _
from rest_framework.exceptions import PermissionDenied, ValidationError

from apps.cooperatives.models import (
    OPEN_MEMBERSHIPS,
    Cooperative,
    CooperativeMembership,
    CooperativeStatus,
    MemberRole,
    MembershipStatus,
)

audit = logging.getLogger("agrilink.audit")

MANAGERS_ONLY = _("Only managers of this cooperative can do this.")
EMAIL_REQUIRED = _("Confirm your email address first.")
LAST_MANAGER = _("A cooperative needs a manager. Make another member a manager first.")


def require_confirmed_email(user) -> None:
    if not user.is_email_verified:
        raise PermissionDenied(EMAIL_REQUIRED)


def get_membership(user, cooperative_id: int, *, manager: bool = False) -> CooperativeMembership:
    """The user's active membership of an open cooperative, or 404 (403 if not a manager)."""
    membership = (
        CooperativeMembership.objects.select_related("cooperative__district__parent")
        .filter(
            user=user,
            status=MembershipStatus.ACTIVE,
            cooperative__in=Cooperative.objects.open().filter(pk=cooperative_id),
        )
        .first()
    )
    if membership is None:
        raise Http404
    if manager and membership.role != MemberRole.MANAGER:
        raise PermissionDenied(MANAGERS_ONLY)
    return membership


def manages_any(user) -> bool:
    return CooperativeMembership.objects.filter(
        user=user,
        role=MemberRole.MANAGER,
        status=MembershipStatus.ACTIVE,
        cooperative__in=Cooperative.objects.open(),
    ).exists()


def _lock_open(cooperative_id: int) -> Cooperative:
    cooperative = Cooperative.objects.open().select_for_update().filter(pk=cooperative_id).first()
    if cooperative is None:
        raise Http404
    return cooperative


def _end(membership: CooperativeMembership, status: str) -> None:
    membership.status = status
    membership.role = MemberRole.MEMBER
    membership.ended_at = timezone.now()
    membership.save(update_fields=["status", "role", "ended_at", "decided_by", "decided_at"])


def _keep_a_manager(membership: CooperativeMembership) -> None:
    if (
        membership.role == MemberRole.MANAGER
        and not CooperativeMembership.objects.filter(
            cooperative=membership.cooperative_id,
            role=MemberRole.MANAGER,
            status=MembershipStatus.ACTIVE,
        )
        .exclude(pk=membership.pk)
        .exists()
    ):
        raise ValidationError({"detail": LAST_MANAGER})


# --- Joining and leaving ------------------------------------------------------------------------
@transaction.atomic
def join(user, cooperative_id: int, district) -> CooperativeMembership:
    cooperative = _lock_open(cooperative_id)
    if CooperativeMembership.objects.filter(
        cooperative=cooperative, user=user, status__in=OPEN_MEMBERSHIPS
    ).exists():
        raise ValidationError({"detail": _("You already asked to join or are a member.")})
    membership = CooperativeMembership.objects.create(
        cooperative=cooperative, user=user, district=district
    )
    audit.info("cooperative.join_requested cooperative=%s user=%s", cooperative.pk, user.pk)
    return membership


@transaction.atomic
def leave(user, cooperative_id: int) -> None:
    """Leave, or withdraw a request that is still waiting."""
    cooperative = _lock_open(cooperative_id)
    membership = CooperativeMembership.objects.filter(
        cooperative=cooperative, user=user, status__in=OPEN_MEMBERSHIPS
    ).first()
    if membership is None:
        raise Http404
    _keep_a_manager(membership)
    _end(membership, MembershipStatus.LEFT)
    audit.info("cooperative.left cooperative=%s user=%s", cooperative.pk, user.pk)


# --- Managers -----------------------------------------------------------------------------------
def _lock_member(actor, cooperative_id: int, membership_id: int) -> CooperativeMembership:
    """Lock the cooperative, then check the actor again: they may just have lost the role."""
    _lock_open(cooperative_id)
    get_membership(actor, cooperative_id, manager=True)
    membership = CooperativeMembership.objects.filter(
        pk=membership_id, cooperative=cooperative_id, status__in=OPEN_MEMBERSHIPS
    ).first()
    if membership is None:
        raise Http404
    return membership


@transaction.atomic
def decide_request(actor, cooperative_id: int, membership_id: int, approve: bool) -> bool:
    """Accept or refuse a join request. False when it was already accepted."""
    membership = _lock_member(actor, cooperative_id, membership_id)
    if membership.status != MembershipStatus.PENDING:
        return False
    membership.decided_by = actor
    membership.decided_at = timezone.now()
    if approve:
        membership.status = MembershipStatus.ACTIVE
        membership.save(update_fields=["status", "decided_by", "decided_at"])
    else:
        _end(membership, MembershipStatus.REJECTED)
    audit.info(
        "cooperative.request_%s cooperative=%s membership=%s by=%s",
        "accepted" if approve else "refused",
        cooperative_id,
        membership.pk,
        actor.pk,
    )
    return True


def _active(membership: CooperativeMembership) -> None:
    if membership.status != MembershipStatus.ACTIVE:
        raise ValidationError({"detail": _("This person is not a member yet.")})


@transaction.atomic
def change_role(actor, cooperative_id: int, membership_id: int, role: str):
    membership = _lock_member(actor, cooperative_id, membership_id)
    _active(membership)
    if role != MemberRole.MANAGER:
        _keep_a_manager(membership)
    membership.role = role
    membership.save(update_fields=["role"])
    audit.info(
        "cooperative.role_changed cooperative=%s membership=%s role=%s by=%s",
        cooperative_id,
        membership.pk,
        role,
        actor.pk,
    )
    return membership


@transaction.atomic
def remove_member(actor, cooperative_id: int, membership_id: int) -> None:
    membership = _lock_member(actor, cooperative_id, membership_id)
    _active(membership)
    _keep_a_manager(membership)
    membership.decided_by = actor
    membership.decided_at = timezone.now()
    _end(membership, MembershipStatus.REMOVED)
    audit.info(
        "cooperative.member_removed cooperative=%s membership=%s by=%s",
        cooperative_id,
        membership.pk,
        actor.pk,
    )


# --- Applications -------------------------------------------------------------------------------
def apply(user, data: dict) -> Cooperative:
    if Cooperative.objects.filter(applicant=user, status=CooperativeStatus.PENDING).exists():
        raise ValidationError(
            {"detail": _("You already have an application waiting for approval.")}
        )
    try:
        with transaction.atomic():
            cooperative = Cooperative.objects.create(applicant=user, **data)
    except IntegrityError:  # Two applications at the same moment.
        raise ValidationError(
            {"detail": _("This name is taken or you already have an application waiting.")}
        ) from None
    audit.info("cooperative.applied cooperative=%s user=%s", cooperative.pk, user.pk)
    return cooperative


@transaction.atomic
def decide_application(cooperative_id: int, approve: bool, admin, note: str) -> Cooperative | None:
    """Approve or reject an application; ``None`` when it isn't waiting any more.

    Approval makes the applicant the first manager in the same transaction.
    """
    cooperative = (
        Cooperative.objects.select_for_update()
        .filter(pk=cooperative_id, status=CooperativeStatus.PENDING)
        .first()
    )
    if cooperative is None:
        return None
    applicant = cooperative.applicant
    if approve and (applicant is None or not applicant.is_active):
        raise ValidationError(
            {"detail": _("The applicant's account is no longer active, so nobody could manage it.")}
        )
    now = timezone.now()
    cooperative.status = CooperativeStatus.APPROVED if approve else CooperativeStatus.REJECTED
    cooperative.decided_by = admin
    cooperative.decided_at = now
    cooperative.decision_note = note
    cooperative.save()
    if approve:
        CooperativeMembership.objects.create(
            cooperative=cooperative,
            user=applicant,
            district=cooperative.district,
            role=MemberRole.MANAGER,
            status=MembershipStatus.ACTIVE,
            decided_by=admin,
            decided_at=now,
        )
    audit.info("cooperative.%s cooperative=%s by=%s", cooperative.status, cooperative.pk, admin.pk)
    return cooperative


@transaction.atomic
def set_suspended(cooperative_id: int, suspended: bool, admin) -> bool:
    """Suspend an approved cooperative or lift it. False when it already is in that state.

    Suspending hides the cooperative and closes its pages for everyone; nothing is deleted, so
    lifting it brings back the members, centres and announcements.
    """
    cooperative = (
        Cooperative.objects.select_for_update()
        .filter(pk=cooperative_id, status=CooperativeStatus.APPROVED)
        .first()
    )
    if cooperative is None:
        raise Http404
    if (cooperative.suspended_at is not None) == suspended:
        return False
    cooperative.suspended_at = timezone.now() if suspended else None
    cooperative.save(update_fields=["suspended_at", "updated_at"])
    audit.info(
        "cooperative.%s cooperative=%s by=%s",
        "suspended" if suspended else "suspension_lifted",
        cooperative.pk,
        admin.pk,
    )
    return True

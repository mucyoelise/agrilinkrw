"""Platform roles after registration (DEC-66).

A role decides how someone uses AgriLink, so nobody can give themselves one: they ask, and a
system administrator decides. Approval only ever adds a role; existing roles are never removed.
"""

import logging

from django.db import IntegrityError, transaction
from django.utils import timezone
from django.utils.text import format_lazy
from django.utils.translation import gettext_lazy as _
from rest_framework.exceptions import PermissionDenied, ValidationError

from apps.accounts.models import ApprovalStatus, PlatformRole, RoleRequest, User, UserRole

audit = logging.getLogger("agrilink.audit")

ROLE_NEEDED = {
    PlatformRole.FARMER: _("You need the Farmer role to register a farm."),
    PlatformRole.SUPPLIER: _("You need the Farmer or Supplier role to open a shop."),
    PlatformRole.TRANSPORTER: _("You need the Transport company role to offer transport."),
}


def has_role(user: User, *roles: str) -> bool:
    return UserRole.objects.filter(user=user, role__in=roles).exists()


def _need(role: str) -> PermissionDenied:
    return PermissionDenied(format_lazy("{} {}", ROLE_NEEDED[role], _("Ask for it under Account.")))


def require_farm_role(user: User) -> None:
    """Farmers, and people who already own a farm, may register one."""
    owns = user.farm_memberships.filter(role="owner", farm__archived_at__isnull=True)
    if not has_role(user, PlatformRole.FARMER) and not owns.exists():
        raise _need(PlatformRole.FARMER)


def require_seller_role(user: User) -> None:
    if not has_role(user, PlatformRole.FARMER, PlatformRole.SUPPLIER):
        raise _need(PlatformRole.SUPPLIER)


def require_transport_role(user: User) -> None:
    if not has_role(user, PlatformRole.TRANSPORTER):
        raise _need(PlatformRole.TRANSPORTER)


def request_role(user: User, role: str, reason: str) -> RoleRequest:
    if user.is_superuser:
        raise PermissionDenied(_("Administrators don't use platform roles."))
    if has_role(user, role):
        raise ValidationError({"role": [_("You already have this role.")]})
    try:
        with transaction.atomic():
            request = RoleRequest.objects.create(user=user, role=role, reason=reason)
    except IntegrityError:
        raise ValidationError({"role": [_("You already asked for this role.")]}) from None
    audit.info("role.requested user=%s role=%s request=%s", user.pk, role, request.pk)
    return request


@transaction.atomic
def decide_request(request_id: int, approve: bool, admin: User, note: str) -> RoleRequest | None:
    """Approve (adding the role) or reject. ``None`` when it isn't waiting any more."""
    request = (
        RoleRequest.objects.select_for_update()
        .filter(pk=request_id, status=ApprovalStatus.PENDING)
        .first()
    )
    if request is None:
        return None
    request.status = ApprovalStatus.APPROVED if approve else ApprovalStatus.REJECTED
    request.decided_by = admin
    request.decided_at = timezone.now()
    request.decision_note = note
    request.save()
    if approve:
        UserRole.objects.get_or_create(user=request.user, role=request.role)
    audit.info(
        "role.%s user=%s role=%s request=%s by=%s",
        request.status,
        request.user_id,
        request.role,
        request.pk,
        admin.pk,
    )
    return request

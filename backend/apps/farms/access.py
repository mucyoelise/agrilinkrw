"""Farm-scoped authorization. Every farm-private endpoint must resolve access through here.

Rules (docs/permissions.md, DEC-15):
- Non-members get **404**, never 403, so farm ids cannot be probed for existence.
- Members lacking the required role get **403**.
- A ``farm_id`` from the client is only ever used together with the requesting user's membership.
"""

from collections.abc import Iterable

from django.http import Http404
from rest_framework.exceptions import PermissionDenied

from apps.farms.models import FarmMembership, FarmRole

ALL_ROLES = frozenset(FarmRole.values)
EDITORS = frozenset({FarmRole.OWNER, FarmRole.MANAGER})
OWNERS = frozenset({FarmRole.OWNER})


def get_membership(user, farm_id) -> FarmMembership:
    """Return the user's membership on an active farm, or raise 404."""
    try:
        farm_pk = int(farm_id)
    except (TypeError, ValueError):
        raise Http404 from None
    if not user or not user.is_authenticated:
        raise Http404
    membership = (
        FarmMembership.objects.select_related("farm")
        .filter(farm_id=farm_pk, user=user, farm__archived_at__isnull=True)
        .first()
    )
    if membership is None:
        raise Http404
    return membership


def require_role(membership: FarmMembership, roles: Iterable[str], message: str) -> None:
    if membership.role not in set(roles):
        raise PermissionDenied(message)


def can_manage_member(actor: FarmMembership, target_role: str) -> bool:
    """Owners manage everyone; managers manage workers only; workers manage no one."""
    if actor.role == FarmRole.OWNER:
        return True
    if actor.role == FarmRole.MANAGER:
        return target_role == FarmRole.WORKER
    return False

"""Transport request rules (DEC-44, DEC-45).

Each change locks the request row. Repeating a change that already happened returns the
current state without a new event; a change the state does not allow is a 409; the wrong
side gets 403. Status is only what the provider records — never a GPS position.
"""

import logging
from datetime import timedelta
from decimal import Decimal

from django.db import transaction
from django.db.models import Count, Q, Sum
from django.utils import timezone
from django.utils.text import format_lazy
from django.utils.translation import gettext_lazy as _
from rest_framework.exceptions import PermissionDenied, ValidationError

from apps.commerce.services import Conflict
from apps.farms.access import EDITORS, get_membership, require_role
from apps.farms.models import (
    FinancialTransaction,
    TransactionCategory,
    TransactionKind,
    TransactionSource,
)
from apps.marketplace.services import notify
from apps.transport import chats
from apps.transport.models import (
    RequestStatus,
    TransportEvent,
    TransportEventType,
    TransportProvider,
    TransportRequest,
)

audit = logging.getLogger("agrilink.audit")

PROVIDER_SUSPENDED = _("This transport profile is suspended. Contact AgriLink support.")


def _conflict(message: str) -> Conflict:
    return Conflict({"detail": message})


def public_providers():
    return TransportProvider.objects.filter(suspended_at__isnull=True).annotate(
        completed_jobs=Count(
            "requests", filter=Q(requests__status=RequestStatus.DELIVERED), distinct=True
        )
    )


def provider_of(user) -> TransportProvider | None:
    return TransportProvider.objects.filter(user=user).first()


def party_requests(user):
    return TransportRequest.objects.filter(Q(requester=user) | Q(provider__user=user))


def role_in(req: TransportRequest, user) -> str:
    return "requester" if req.requester_id == user.pk else "provider"


def _locked(req: TransportRequest) -> TransportRequest:
    return (
        TransportRequest.objects.select_for_update()
        .select_related("provider__user", "requester")
        .get(pk=req.pk)
    )


def _event(req: TransportRequest, event: str, user, before: str, note: str = "") -> None:
    TransportEvent.objects.create(
        request=req,
        event=event,
        actor=user,
        from_status=before,
        to_status=req.status,
        note=note[:300],
    )
    if event not in (TransportEventType.FINANCE_POSTED, TransportEventType.FINANCE_REMOVED):
        chats.record_request_activity(req, user)  # finance is private to one side
    audit.info(
        "transport.%s request=%s from=%s to=%s by=%s", event, req.pk, before, req.status, user.pk
    )


def _tell(req: TransportRequest, user, subject: str, line: str) -> None:
    recipient = req.provider.user if role_in(req, user) == "requester" else req.requester
    path = f"/transport/requests/{req.pk}"
    transaction.on_commit(lambda: notify(recipient, subject, line, path))


def _require(req: TransportRequest, user, role: str, message: str) -> None:
    if role_in(req, user) != role:
        raise PermissionDenied(message)


# --- Create -----------------------------------------------------------------------------------
@transaction.atomic
def create_request(provider: TransportProvider, user, data: dict) -> TransportRequest:
    if provider.user_id == user.pk:
        raise ValidationError({"detail": _("You cannot send a transport request to yourself.")})
    if not provider.accepting_requests:
        raise _conflict(_("This provider is not taking new requests at the moment."))
    served = set(provider.service_districts.values_list("pk", flat=True))
    if data["pickup_district"].pk not in served and data["dropoff_district"].pk not in served:
        raise ValidationError(
            {
                "pickup_district": [
                    _("This provider does not serve the pickup or drop-off district.")
                ]
            }
        )
    req = TransportRequest.objects.create(requester=user, provider=provider, **data)
    _event(req, TransportEventType.REQUESTED, user, "")
    _tell(req, user, _("New transport request"), _("You received a new transport request."))
    return req


# --- Provider actions -------------------------------------------------------------------------
@transaction.atomic
def quote(req: TransportRequest, user, price, note: str) -> TransportRequest:
    req = _locked(req)
    _require(req, user, "provider", _("Only the provider sends a quote."))
    if req.status not in (RequestStatus.REQUESTED, RequestStatus.QUOTED):
        raise _conflict(_("A quote can only be sent before the request is scheduled."))
    if req.status == RequestStatus.QUOTED and req.quote_rwf == price and req.quote_note == note:
        return req  # same quote again
    before = req.status
    req.status = RequestStatus.QUOTED
    req.quote_rwf = price
    req.quote_note = note
    req.quoted_at = timezone.now()
    req.save(update_fields=["status", "quote_rwf", "quote_note", "quoted_at", "updated_at"])
    _event(req, TransportEventType.QUOTED, user, before, f"{price} RWF")
    _tell(
        req,
        user,
        _("Transport quote"),
        format_lazy(_("You received a quote for transport request #{id}."), id=req.pk),
    )
    return req


@transaction.atomic
def decline(req: TransportRequest, user, reason: str) -> TransportRequest:
    req = _locked(req)
    _require(req, user, "provider", _("Only the provider declines a request."))
    if req.status == RequestStatus.DECLINED:
        return req
    if req.status not in (RequestStatus.REQUESTED, RequestStatus.QUOTED):
        raise _conflict(_("Only requests that are not scheduled yet can be declined."))
    return _close(req, user, RequestStatus.DECLINED, TransportEventType.DECLINED, reason)


@transaction.atomic
def mark_picked_up(req: TransportRequest, user) -> TransportRequest:
    req = _locked(req)
    _require(req, user, "provider", _("Only the provider records the pickup."))
    if req.status in (RequestStatus.PICKED_UP, RequestStatus.DELIVERED):
        return req
    if req.status != RequestStatus.SCHEDULED:
        raise _conflict(_("The requester has to accept the quote first."))
    before = req.status
    req.status = RequestStatus.PICKED_UP
    req.picked_up_at = timezone.now()
    req.save(update_fields=["status", "picked_up_at", "updated_at"])
    _event(req, TransportEventType.PICKED_UP, user, before)
    _tell(
        req,
        user,
        _("Load picked up"),
        format_lazy(_("The provider picked up the load for request #{id}."), id=req.pk),
    )
    return req


@transaction.atomic
def mark_delivered(req: TransportRequest, user) -> TransportRequest:
    req = _locked(req)
    _require(req, user, "provider", _("Only the provider records the delivery."))
    if req.status == RequestStatus.DELIVERED:
        return req
    if req.status != RequestStatus.PICKED_UP:
        raise _conflict(_("Record the pickup first."))
    before = req.status
    req.status = RequestStatus.DELIVERED
    req.delivered_at = timezone.now()
    req.save(update_fields=["status", "delivered_at", "updated_at"])
    _event(req, TransportEventType.DELIVERED, user, before)
    _tell(
        req,
        user,
        _("Load delivered"),
        format_lazy(_("The provider marked request #{id} as delivered."), id=req.pk),
    )
    return req


# --- Requester actions ------------------------------------------------------------------------
@transaction.atomic
def accept_quote(req: TransportRequest, user) -> TransportRequest:
    req = _locked(req)
    _require(req, user, "requester", _("Only the requester accepts the quote."))
    if req.status == RequestStatus.SCHEDULED:
        return req
    if req.status != RequestStatus.QUOTED:
        raise _conflict(_("There is no quote to accept."))
    before = req.status
    req.status = RequestStatus.SCHEDULED
    req.scheduled_at = timezone.now()
    req.save(update_fields=["status", "scheduled_at", "updated_at"])
    _event(req, TransportEventType.ACCEPTED, user, before, f"{req.quote_rwf} RWF")
    _tell(
        req,
        user,
        _("Quote accepted"),
        format_lazy(_("Your quote for request #{id} was accepted."), id=req.pk),
    )
    return req


@transaction.atomic
def cancel(req: TransportRequest, user, reason: str) -> TransportRequest:
    req = _locked(req)
    if req.status == RequestStatus.CANCELLED:
        return req
    if req.status not in (RequestStatus.REQUESTED, RequestStatus.QUOTED, RequestStatus.SCHEDULED):
        raise _conflict(_("A request can only be cancelled before pickup."))
    if role_in(req, user) == "provider" and req.status != RequestStatus.SCHEDULED:
        raise PermissionDenied(_("Decline the request instead."))
    return _close(req, user, RequestStatus.CANCELLED, TransportEventType.CANCELLED, reason)


def _close(req, user, status_value, event, reason) -> TransportRequest:
    before = req.status
    req.status = status_value
    req.closed_at = timezone.now()
    req.closed_by = user
    req.close_reason = reason
    req.save(update_fields=["status", "closed_at", "closed_by", "close_reason", "updated_at"])
    _event(req, event, user, before, reason)
    if status_value == RequestStatus.DECLINED:
        subject, line = _("Transport request declined"), _("Transport request #{id} was declined.")
    else:
        subject, line = (
            _("Transport request cancelled"),
            _("Transport request #{id} was cancelled."),
        )
    _tell(req, user, subject, format_lazy(line, id=req.pk))
    return req


# --- Finance (DEC-45) -------------------------------------------------------------------------
def finance_values(req: TransportRequest, role: str) -> dict:
    route = f"{req.pickup_district.name} → {req.dropoff_district.name}"
    if role == "requester":
        kind, category = TransactionKind.EXPENSE, TransactionCategory.TRANSPORT
        text = f"Transport #{req.pk} by {req.provider.business_name}: {route}"
    else:
        kind, category = TransactionKind.INCOME, TransactionCategory.SERVICE_INCOME
        text = f"Transport #{req.pk} delivered: {route}"
    return {
        "kind": kind,
        "category": category,
        "amount_rwf": req.quote_rwf,
        "date": timezone.localdate(req.delivered_at),
        "description": text[:255],
        "source": TransactionSource.TRANSPORT,
    }


@transaction.atomic
def post_to_finance(req: TransportRequest, user, farm_id) -> FinancialTransaction:
    membership = get_membership(user, farm_id)
    require_role(membership, EDITORS, _("Only farm owners and managers can record finance."))
    req = _locked(req)
    if req.status != RequestStatus.DELIVERED:
        raise _conflict(_("Only delivered requests can be recorded in farm finance."))
    role = role_in(req, user)
    field = f"{role}_transaction"
    existing = getattr(req, field)
    if existing is not None:
        if existing.farm_id == membership.farm_id:
            return existing
        raise _conflict(_("This job is already recorded in another farm. Remove it there first."))
    txn = FinancialTransaction.objects.create(
        farm=membership.farm, created_by=user, **finance_values(req, role)
    )
    setattr(req, field, txn)
    req.save(update_fields=[field, "updated_at"])
    _event(req, TransportEventType.FINANCE_POSTED, user, req.status, f"{role} side")
    return txn


@transaction.atomic
def remove_from_finance(req: TransportRequest, user) -> TransportRequest:
    req = _locked(req)
    role = role_in(req, user)
    field = f"{role}_transaction"
    txn = getattr(req, field)
    if txn is None:
        return req
    membership = get_membership(user, txn.farm_id)
    require_role(membership, EDITORS, _("Only farm owners and managers can change finance."))
    txn.voided_at = timezone.now()
    txn.voided_by = user
    txn.save(update_fields=["voided_at", "voided_by", "updated_at"])
    setattr(req, field, None)
    req.save(update_fields=[field, "updated_at"])
    _event(req, TransportEventType.FINANCE_REMOVED, user, req.status, f"{role} side")
    return req


PROVIDER_TO_DO = (RequestStatus.REQUESTED, RequestStatus.SCHEDULED, RequestStatus.PICKED_UP)
OVERVIEW_STATUSES = (*PROVIDER_TO_DO, RequestStatus.QUOTED, RequestStatus.DELIVERED)


def provider_overview(provider: TransportProvider) -> dict:
    """Job totals for the provider's own dashboard (DEC-62)."""
    recent = Q(delivered_at__gte=timezone.now() - timedelta(days=30))
    totals = provider.requests.aggregate(
        **{str(s): Count("pk", filter=Q(status=s)) for s in OVERVIEW_STATUSES},
        recent_count=Count("pk", filter=recent),
        recent_value=Sum("quote_rwf", filter=recent),
    )
    return {
        "delivered_last_30_days": totals.pop("recent_count"),
        "value_last_30_days_rwf": totals.pop("recent_value") or Decimal("0"),
        "counts": totals,
    }


def action_counts(user) -> dict:
    """Requests waiting for this user: providers quote new ones, requesters answer quotes."""
    counts = {
        "provider": TransportRequest.objects.filter(
            provider__user=user,
            status__in=PROVIDER_TO_DO,
        ).count(),
        "requester": TransportRequest.objects.filter(
            requester=user, status=RequestStatus.QUOTED
        ).count(),
    }
    counts["total"] = counts["provider"] + counts["requester"]
    counts["messages"] = chats.unread_counts(user)
    return counts

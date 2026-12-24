"""The "Reviewed by AgriLink" badge of shops and transport companies (DEC-33, DEC-44, DEC-64).

``decide`` is the only code that changes a badge. The admin portal and the Django admin both use
it, so every change is recorded with who made it and when.
"""

import logging

from django.db import transaction
from django.db.models import CharField, F, Prefetch, Q, Value
from django.utils import timezone

from apps.accounts.models import User
from apps.marketplace.models import ReviewStatus, SellerProfile
from apps.monitoring.models import ReviewDecision
from apps.transport.models import TransportProvider

audit = logging.getLogger("agrilink.audit")

SHOP, TRANSPORT = "shop", "transport"
KINDS = {SHOP: SellerProfile, TRANSPORT: TransportProvider}
NAME_FIELD = {SHOP: "shop_name", TRANSPORT: "business_name"}
DISTRICT_FIELD = {SHOP: "district", TRANSPORT: "base_district"}

# Suspended profiles aren't waiting: nobody can see them.
WAITING = Q(review_status=ReviewStatus.NOT_REVIEWED, suspended_at__isnull=True)


def decide(kind: str, profile_id: int, approve: bool, admin: User, note: str = "") -> bool:
    """Give or remove the badge. False when the profile already is in that state.

    Raises the model's ``DoesNotExist`` for an unknown id. The row lock stops two administrators
    from deciding at the same time.
    """
    now = timezone.now()
    with transaction.atomic():
        profile = KINDS[kind].objects.select_for_update().get(pk=profile_id)
        if (profile.review_status == ReviewStatus.REVIEWED) == approve:
            return False
        profile.review_status = ReviewStatus.REVIEWED if approve else ReviewStatus.NOT_REVIEWED
        profile.reviewed_at = now if approve else None
        profile.reviewed_by = admin if approve else None
        profile.save(update_fields=["review_status", "reviewed_at", "reviewed_by"])
        ReviewDecision.objects.create(
            shop=profile if kind == SHOP else None,
            provider=profile if kind == TRANSPORT else None,
            approved=approve,
            note=note,
            decided_by=admin,
            decided_at=now,
        )
    audit.info(
        "review.%s %s=%s by=%s", "approved" if approve else "removed", kind, profile_id, admin.pk
    )
    return True


def review_rows(status: str, kind: str = "", words: list[str] | None = None):
    """``{kind, pk, sort}`` rows of shops and companies together, so one page can mix both.

    Waiting: longest waiting first. Reviewed: most recently reviewed first.
    """
    waiting = status == "waiting"
    parts = []
    for name, model in KINDS.items():
        if kind and kind != name:
            continue
        queryset = model.objects.filter(
            WAITING if waiting else Q(review_status=ReviewStatus.REVIEWED)
        )
        district = DISTRICT_FIELD[name]
        for word in words or []:
            queryset = queryset.filter(
                Q(**{f"{NAME_FIELD[name]}__icontains": word})
                | Q(**{f"{district}__name__icontains": word})
                | Q(**{f"{district}__parent__name__icontains": word})
                | Q(user__first_name__icontains=word)
                | Q(user__last_name__icontains=word)
                | Q(user__email__icontains=word)
            )
        parts.append(
            queryset.order_by()
            .annotate(
                kind=Value(name, output_field=CharField()),
                sort=F("created_at" if waiting else "reviewed_at"),
            )
            .values("kind", "pk", "sort")
        )
    rows = parts[0].union(*parts[1:], all=True) if len(parts) > 1 else parts[0]
    if waiting:
        return rows.order_by("sort", "kind", "pk")
    return rows.order_by(F("sort").desc(nulls_last=True), "kind", "pk")


def load(rows: list[dict]) -> list[dict]:
    """The profiles for one page of ``review_rows``, in the same order."""
    decisions = Prefetch(
        "review_decisions",
        queryset=ReviewDecision.objects.select_related("decided_by"),
        to_attr="decisions",
    )
    found = {}
    for kind, model in KINDS.items():
        ids = [row["pk"] for row in rows if row["kind"] == kind]
        if ids:
            found[kind] = (
                model.objects.select_related(
                    "user", "reviewed_by", f"{DISTRICT_FIELD[kind]}__parent"
                )
                .prefetch_related(decisions)
                .in_bulk(ids)
            )
    return [
        {
            "kind": row["kind"],
            "profile": profile,
            "name": getattr(profile, NAME_FIELD[row["kind"]]),
            "district": getattr(profile, DISTRICT_FIELD[row["kind"]]),
        }
        for row in rows
        if (profile := found[row["kind"]].get(row["pk"]))
    ]

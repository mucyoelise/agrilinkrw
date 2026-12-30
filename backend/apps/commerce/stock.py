"""Listing stock ledger (DEC-41).

``Listing.quantity`` is the quantity still available to sell. It is a cached balance of the
listing's ``StockMovement`` rows and changes only here: every write locks the listing row,
refuses to go below zero, appends one movement and saves the new balance in the same
transaction. ``reconcile`` compares the cached balance with the ledger.
"""

import logging
from decimal import Decimal

from django.db import transaction
from django.db.models import Sum
from django.utils.translation import gettext_lazy as _
from rest_framework.exceptions import ValidationError

from apps.commerce.models import StockKind, StockMovement
from apps.marketplace.models import Listing

audit = logging.getLogger("agrilink.audit")

NOT_ENOUGH = _("Only {available} {unit} available.")


def _fmt(value: Decimal) -> str:
    return f"{value.normalize():f}"


def locked_listing(listing_id: int) -> Listing:
    return Listing.objects.select_for_update().get(pk=listing_id)


def apply(listing: Listing, kind: str, change: Decimal, user, *, order=None, note="") -> Listing:
    """Append one movement to a listing that the caller has locked (``locked_listing``)."""
    if change == 0:
        return listing
    balance = listing.quantity + change
    if balance < 0:
        raise ValidationError(
            {"quantity": [NOT_ENOUGH.format(available=_fmt(listing.quantity), unit=listing.unit)]}
        )
    StockMovement.objects.create(
        listing=listing,
        kind=kind,
        quantity_change=change,
        balance_after=balance,
        order=order,
        note=note[:200],
        created_by=user,
    )
    listing.quantity = balance
    listing.save(update_fields=["quantity", "updated_at"])
    audit.info(
        "stock.%s listing=%s change=%s balance=%s order=%s user=%s",
        kind,
        listing.pk,
        change,
        balance,
        getattr(order, "pk", None),
        getattr(user, "pk", None),
    )
    return listing


def record_opening(listing: Listing, user) -> None:
    """The first movement of a new listing: its opening quantity."""
    StockMovement.objects.create(
        listing=listing,
        kind=StockKind.INITIAL,
        quantity_change=listing.quantity,
        balance_after=listing.quantity,
        created_by=user,
    )


@transaction.atomic
def set_available(listing_id: int, new_quantity: Decimal, user, note: str = "") -> Listing:
    """The seller typed a new available quantity: record the difference as an adjustment."""
    listing = locked_listing(listing_id)
    return apply(
        listing,
        StockKind.ADJUSTMENT,
        new_quantity - listing.quantity,
        user,
        note=note or "Quantity edited on the listing",
    )


@transaction.atomic
def record_manual(listing_id: int, kind: str, change: Decimal, user, note: str) -> Listing:
    """A restock (positive) or a signed adjustment entered by the seller."""
    if kind not in (StockKind.RESTOCK, StockKind.ADJUSTMENT):
        raise ValidationError({"kind": [_("Choose restock or adjustment.")]})
    if kind == StockKind.RESTOCK and change <= 0:
        raise ValidationError({"quantity_change": [_("A restock adds a positive quantity.")]})
    if change == 0:
        raise ValidationError({"quantity_change": [_("Enter a quantity other than 0.")]})
    return apply(locked_listing(listing_id), kind, change, user, note=note)


def ledger_balance(listing: Listing) -> Decimal:
    total = listing.stock_movements.aggregate(total=Sum("quantity_change"))["total"]
    return total or Decimal("0")


def reconcile(listings=None) -> list[dict]:
    """Listings whose cached quantity differs from their ledger (should always be empty)."""
    listings = Listing.objects.all() if listings is None else listings
    rows = listings.annotate(ledger=Sum("stock_movements__quantity_change")).order_by("pk")
    return [
        {"listing": row.pk, "quantity": row.quantity, "ledger": row.ledger or Decimal("0")}
        for row in rows
        if (row.ledger or Decimal("0")) != row.quantity
    ]

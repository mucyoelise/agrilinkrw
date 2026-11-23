"""Commerce (Phase 5): offers inside inquiries, orders, and a stock ledger per listing.

- An **offer** proposes quantity and unit price inside an inquiry. The other party accepts,
  declines or counters it (DEC-39). Accepting creates exactly one order (``Order.offer`` is
  one-to-one), with a frozen copy of the agreed terms.
- An **order** moves confirmed → fulfilled → completed, or confirmed → cancelled. Every change is
  an ``OrderEvent`` row (DEC-40). Payment is never processed; the seller can only mark it as
  paid offline.
- A listing's ``quantity`` is the balance of its ``StockMovement`` ledger. It changes only
  through ``apps.commerce.stock``, under a row lock, and can never go below zero (DEC-41).
- Finance gets at most one linked entry per order and side, posted on request to a farm the
  user owns or manages (DEC-42).
"""

from django.conf import settings
from django.db import models
from django.db.models import Q

from apps.marketplace.models import ListingCategory, ListingUnit, SellerProfile

QTY = {"max_digits": 12, "decimal_places": 3}
MONEY = {"max_digits": 14, "decimal_places": 2}


# --- Stock ledger -----------------------------------------------------------------------------
class StockKind(models.TextChoices):
    INITIAL = "initial", "Opening quantity"
    RESTOCK = "restock", "Restock"
    ADJUSTMENT = "adjustment", "Adjustment"
    ORDER_RESERVED = "order_reserved", "Reserved by an order"
    ORDER_RELEASED = "order_released", "Released by a cancelled order"


ORDER_KINDS = (StockKind.ORDER_RESERVED, StockKind.ORDER_RELEASED)


class StockMovement(models.Model):
    """One change to a listing's available quantity. Never edited or deleted."""

    listing = models.ForeignKey(
        "marketplace.Listing", on_delete=models.CASCADE, related_name="stock_movements"
    )
    kind = models.CharField(max_length=16, choices=StockKind.choices)
    quantity_change = models.DecimalField(**QTY)
    balance_after = models.DecimalField(**QTY)
    order = models.ForeignKey(
        "Order", on_delete=models.PROTECT, null=True, blank=True, related_name="stock_movements"
    )
    note = models.CharField(max_length=200, blank=True, default="")
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name="+"
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        constraints = [
            models.CheckConstraint(
                condition=Q(kind__in=StockKind.values), name="commerce_stock_kind_valid"
            ),
            models.CheckConstraint(
                condition=~Q(quantity_change=0), name="commerce_stock_change_nonzero"
            ),
            models.CheckConstraint(
                condition=Q(balance_after__gte=0), name="commerce_stock_never_negative"
            ),
            models.CheckConstraint(
                condition=(
                    Q(kind__in=[StockKind.INITIAL, StockKind.RESTOCK], quantity_change__gt=0)
                    | Q(kind=StockKind.ADJUSTMENT)
                    | Q(kind=StockKind.ORDER_RESERVED, quantity_change__lt=0)
                    | Q(kind=StockKind.ORDER_RELEASED, quantity_change__gt=0)
                ),
                name="commerce_stock_sign_matches_kind",
            ),
            models.CheckConstraint(
                condition=Q(kind__in=ORDER_KINDS, order__isnull=False)
                | (~Q(kind__in=ORDER_KINDS) & Q(order__isnull=True)),
                name="commerce_stock_order_link",
            ),
            # Idempotency: an order reserves once and releases at most once.
            models.UniqueConstraint(
                "order", "kind", condition=Q(order__isnull=False), name="commerce_stock_once"
            ),
        ]

    def __str__(self) -> str:
        return f"{self.kind} {self.quantity_change} on listing {self.listing_id}"


# --- Offers -----------------------------------------------------------------------------------
class OfferStatus(models.TextChoices):
    PENDING = "pending", "Waiting for an answer"
    ACCEPTED = "accepted", "Accepted"
    DECLINED = "declined", "Declined"
    COUNTERED = "countered", "Countered"
    WITHDRAWN = "withdrawn", "Withdrawn"


class Offer(models.Model):
    """Proposed terms inside an inquiry. Only the pending offer can change, and only once."""

    inquiry = models.ForeignKey(
        "marketplace.Inquiry", on_delete=models.PROTECT, related_name="offers"
    )
    proposed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+"
    )
    quantity = models.DecimalField(**QTY)
    unit_price_rwf = models.DecimalField(**MONEY)
    note = models.CharField(max_length=500, blank=True, default="")
    status = models.CharField(
        max_length=16, choices=OfferStatus.choices, default=OfferStatus.PENDING
    )
    responded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    responded_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at", "id"]
        constraints = [
            models.CheckConstraint(
                condition=Q(status__in=OfferStatus.values), name="commerce_offer_status_valid"
            ),
            models.CheckConstraint(
                condition=Q(quantity__gt=0), name="commerce_offer_quantity_positive"
            ),
            models.CheckConstraint(
                condition=Q(unit_price_rwf__gt=0), name="commerce_offer_price_positive"
            ),
            models.CheckConstraint(
                condition=Q(status=OfferStatus.PENDING, responded_at__isnull=True)
                | (~Q(status=OfferStatus.PENDING) & Q(responded_at__isnull=False)),
                name="commerce_offer_responded_when_final",
            ),
            models.UniqueConstraint(
                "inquiry",
                condition=Q(status=OfferStatus.PENDING),
                name="commerce_offer_one_pending",
            ),
        ]

    def __str__(self) -> str:
        return f"Offer {self.pk} in inquiry {self.inquiry_id}"


# --- Orders -----------------------------------------------------------------------------------
class OrderStatus(models.TextChoices):
    CONFIRMED = "confirmed", "Confirmed"
    FULFILLED = "fulfilled", "Handed over"
    COMPLETED = "completed", "Completed"
    CANCELLED = "cancelled", "Cancelled"


class Order(models.Model):
    """An accepted offer. Terms are copied so later listing edits never change the agreement."""

    offer = models.OneToOneField(Offer, on_delete=models.PROTECT, related_name="order")
    inquiry = models.ForeignKey(
        "marketplace.Inquiry", on_delete=models.PROTECT, related_name="orders"
    )
    listing = models.ForeignKey(
        "marketplace.Listing", on_delete=models.PROTECT, related_name="orders"
    )
    buyer = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="orders"
    )
    seller = models.ForeignKey(SellerProfile, on_delete=models.PROTECT, related_name="orders")
    # Agreement snapshot
    title = models.CharField(max_length=120)
    category = models.CharField(max_length=16, choices=ListingCategory.choices)
    unit = models.CharField(max_length=8, choices=ListingUnit.choices)
    quantity = models.DecimalField(**QTY)
    unit_price_rwf = models.DecimalField(**MONEY)
    total_rwf = models.DecimalField(**MONEY)
    terms = models.CharField(max_length=500, blank=True, default="")
    # State
    status = models.CharField(
        max_length=16, choices=OrderStatus.choices, default=OrderStatus.CONFIRMED
    )
    fulfilled_at = models.DateTimeField(null=True, blank=True)
    completed_at = models.DateTimeField(null=True, blank=True)
    cancelled_at = models.DateTimeField(null=True, blank=True)
    cancelled_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    cancel_reason = models.CharField(max_length=500, blank=True, default="")
    paid_offline_at = models.DateTimeField(null=True, blank=True)
    # Linked Finance entries, one per side at most (DEC-42).
    seller_transaction = models.OneToOneField(
        "farms.FinancialTransaction",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="sale_order",
    )
    buyer_transaction = models.OneToOneField(
        "farms.FinancialTransaction",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="purchase_order",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        constraints = [
            models.CheckConstraint(
                condition=Q(status__in=OrderStatus.values), name="commerce_order_status_valid"
            ),
            models.CheckConstraint(
                condition=Q(quantity__gt=0, unit_price_rwf__gt=0, total_rwf__gt=0),
                name="commerce_order_amounts_positive",
            ),
            models.CheckConstraint(
                condition=~Q(status=OrderStatus.FULFILLED) | Q(fulfilled_at__isnull=False),
                name="commerce_order_fulfilled_has_date",
            ),
            models.CheckConstraint(
                condition=~Q(status=OrderStatus.COMPLETED)
                | Q(fulfilled_at__isnull=False, completed_at__isnull=False),
                name="commerce_order_completed_has_dates",
            ),
            models.CheckConstraint(
                condition=~Q(status=OrderStatus.CANCELLED)
                | Q(cancelled_at__isnull=False, fulfilled_at__isnull=True),
                name="commerce_order_cancelled_before_fulfilment",
            ),
            models.CheckConstraint(
                condition=Q(status=OrderStatus.COMPLETED)
                | Q(seller_transaction__isnull=True, buyer_transaction__isnull=True),
                name="commerce_order_finance_only_completed",
            ),
        ]

    def __str__(self) -> str:
        return f"Order {self.pk}: {self.title}"


class OrderEventType(models.TextChoices):
    CREATED = "created", "Order created from an accepted offer"
    FULFILLED = "fulfilled", "Seller handed over the goods"
    COMPLETED = "completed", "Buyer confirmed receipt"
    CANCELLED = "cancelled", "Order cancelled"
    MARKED_PAID = "marked_paid", "Seller marked payment received offline"
    UNMARKED_PAID = "unmarked_paid", "Seller removed the payment mark"
    FINANCE_POSTED = "finance_posted", "Recorded in farm finance"
    FINANCE_REMOVED = "finance_removed", "Removed from farm finance"


class OrderEvent(models.Model):
    """Audit trail of an order: who changed what, and when. Never edited or deleted."""

    order = models.ForeignKey(Order, on_delete=models.CASCADE, related_name="events")
    event = models.CharField(max_length=16, choices=OrderEventType.choices)
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    from_status = models.CharField(max_length=16, blank=True, default="")
    to_status = models.CharField(max_length=16, blank=True, default="")
    note = models.CharField(max_length=500, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at", "id"]
        constraints = [
            models.CheckConstraint(
                condition=Q(event__in=OrderEventType.values), name="commerce_event_type_valid"
            ),
        ]

    def __str__(self) -> str:
        return f"{self.event} on order {self.order_id}"

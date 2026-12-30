"""Offer and order rules (DEC-39 to DEC-42).

Every state change runs in a transaction that locks the row it changes (and the listing, when
stock moves). Repeating a change that already happened returns the current state without a
second event, stock movement or Finance entry; a change the state does not allow is a 409.
"""

import logging
from decimal import ROUND_HALF_UP, Decimal

from django.db import IntegrityError, transaction
from django.utils import timezone
from django.utils.text import format_lazy
from django.utils.translation import gettext_lazy as _
from rest_framework import status
from rest_framework.exceptions import APIException, PermissionDenied, ValidationError

from apps.commerce import stock
from apps.commerce.models import (
    Offer,
    OfferStatus,
    Order,
    OrderEvent,
    OrderEventType,
    OrderStatus,
    StockKind,
)
from apps.farms.access import EDITORS, get_membership, require_role
from apps.farms.models import (
    FinancialTransaction,
    TransactionCategory,
    TransactionKind,
    TransactionSource,
)
from apps.marketplace.models import (
    Inquiry,
    InquiryStatus,
    ListingCategory,
    ListingStatus,
)
from apps.marketplace.services import notify, role_in

audit = logging.getLogger("agrilink.audit")


class Conflict(APIException):
    status_code = status.HTTP_409_CONFLICT
    default_detail = _("This change is not possible in the current state.")
    default_code = "conflict"


def _conflict(message: str):
    return Conflict({"detail": message})


def _touch_inquiry(inquiry: Inquiry, user, when) -> None:
    """Offers count as activity in the conversation, so the other side sees it as unread."""
    role = role_in(inquiry, user)
    inquiry.last_sender = user
    inquiry.last_message_at = when
    setattr(inquiry, f"{role}_read_at", when)
    fields = ["last_sender", "last_message_at", f"{role}_read_at"]
    if inquiry.status != InquiryStatus.CLOSED:
        inquiry.status = InquiryStatus.ANSWERED if role == "seller" else InquiryStatus.OPEN
        fields.append("status")
    inquiry.save(update_fields=fields)


def _other_party(inquiry: Inquiry, user):
    return inquiry.seller.user if role_in(inquiry, user) == "buyer" else inquiry.buyer


def _listing_open(listing) -> bool:
    return listing.status == ListingStatus.PUBLISHED and listing.seller.suspended_at is None


# --- Offers -----------------------------------------------------------------------------------
@transaction.atomic
def make_offer(inquiry: Inquiry, user, quantity: Decimal, unit_price: Decimal, note: str) -> Offer:
    inquiry = (
        Inquiry.objects.select_for_update().select_related("listing__seller").get(pk=inquiry.pk)
    )
    if inquiry.status == InquiryStatus.CLOSED:
        raise _conflict(_("This inquiry is closed."))
    listing = inquiry.listing
    if not _listing_open(listing):
        raise _conflict(_("This listing is no longer published, so it cannot take offers."))
    if quantity > listing.quantity:
        raise ValidationError(
            {
                "quantity": [
                    stock.NOT_ENOUGH.format(
                        available=stock._fmt(listing.quantity), unit=listing.unit
                    )
                ]
            }
        )
    now = timezone.now()
    for previous in inquiry.offers.select_for_update().filter(status=OfferStatus.PENDING):
        mine = previous.proposed_by_id == user.pk
        previous.status = OfferStatus.WITHDRAWN if mine else OfferStatus.COUNTERED
        previous.responded_by = user
        previous.responded_at = now
        previous.save(update_fields=["status", "responded_by", "responded_at"])
    offer = Offer.objects.create(
        inquiry=inquiry, proposed_by=user, quantity=quantity, unit_price_rwf=unit_price, note=note
    )
    _touch_inquiry(inquiry, user, now)
    audit.info("offer.created offer=%s inquiry=%s by=%s", offer.pk, inquiry.pk, user.pk)
    recipient, title = _other_party(inquiry, user), listing.title
    transaction.on_commit(
        lambda: notify(
            recipient,
            _("New offer"),
            format_lazy(_("You received an offer about “{title}”."), title=title),
            f"/messages/{inquiry.pk}",
        )
    )
    return offer


def _locked_offer(offer: Offer) -> Offer:
    return (
        Offer.objects.select_for_update()
        .select_related("inquiry__listing__seller__user", "inquiry__buyer")
        .get(pk=offer.pk)
    )


def _close_offer(offer: Offer, new_status: str, user) -> None:
    offer.status = new_status
    offer.responded_by = user
    offer.responded_at = timezone.now()
    offer.save(update_fields=["status", "responded_by", "responded_at"])
    _touch_inquiry(offer.inquiry, user, offer.responded_at)
    audit.info("offer.%s offer=%s by=%s", new_status, offer.pk, user.pk)


@transaction.atomic
def accept_offer(offer: Offer, user) -> tuple[Order, bool]:
    """Returns ``(order, created)``; ``created`` is False for a repeated accept."""
    offer = _locked_offer(offer)
    if offer.proposed_by_id == user.pk:
        raise PermissionDenied(_("You cannot accept your own offer."))
    if offer.status == OfferStatus.ACCEPTED:
        return offer.order, False  # repeated request: same order, nothing new
    if offer.status != OfferStatus.PENDING:
        raise _conflict(_("This offer is no longer open."))
    inquiry = offer.inquiry
    if inquiry.status == InquiryStatus.CLOSED:
        raise _conflict(_("This inquiry is closed."))
    listing = stock.locked_listing(inquiry.listing_id)
    if not _listing_open(inquiry.listing):
        raise _conflict(_("This listing is no longer published, so it cannot take orders."))

    total = (offer.quantity * offer.unit_price_rwf).quantize(Decimal("0.01"), ROUND_HALF_UP)
    order = Order.objects.create(
        offer=offer,
        inquiry=inquiry,
        listing=listing,
        buyer=inquiry.buyer,
        seller=inquiry.seller,
        title=listing.title,
        category=listing.category,
        unit=listing.unit,
        quantity=offer.quantity,
        unit_price_rwf=offer.unit_price_rwf,
        total_rwf=total,
        terms=offer.note,
    )
    stock.apply(
        listing,
        StockKind.ORDER_RESERVED,
        -offer.quantity,
        user,
        order=order,
        note=f"Order #{order.pk}",
    )
    OrderEvent.objects.create(
        order=order, event=OrderEventType.CREATED, actor=user, to_status=OrderStatus.CONFIRMED
    )
    _close_offer(offer, OfferStatus.ACCEPTED, user)
    audit.info("order.created order=%s offer=%s total=%s by=%s", order.pk, offer.pk, total, user.pk)
    recipient = offer.proposed_by
    transaction.on_commit(
        lambda: notify(
            recipient,
            _("Offer accepted"),
            format_lazy(
                _("Your offer about “{title}” was accepted. Order #{id} is confirmed."),
                title=order.title,
                id=order.pk,
            ),
            f"/market/orders/{order.pk}",
        )
    )
    return order, True


@transaction.atomic
def decline_offer(offer: Offer, user) -> Offer:
    offer = _locked_offer(offer)
    if offer.status == OfferStatus.DECLINED:
        return offer
    if offer.proposed_by_id == user.pk:
        raise PermissionDenied(_("Withdraw your own offer instead."))
    if offer.status != OfferStatus.PENDING:
        raise _conflict(_("This offer is no longer open."))
    _close_offer(offer, OfferStatus.DECLINED, user)
    recipient, title = offer.proposed_by, offer.inquiry.listing.title
    transaction.on_commit(
        lambda: notify(
            recipient,
            _("Offer declined"),
            format_lazy(_("Your offer about “{title}” was declined."), title=title),
            f"/messages/{offer.inquiry_id}",
        )
    )
    return offer


@transaction.atomic
def withdraw_offer(offer: Offer, user) -> Offer:
    offer = _locked_offer(offer)
    if offer.status == OfferStatus.WITHDRAWN:
        return offer
    if offer.proposed_by_id != user.pk:
        raise PermissionDenied(_("Only the person who made the offer can withdraw it."))
    if offer.status != OfferStatus.PENDING:
        raise _conflict(_("This offer is no longer open."))
    _close_offer(offer, OfferStatus.WITHDRAWN, user)
    return offer


def withdraw_pending_on_close(inquiry: Inquiry, user) -> None:
    """Closing a conversation ends its open offer (called inside the close transaction)."""
    now = timezone.now()
    for offer in inquiry.offers.select_for_update().filter(status=OfferStatus.PENDING):
        offer.status = OfferStatus.WITHDRAWN
        offer.responded_by = user
        offer.responded_at = now
        offer.save(update_fields=["status", "responded_by", "responded_at"])


# --- Orders -----------------------------------------------------------------------------------
def order_role(order: Order, user) -> str:
    return "buyer" if order.buyer_id == user.pk else "seller"


def _locked_order(order: Order) -> Order:
    return (
        Order.objects.select_for_update().select_related("seller__user", "buyer").get(pk=order.pk)
    )


def _event(order: Order, event: str, user, before: str, note: str = "") -> None:
    OrderEvent.objects.create(
        order=order,
        event=event,
        actor=user,
        from_status=before,
        to_status=order.status,
        note=note[:500],
    )
    audit.info(
        "order.%s order=%s from=%s to=%s by=%s", event, order.pk, before, order.status, user.pk
    )


def _tell(order: Order, user, subject: str, line: str) -> None:
    recipient = order.seller.user if order_role(order, user) == "buyer" else order.buyer
    transaction.on_commit(lambda: notify(recipient, subject, line, f"/market/orders/{order.pk}"))


@transaction.atomic
def fulfil(order: Order, user) -> Order:
    order = _locked_order(order)
    if order_role(order, user) != "seller":
        raise PermissionDenied(_("Only the seller marks an order as handed over."))
    if order.status in (OrderStatus.FULFILLED, OrderStatus.COMPLETED):
        return order
    if order.status != OrderStatus.CONFIRMED:
        raise _conflict(_("A cancelled order cannot be handed over."))
    before = order.status
    order.status = OrderStatus.FULFILLED
    order.fulfilled_at = timezone.now()
    order.save(update_fields=["status", "fulfilled_at", "updated_at"])
    _event(order, OrderEventType.FULFILLED, user, before)
    _tell(
        order,
        user,
        _("Order handed over"),
        format_lazy(
            _("The seller marked order #{id} as handed over. Please confirm receipt."), id=order.pk
        ),
    )
    return order


@transaction.atomic
def complete(order: Order, user) -> Order:
    order = _locked_order(order)
    if order_role(order, user) != "buyer":
        raise PermissionDenied(_("Only the buyer confirms receipt."))
    if order.status == OrderStatus.COMPLETED:
        return order
    if order.status != OrderStatus.FULFILLED:
        raise _conflict(_("The seller has to mark the order as handed over first."))
    before = order.status
    order.status = OrderStatus.COMPLETED
    order.completed_at = timezone.now()
    order.save(update_fields=["status", "completed_at", "updated_at"])
    _event(order, OrderEventType.COMPLETED, user, before)
    _tell(
        order,
        user,
        _("Order completed"),
        format_lazy(_("The buyer confirmed receipt of order #{id}."), id=order.pk),
    )
    return order


@transaction.atomic
def cancel(order: Order, user, reason: str) -> Order:
    order = _locked_order(order)
    if order.status == OrderStatus.CANCELLED:
        return order
    if order.status != OrderStatus.CONFIRMED:
        raise _conflict(_("An order can only be cancelled before it is handed over."))
    if order.paid_offline_at is not None:
        raise _conflict(
            _(
                "This order is marked as paid. The seller must remove the payment mark "
                "(after refunding offline) before it can be cancelled."
            )
        )
    listing = stock.locked_listing(order.listing_id)
    before = order.status
    order.status = OrderStatus.CANCELLED
    order.cancelled_at = timezone.now()
    order.cancelled_by = user
    order.cancel_reason = reason
    order.save(
        update_fields=["status", "cancelled_at", "cancelled_by", "cancel_reason", "updated_at"]
    )
    try:
        with transaction.atomic():
            stock.apply(
                listing,
                StockKind.ORDER_RELEASED,
                order.quantity,
                user,
                order=order,
                note=f"Order #{order.pk} cancelled",
            )
    except IntegrityError:
        pass  # already released (unique per order and kind)
    _event(order, OrderEventType.CANCELLED, user, before, reason)
    _tell(
        order,
        user,
        _("Order cancelled"),
        format_lazy(_("Order #{id} (“{title}”) was cancelled."), id=order.pk, title=order.title),
    )
    return order


@transaction.atomic
def set_paid(order: Order, user, paid: bool) -> Order:
    order = _locked_order(order)
    if order_role(order, user) != "seller":
        raise PermissionDenied(_("Only the seller records that payment was received."))
    if paid == (order.paid_offline_at is not None):
        return order
    if order.status == OrderStatus.CANCELLED:
        raise _conflict(_("This order is cancelled."))
    order.paid_offline_at = timezone.now() if paid else None
    order.save(update_fields=["paid_offline_at", "updated_at"])
    event = OrderEventType.MARKED_PAID if paid else OrderEventType.UNMARKED_PAID
    _event(order, event, user, order.status)
    return order


# --- Finance (DEC-42) -------------------------------------------------------------------------
SALE_CATEGORY = {
    ListingCategory.CROP_PRODUCE: TransactionCategory.CROP_SALE,
    ListingCategory.LIVESTOCK: TransactionCategory.LIVESTOCK_SALE,
    ListingCategory.ANIMAL_PRODUCT: TransactionCategory.ANIMAL_PRODUCT_SALE,
}
PURCHASE_CATEGORY = {
    ListingCategory.LIVESTOCK: TransactionCategory.LIVESTOCK_PURCHASE,
    ListingCategory.SEEDS: TransactionCategory.SEEDS,
    ListingCategory.FERTILIZER: TransactionCategory.FERTILIZER,
    ListingCategory.PESTICIDE: TransactionCategory.PESTICIDES,
    ListingCategory.FEED: TransactionCategory.FEED,
    ListingCategory.VETERINARY: TransactionCategory.VETERINARY,
    ListingCategory.EQUIPMENT: TransactionCategory.EQUIPMENT,
}


def finance_values(order: Order, role: str) -> dict:
    if role == "seller":
        kind = TransactionKind.INCOME
        category = SALE_CATEGORY.get(order.category, TransactionCategory.OTHER_INCOME)
        verb = "Sold"
    else:
        kind = TransactionKind.EXPENSE
        category = PURCHASE_CATEGORY.get(order.category, TransactionCategory.OTHER_EXPENSE)
        verb = "Bought"
    quantity = stock._fmt(order.quantity)
    return {
        "kind": kind,
        "category": category,
        "amount_rwf": order.total_rwf,
        "date": timezone.localdate(order.completed_at),
        "description": f"Marketplace order #{order.pk}: {verb} {quantity} {order.unit} "
        f"{order.title}"[:255],
        "source": TransactionSource.MARKETPLACE,
    }


def _field(role: str) -> str:
    return f"{role}_transaction"


@transaction.atomic
def post_to_finance(order: Order, user, farm_id) -> FinancialTransaction:
    """Record the order in one of the user's farms. Idempotent per order and side."""
    membership = get_membership(user, farm_id)  # 404 if not a member
    require_role(membership, EDITORS, _("Only farm owners and managers can record finance."))
    order = _locked_order(order)
    if order.status != OrderStatus.COMPLETED:
        raise _conflict(_("Only completed orders can be recorded in farm finance."))
    role = order_role(order, user)
    field = _field(role)
    existing = getattr(order, field)
    if existing is not None:
        if existing.farm_id == membership.farm_id:
            return existing
        raise _conflict(_("This order is already recorded in another farm. Remove it there first."))
    txn = FinancialTransaction.objects.create(
        farm=membership.farm, created_by=user, **finance_values(order, role)
    )
    setattr(order, field, txn)
    order.save(update_fields=[field, "updated_at"])
    _event(order, OrderEventType.FINANCE_POSTED, user, order.status, f"{role} side")
    audit.info(
        "transaction.created farm=%s txn=%s source=marketplace order=%s amount=%s user=%s",
        txn.farm_id,
        txn.pk,
        order.pk,
        txn.amount_rwf,
        user.pk,
    )
    return txn


@transaction.atomic
def remove_from_finance(order: Order, user) -> Order:
    order = _locked_order(order)
    role = order_role(order, user)
    field = _field(role)
    txn = getattr(order, field)
    if txn is None:
        return order
    membership = get_membership(user, txn.farm_id)
    require_role(membership, EDITORS, _("Only farm owners and managers can change finance."))
    txn.voided_at = timezone.now()
    txn.voided_by = user
    txn.save(update_fields=["voided_at", "voided_by", "updated_at"])
    setattr(order, field, None)
    order.save(update_fields=[field, "updated_at"])
    _event(order, OrderEventType.FINANCE_REMOVED, user, order.status, f"{role} side")
    audit.info(
        "transaction.voided farm=%s txn=%s source=marketplace order=%s user=%s",
        txn.farm_id,
        txn.pk,
        order.pk,
        user.pk,
    )
    return order


def action_counts(user) -> dict:
    """Orders waiting for this user: sellers hand over, buyers confirm receipt."""
    return {
        "selling": Order.objects.filter(seller__user=user, status=OrderStatus.CONFIRMED).count(),
        "buying": Order.objects.filter(buyer=user, status=OrderStatus.FULFILLED).count(),
    }

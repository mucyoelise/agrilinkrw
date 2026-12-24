"""Commerce serializers. Orders are visible to their buyer and seller only; the seller sees the
buyer as "First L." (DEC-34) and never their email."""

from decimal import ROUND_HALF_UP, Decimal

from rest_framework import serializers

from apps.commerce.models import (
    Offer,
    OfferStatus,
    Order,
    OrderEvent,
    OrderStatus,
    StockKind,
    StockMovement,
)
from apps.commerce.services import order_role
from apps.marketplace.serializers import buyer_label

QTY = {"max_digits": 12, "decimal_places": 3}
MONEY = {"max_digits": 14, "decimal_places": 2}


class OfferInputSerializer(serializers.Serializer):
    quantity = serializers.DecimalField(**QTY, min_value=Decimal("0.001"))
    unit_price_rwf = serializers.DecimalField(**MONEY, min_value=Decimal("1"))
    note = serializers.CharField(
        max_length=500, required=False, allow_blank=True, default="", trim_whitespace=True
    )


class OfferSerializer(serializers.ModelSerializer):
    from_me = serializers.SerializerMethodField()
    proposed_by = serializers.SerializerMethodField()
    total_rwf = serializers.SerializerMethodField()
    can_respond = serializers.SerializerMethodField()
    order = serializers.SerializerMethodField()

    class Meta:
        model = Offer
        fields = [
            "id",
            "from_me",
            "proposed_by",
            "quantity",
            "unit_price_rwf",
            "total_rwf",
            "note",
            "status",
            "can_respond",
            "order",
            "created_at",
            "responded_at",
        ]

    def _user(self):
        return self.context["request"].user

    def get_from_me(self, offer) -> bool:
        return offer.proposed_by_id == self._user().pk

    def get_proposed_by(self, offer) -> str:
        return "seller" if offer.proposed_by_id == offer.inquiry.seller.user_id else "buyer"

    def get_total_rwf(self, offer) -> str:
        total = (offer.quantity * offer.unit_price_rwf).quantize(Decimal("0.01"), ROUND_HALF_UP)
        return f"{total:.2f}"

    def get_can_respond(self, offer) -> bool:
        return offer.status == OfferStatus.PENDING and not self.get_from_me(offer)

    def get_order(self, offer) -> int | None:
        if offer.status != OfferStatus.ACCEPTED:
            return None
        return getattr(getattr(offer, "order", None), "pk", None)


def _counterpart(order: Order, user) -> str:
    if order_role(order, user) == "buyer":
        return order.seller.shop_name
    return buyer_label(order.buyer)


class OrderSerializer(serializers.ModelSerializer):
    role = serializers.SerializerMethodField()
    counterpart = serializers.SerializerMethodField()
    paid_offline = serializers.SerializerMethodField()
    needs_action = serializers.SerializerMethodField()

    class Meta:
        model = Order
        fields = [
            "id",
            "role",
            "counterpart",
            "listing",
            "inquiry",
            "title",
            "category",
            "unit",
            "quantity",
            "unit_price_rwf",
            "total_rwf",
            "status",
            "paid_offline",
            "needs_action",
            "created_at",
            "updated_at",
        ]

    def _user(self):
        return self.context["request"].user

    def get_role(self, order) -> str:
        return order_role(order, self._user())

    def get_counterpart(self, order) -> str:
        return _counterpart(order, self._user())

    def get_paid_offline(self, order) -> bool:
        return order.paid_offline_at is not None

    def get_needs_action(self, order) -> bool:
        role = self.get_role(order)
        return (role == "seller" and order.status == OrderStatus.CONFIRMED) or (
            role == "buyer" and order.status == OrderStatus.FULFILLED
        )


class OrderEventSerializer(serializers.ModelSerializer):
    by = serializers.SerializerMethodField()

    class Meta:
        model = OrderEvent
        fields = ["id", "event", "by", "from_status", "to_status", "note", "created_at"]

    def get_by(self, event) -> str:
        order, user = self.context["order"], self.context["request"].user
        if event.actor_id == user.pk:
            return "me"
        return "seller" if event.actor_id == order.seller.user_id else "buyer"


class OrderDetailSerializer(OrderSerializer):
    events = serializers.SerializerMethodField()
    actions = serializers.SerializerMethodField()
    finance = serializers.SerializerMethodField()
    listing_district = serializers.SerializerMethodField()

    class Meta(OrderSerializer.Meta):
        fields = [
            *OrderSerializer.Meta.fields,
            "terms",
            "fulfilled_at",
            "completed_at",
            "cancelled_at",
            "cancel_reason",
            "paid_offline_at",
            "events",
            "actions",
            "finance",
            "listing_district",
        ]

    def get_listing_district(self, order) -> dict:
        """The listing's (public) district: the suggested pickup when arranging transport."""
        district = order.listing.district
        return {"id": district.pk, "name": district.name, "province": district.parent_id}

    def get_events(self, order) -> list[dict]:
        context = {**self.context, "order": order}
        return OrderEventSerializer(order.events.all(), many=True, context=context).data

    def get_actions(self, order) -> list[str]:
        """What the requesting user may do now (the API enforces the same rules)."""
        role, s = self.get_role(order), order.status
        actions = []
        if role == "seller" and s == OrderStatus.CONFIRMED:
            actions.append("fulfil")
        if role == "buyer" and s == OrderStatus.FULFILLED:
            actions.append("complete")
        if s == OrderStatus.CONFIRMED and order.paid_offline_at is None:
            actions.append("cancel")
        if role == "seller" and s != OrderStatus.CANCELLED:
            actions.append("unmark_paid" if order.paid_offline_at else "mark_paid")
        if s == OrderStatus.COMPLETED:
            actions.append("finance")
        return actions

    def get_finance(self, order) -> dict | None:
        """The requesting user's own linked Finance entry; the other side's is never shown."""
        txn = getattr(order, f"{self.get_role(order)}_transaction")
        if txn is None:
            return None
        return {
            "farm_id": txn.farm_id,
            "farm_name": txn.farm.name,
            "transaction_id": txn.pk,
            "kind": txn.kind,
            "category": txn.category,
            "amount_rwf": f"{txn.amount_rwf:.2f}",
            "date": txn.date.isoformat(),
        }


class CancelSerializer(serializers.Serializer):
    reason = serializers.CharField(min_length=3, max_length=500, trim_whitespace=True)


class PaidSerializer(serializers.Serializer):
    paid = serializers.BooleanField()


class FinancePostSerializer(serializers.Serializer):
    farm = serializers.IntegerField(min_value=1)


class StockMovementSerializer(serializers.ModelSerializer):
    order = serializers.PrimaryKeyRelatedField(read_only=True)

    class Meta:
        model = StockMovement
        fields = ["id", "kind", "quantity_change", "balance_after", "order", "note", "created_at"]


class StockInputSerializer(serializers.Serializer):
    kind = serializers.ChoiceField(choices=[StockKind.RESTOCK, StockKind.ADJUSTMENT])
    quantity_change = serializers.DecimalField(**QTY)
    note = serializers.CharField(max_length=200, required=False, allow_blank=True, default="")

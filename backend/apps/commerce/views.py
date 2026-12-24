"""Commerce endpoints under ``/api/v1/marketplace/`` (Phase 5).

Offers and orders are visible to the two parties of their inquiry only; anyone else gets 404.
State changes are POST actions with explicit rules (services.py): a change that already
happened returns 200 with the current state, a change the state does not allow returns 409.
Stock history belongs to the listing's seller. No payment is ever processed (DEC-08).
"""

from django.db.models import Q
from django.http import Http404
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response

from apps.commerce import services, stock
from apps.commerce.models import Offer, Order, OrderStatus, StockMovement
from apps.commerce.serializers import (
    CancelSerializer,
    FinancePostSerializer,
    OfferInputSerializer,
    OrderDetailSerializer,
    OrderSerializer,
    PaidSerializer,
    StockInputSerializer,
    StockMovementSerializer,
)
from apps.farms.scoped import choice_param
from apps.marketplace.models import Listing
from apps.marketplace.serializers import InquiryDetailSerializer
from apps.marketplace.services import participant_inquiries, require_confirmed_email, seller_of
from apps.marketplace.views import MarketView


def _participant_offer(user, offer_id) -> Offer:
    offer = (
        Offer.objects.filter(pk=offer_id)
        .filter(Q(inquiry__buyer=user) | Q(inquiry__seller__user=user))
        .select_related("inquiry__seller")
        .first()
    )
    if offer is None:
        raise Http404
    return offer


def _inquiry_response(view, inquiry_id, code=status.HTTP_200_OK) -> Response:
    inquiry = (
        participant_inquiries(view.request.user)
        .select_related("listing", "seller", "buyer")
        .get(pk=inquiry_id)
    )
    return Response(
        InquiryDetailSerializer(inquiry, context=view.get_serializer_context()).data, status=code
    )


class MakeOfferView(MarketView):
    permission_classes = [IsAuthenticated]
    serializer_class = OfferInputSerializer
    throttle_scope = "orders"

    @extend_schema(
        summary="Propose quantity and unit price in an inquiry (buyer or seller)",
        description="An open offer from the other side becomes 'countered'; your own earlier "
        "open offer is withdrawn.",
        responses=InquiryDetailSerializer,
    )
    def post(self, request: Request, inquiry_id: int) -> Response:
        require_confirmed_email(request.user)
        inquiry = participant_inquiries(request.user).filter(pk=inquiry_id).first()
        if inquiry is None:
            raise Http404
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        services.make_offer(
            inquiry, request.user, data["quantity"], data["unit_price_rwf"], data["note"]
        )
        return _inquiry_response(self, inquiry_id, status.HTTP_201_CREATED)


class AcceptOfferView(MarketView):
    permission_classes = [IsAuthenticated]
    serializer_class = None
    throttle_scope = "orders"

    @extend_schema(
        summary="Accept the other party's offer: creates a confirmed order and reserves stock",
        description="Repeating the request returns the same order (200).",
        request=None,
        responses={201: OrderDetailSerializer, 200: OrderDetailSerializer},
    )
    def post(self, request: Request, offer_id: int) -> Response:
        require_confirmed_email(request.user)
        offer = _participant_offer(request.user, offer_id)
        # "created" is decided under the row lock, so parallel repeats get 200, not 201.
        order, created = services.accept_offer(offer, request.user)
        return Response(
            OrderDetailSerializer(order, context=self.get_serializer_context()).data,
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )


class DeclineOfferView(MarketView):
    permission_classes = [IsAuthenticated]
    serializer_class = None
    throttle_scope = "orders"

    @extend_schema(
        summary="Decline the other party's offer", request=None, responses=InquiryDetailSerializer
    )
    def post(self, request: Request, offer_id: int) -> Response:
        offer = _participant_offer(request.user, offer_id)
        services.decline_offer(offer, request.user)
        return _inquiry_response(self, offer.inquiry_id)


class WithdrawOfferView(MarketView):
    permission_classes = [IsAuthenticated]
    serializer_class = None
    throttle_scope = "orders"

    @extend_schema(
        summary="Withdraw my open offer", request=None, responses=InquiryDetailSerializer
    )
    def post(self, request: Request, offer_id: int) -> Response:
        offer = _participant_offer(request.user, offer_id)
        services.withdraw_offer(offer, request.user)
        return _inquiry_response(self, offer.inquiry_id)


# --- Orders -----------------------------------------------------------------------------------
class OrderQuerysetMixin:
    def get_queryset(self):
        user = self.request.user
        return Order.objects.filter(Q(buyer=user) | Q(seller__user=user)).select_related(
            "seller__user",
            "buyer",
            "listing__district",
            "seller_transaction__farm",
            "buyer_transaction__farm",
        )

    def _order(self, order_id) -> Order:
        order = self.get_queryset().filter(pk=order_id).first()
        if order is None:
            raise Http404  # not a party to this order, or it does not exist
        return order

    def detail(self, order_id, code=status.HTTP_200_OK) -> Response:
        order = self._order(order_id)
        return Response(
            OrderDetailSerializer(order, context=self.get_serializer_context()).data, status=code
        )


class OrderListView(OrderQuerysetMixin, MarketView):
    permission_classes = [IsAuthenticated]
    serializer_class = OrderSerializer

    @extend_schema(
        summary="My orders, as buyer or seller",
        parameters=[
            OpenApiParameter("role", OpenApiTypes.STR, enum=["buying", "selling"]),
            OpenApiParameter("status", OpenApiTypes.STR, enum=OrderStatus.values),
        ],
        responses=OrderSerializer(many=True),
    )
    def get(self, request: Request) -> Response:
        qs = self.get_queryset()
        role = choice_param(request, "role", ["buying", "selling"])
        if role == "buying":
            qs = qs.filter(buyer=request.user)
        elif role == "selling":
            qs = qs.filter(seller__user=request.user)
        if value := choice_param(request, "status", OrderStatus.values):
            qs = qs.filter(status=value)
        return self.paginated(qs.order_by("-created_at", "-id"), OrderSerializer)


class OrderDetailView(OrderQuerysetMixin, MarketView):
    permission_classes = [IsAuthenticated]
    serializer_class = OrderDetailSerializer

    @extend_schema(summary="An order with its history (buyer and seller only)")
    def get(self, request: Request, order_id: int) -> Response:
        return self.detail(order_id)


class _OrderAction(OrderQuerysetMixin, MarketView):
    permission_classes = [IsAuthenticated]
    throttle_scope = "orders"
    serializer_class = None


class OrderFulfilView(_OrderAction):
    @extend_schema(
        summary="Seller: mark the order as handed over",
        request=None,
        responses=OrderDetailSerializer,
    )
    def post(self, request: Request, order_id: int) -> Response:
        services.fulfil(self._order(order_id), request.user)
        return self.detail(order_id)


class OrderCompleteView(_OrderAction):
    @extend_schema(
        summary="Buyer: confirm receipt (completes the order)",
        request=None,
        responses=OrderDetailSerializer,
    )
    def post(self, request: Request, order_id: int) -> Response:
        services.complete(self._order(order_id), request.user)
        return self.detail(order_id)


class OrderCancelView(_OrderAction):
    serializer_class = CancelSerializer

    @extend_schema(
        summary="Cancel a confirmed order (either party; releases the reserved stock)",
        responses=OrderDetailSerializer,
    )
    def post(self, request: Request, order_id: int) -> Response:
        order = self._order(order_id)
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        services.cancel(order, request.user, serializer.validated_data["reason"])
        return self.detail(order_id)


class OrderPaidView(_OrderAction):
    serializer_class = PaidSerializer

    @extend_schema(
        summary="Seller: mark that payment was received offline (or remove the mark)",
        description="AgriLink does not process payments; this is only a record.",
        responses=OrderDetailSerializer,
    )
    def post(self, request: Request, order_id: int) -> Response:
        order = self._order(order_id)
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        services.set_paid(order, request.user, serializer.validated_data["paid"])
        return self.detail(order_id)


class OrderFinanceView(_OrderAction):
    serializer_class = FinancePostSerializer

    @extend_schema(
        summary="Record a completed order in one of my farms' finance (owner/manager)",
        description="Sellers get an income entry, buyers an expense. One entry per order and "
        "side: repeating the request with the same farm returns it unchanged.",
        responses=OrderDetailSerializer,
    )
    def post(self, request: Request, order_id: int) -> Response:
        order = self._order(order_id)
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        services.post_to_finance(order, request.user, serializer.validated_data["farm"])
        return self.detail(order_id)

    @extend_schema(
        summary="Remove my linked Finance entry for this order (voids it)",
        request=None,
        responses=OrderDetailSerializer,
    )
    def delete(self, request: Request, order_id: int) -> Response:
        services.remove_from_finance(self._order(order_id), request.user)
        return self.detail(order_id)


# --- Stock ------------------------------------------------------------------------------------
class ListingStockView(MarketView):
    permission_classes = [IsAuthenticated]
    serializer_class = StockInputSerializer
    throttle_scope = "listing_writes"

    def _listing(self, listing_id) -> Listing:
        listing = Listing.objects.filter(pk=listing_id, seller__user=self.request.user).first()
        if listing is None:
            raise Http404
        return listing

    @extend_schema(
        summary="Stock history of one of my listings",
        responses=StockMovementSerializer(many=True),
    )
    def get(self, request: Request, listing_id: int) -> Response:
        listing = self._listing(listing_id)
        qs = StockMovement.objects.filter(listing=listing).order_by("-created_at", "-id")
        return self.paginated(qs, StockMovementSerializer)

    @extend_schema(
        summary="Record a restock or an adjustment on one of my listings",
        responses=StockMovementSerializer,
    )
    def post(self, request: Request, listing_id: int) -> Response:
        seller_of(request.user)  # suspended shops cannot change stock
        listing = self._listing(listing_id)
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        stock.record_manual(
            listing.pk, data["kind"], data["quantity_change"], request.user, data["note"]
        )
        movement = StockMovement.objects.filter(listing=listing).order_by("-id").first()
        return Response(StockMovementSerializer(movement).data, status=status.HTTP_201_CREATED)

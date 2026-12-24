"""Transport endpoints under ``/api/v1/transport/`` (Phase 6a).

Public: the provider directory (explicit projection, no contact details). Signed in: my
provider profile; requests visible only to the requester and the provider (others → 404).
State changes are POST actions; invalid ones return 409. No GPS or live tracking.
"""

from django.db.models import Q
from django.http import Http404
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema, inline_serializer
from rest_framework import serializers, status
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response

from apps.accounts.roles import require_transport_role
from apps.farms.scoped import choice_param, int_param
from apps.marketplace.services import require_confirmed_email
from apps.marketplace.views import MarketView
from apps.transport import services
from apps.transport.models import RequestStatus, TransportProvider, VehicleType
from apps.transport.serializers import (
    FinanceFarmSerializer,
    MyProviderSerializer,
    ProviderDashboardSerializer,
    PublicProviderSerializer,
    QuoteSerializer,
    ReasonSerializer,
    RequestDetailSerializer,
    RequestInputSerializer,
    RequestSerializer,
)

PROVIDER_RELATED = ("base_district",)


class ProviderDirectoryView(MarketView):
    permission_classes = [AllowAny]
    serializer_class = PublicProviderSerializer

    @extend_schema(
        summary="Transport providers (public)",
        parameters=[
            OpenApiParameter("district", OpenApiTypes.INT, description="Serves this district"),
            OpenApiParameter("vehicle", OpenApiTypes.STR, enum=VehicleType.values),
            OpenApiParameter("q", OpenApiTypes.STR, description="Words in name or description"),
        ],
        responses=PublicProviderSerializer(many=True),
    )
    def get(self, request: Request) -> Response:
        qs = (
            services.public_providers()
            .select_related(*PROVIDER_RELATED)
            .prefetch_related("service_districts")
        )
        if (district := int_param(request, "district")) is not None:
            # Subquery, so the join can't multiply rows of the job count.
            served = TransportProvider.objects.filter(service_districts=district)
            qs = qs.filter(pk__in=served.values("pk"))
        if vehicle := choice_param(request, "vehicle", VehicleType.values):
            qs = qs.filter(vehicle_types__contains=[vehicle])
        if q := request.query_params.get("q", "").strip()[:100]:
            for word in q.split()[:5]:
                qs = qs.filter(Q(business_name__icontains=word) | Q(description__icontains=word))
        return self.paginated(
            qs.order_by("-accepting_requests", "business_name", "id"), PublicProviderSerializer
        )


class ProviderPublicView(MarketView):
    permission_classes = [AllowAny]
    serializer_class = PublicProviderSerializer

    @extend_schema(summary="A transport provider's public page")
    def get(self, request: Request, provider_id: int) -> Response:
        provider = (
            services.public_providers()
            .select_related(*PROVIDER_RELATED)
            .prefetch_related("service_districts")
            .filter(pk=provider_id)
            .first()
        )
        if provider is None:
            raise Http404
        return Response(PublicProviderSerializer(provider).data)


class MyProviderView(MarketView):
    permission_classes = [IsAuthenticated]
    serializer_class = MyProviderSerializer
    throttle_scope = "listing_writes"

    def _provider(self) -> TransportProvider:
        provider = services.provider_of(self.request.user)
        if provider is None:
            raise Http404
        return provider

    @extend_schema(summary="My transport provider profile (404 if none yet)")
    def get(self, request: Request) -> Response:
        return Response(self.get_serializer(self._provider()).data)

    @extend_schema(summary="Create my transport profile (Transport company role, confirmed email)")
    def post(self, request: Request) -> Response:
        require_confirmed_email(request.user)
        if services.provider_of(request.user) is not None:
            raise ValidationError({"detail": "You already have a transport profile."})
        require_transport_role(request.user)
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        provider = serializer.save(user=request.user)
        return Response(self.get_serializer(provider).data, status=status.HTTP_201_CREATED)

    @extend_schema(summary="Update my transport provider profile")
    def patch(self, request: Request) -> Response:
        provider = self._provider()
        if provider.suspended_at is not None:
            raise PermissionDenied(services.PROVIDER_SUSPENDED)
        serializer = self.get_serializer(provider, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)


class CreateRequestView(MarketView):
    permission_classes = [IsAuthenticated]
    serializer_class = RequestInputSerializer
    throttle_scope = "orders"

    @extend_schema(
        summary="Send a transport request to a provider (confirmed email required)",
        responses=RequestDetailSerializer,
    )
    def post(self, request: Request, provider_id: int) -> Response:
        require_confirmed_email(request.user)
        provider = services.public_providers().filter(pk=provider_id).first()
        if provider is None:
            raise Http404
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        req = services.create_request(provider, request.user, serializer.validated_data)
        return _detail(self, req.pk, status.HTTP_201_CREATED)


def _party_queryset(user):
    return services.party_requests(user).select_related(
        "provider__user",
        "requester",
        "pickup_district",
        "dropoff_district",
        "order__seller",
        "requester_transaction__farm",
        "provider_transaction__farm",
    )


def _request(view, request_id):
    req = _party_queryset(view.request.user).filter(pk=request_id).first()
    if req is None:
        raise Http404  # not a party, or does not exist
    return req


def _detail(view, request_id, code=status.HTTP_200_OK) -> Response:
    req = _request(view, request_id)
    return Response(
        RequestDetailSerializer(req, context=view.get_serializer_context()).data, status=code
    )


class RequestListView(MarketView):
    permission_classes = [IsAuthenticated]
    serializer_class = RequestSerializer

    @extend_schema(
        summary="My transport requests (as requester) or jobs (as provider)",
        parameters=[
            OpenApiParameter("role", OpenApiTypes.STR, enum=["requester", "provider"]),
            OpenApiParameter("status", OpenApiTypes.STR, enum=RequestStatus.values),
            OpenApiParameter(
                "order", OpenApiTypes.INT, description="Requests I sent for this marketplace order"
            ),
        ],
        responses=RequestSerializer(many=True),
    )
    def get(self, request: Request) -> Response:
        qs = _party_queryset(request.user)
        role = choice_param(request, "role", ["requester", "provider"])
        if role == "requester":
            qs = qs.filter(requester=request.user)
        elif role == "provider":
            qs = qs.filter(provider__user=request.user)
        if value := choice_param(request, "status", RequestStatus.values):
            qs = qs.filter(status=value)
        if (order := int_param(request, "order")) is not None:
            # Requester side only: a provider must not learn which order a job belongs to.
            qs = qs.filter(order=order, requester=request.user)
        return self.paginated(qs.order_by("-created_at", "-id"), RequestSerializer)


class MyDashboardView(MarketView):
    permission_classes = [IsAuthenticated]
    serializer_class = ProviderDashboardSerializer

    @extend_schema(summary="My transport business overview (404 without a profile)")
    def get(self, request: Request) -> Response:
        provider = services.provider_of(request.user)
        if provider is None:
            raise Http404
        to_do = (
            _party_queryset(request.user)
            .filter(provider=provider, status__in=services.PROVIDER_TO_DO)
            .order_by("preferred_date", "id")[:10]
        )
        data = {**services.provider_overview(provider), "provider": provider, "to_do": to_do}
        return Response(self.get_serializer(data).data)


class RequestDetailView(MarketView):
    permission_classes = [IsAuthenticated]
    serializer_class = RequestDetailSerializer

    @extend_schema(summary="A transport request with its history (parties only)")
    def get(self, request: Request, request_id: int) -> Response:
        return _detail(self, request_id)


class _Action(MarketView):
    permission_classes = [IsAuthenticated]
    throttle_scope = "orders"
    serializer_class = None


class QuoteView(_Action):
    serializer_class = QuoteSerializer

    @extend_schema(summary="Provider: send or change a quote", responses=RequestDetailSerializer)
    def post(self, request: Request, request_id: int) -> Response:
        req = _request(self, request_id)
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        services.quote(req, request.user, data["price_rwf"], data["note"].strip())
        return _detail(self, request_id)


class DeclineView(_Action):
    serializer_class = ReasonSerializer

    @extend_schema(summary="Provider: decline a request", responses=RequestDetailSerializer)
    def post(self, request: Request, request_id: int) -> Response:
        req = _request(self, request_id)
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        services.decline(req, request.user, serializer.validated_data["reason"])
        return _detail(self, request_id)


class AcceptView(_Action):
    @extend_schema(
        summary="Requester: accept the quote (schedules the job)",
        request=None,
        responses=RequestDetailSerializer,
    )
    def post(self, request: Request, request_id: int) -> Response:
        services.accept_quote(_request(self, request_id), request.user)
        return _detail(self, request_id)


class PickupView(_Action):
    @extend_schema(
        summary="Provider: record that the load was picked up",
        request=None,
        responses=RequestDetailSerializer,
    )
    def post(self, request: Request, request_id: int) -> Response:
        services.mark_picked_up(_request(self, request_id), request.user)
        return _detail(self, request_id)


class DeliverView(_Action):
    @extend_schema(
        summary="Provider: record that the load was delivered",
        request=None,
        responses=RequestDetailSerializer,
    )
    def post(self, request: Request, request_id: int) -> Response:
        services.mark_delivered(_request(self, request_id), request.user)
        return _detail(self, request_id)


class CancelView(_Action):
    serializer_class = ReasonSerializer

    @extend_schema(
        summary="Cancel before pickup (requester any time; provider once scheduled)",
        responses=RequestDetailSerializer,
    )
    def post(self, request: Request, request_id: int) -> Response:
        req = _request(self, request_id)
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        services.cancel(req, request.user, serializer.validated_data["reason"])
        return _detail(self, request_id)


class FinanceView(_Action):
    serializer_class = FinanceFarmSerializer

    @extend_schema(
        summary="Record a delivered job in one of my farms' finance (owner/manager)",
        description="Requester: transport expense. Provider: service income. One entry per "
        "request and side; repeating with the same farm returns it unchanged.",
        responses=RequestDetailSerializer,
    )
    def post(self, request: Request, request_id: int) -> Response:
        req = _request(self, request_id)
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        services.post_to_finance(req, request.user, serializer.validated_data["farm"])
        return _detail(self, request_id)

    @extend_schema(
        summary="Remove my linked Finance entry (voids it)",
        request=None,
        responses=RequestDetailSerializer,
    )
    def delete(self, request: Request, request_id: int) -> Response:
        services.remove_from_finance(_request(self, request_id), request.user)
        return _detail(self, request_id)


class TransportNotificationsView(MarketView):
    permission_classes = [IsAuthenticated]
    serializer_class = None

    @extend_schema(
        summary="Transport requests waiting for the signed-in user",
        responses=inline_serializer(
            "TransportNotifications",
            fields={
                "provider": serializers.IntegerField(),
                "requester": serializers.IntegerField(),
                "total": serializers.IntegerField(),
            },
        ),
    )
    def get(self, request: Request) -> Response:
        return Response(services.action_counts(request.user))

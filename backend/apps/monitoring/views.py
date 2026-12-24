from django.db.models import Q
from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.generics import ListAPIView
from rest_framework.permissions import BasePermission
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts import emails
from apps.accounts.serializers import DetailSerializer
from apps.monitoring import services
from apps.monitoring.serializers import (
    AccountFilterSerializer,
    AdminAccountSerializer,
    AdminFarmSerializer,
    FarmFilterSerializer,
    MonitoringOverviewSerializer,
    MonitoringReportSerializer,
    RegistrationDecisionSerializer,
)


class IsSystemAdmin(BasePermission):
    """Superusers only. Community moderators (``is_staff``) don't see accounts or farms."""

    def has_permission(self, request: Request, view: APIView) -> bool:
        user = request.user
        return bool(user and user.is_authenticated and user.is_superuser)


class MonitoringOverviewView(APIView):
    permission_classes = [IsSystemAdmin]

    @extend_schema(
        summary="Platform overview (system admin)", responses=MonitoringOverviewSerializer
    )
    def get(self, request: Request) -> Response:
        return Response(MonitoringOverviewSerializer(services.overview()).data)


class MonitoringReportView(APIView):
    permission_classes = [IsSystemAdmin]

    @extend_schema(
        summary="Farms, livestock and crops report (system admin)",
        responses=MonitoringReportSerializer,
    )
    def get(self, request: Request) -> Response:
        return Response(MonitoringReportSerializer(services.report()).data)


class AccountListView(ListAPIView):
    permission_classes = [IsSystemAdmin]
    serializer_class = AdminAccountSerializer

    @extend_schema(
        summary="Registered accounts (system admin)", parameters=[AccountFilterSerializer]
    )
    def get(self, request: Request, *args, **kwargs) -> Response:
        return super().get(request, *args, **kwargs)

    def get_queryset(self):
        filters = AccountFilterSerializer(data=self.request.query_params)
        filters.is_valid(raise_exception=True)
        data = filters.validated_data
        queryset = services.accounts()
        if data.get("status"):
            queryset = queryset.filter(approval_status=data["status"])
        if data.get("role"):
            queryset = queryset.filter(platform_roles__role=data["role"])
        if data.get("email_verified") is not None:
            queryset = queryset.filter(email_verified_at__isnull=not data["email_verified"])
        for word in data.get("q", "").split()[:5]:
            queryset = queryset.filter(
                Q(first_name__icontains=word)
                | Q(last_name__icontains=word)
                | Q(email__icontains=word)
                | Q(phone_number__icontains=word)
            )
        return queryset


class RegistrationDecisionView(APIView):
    permission_classes = [IsSystemAdmin]

    @extend_schema(
        summary="Approve or reject a registration (system admin)",
        request=RegistrationDecisionSerializer,
        responses=DetailSerializer,
    )
    def post(self, request: Request, user_id: int) -> Response:
        serializer = RegistrationDecisionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        approve = serializer.validated_data["decision"] == "approve"
        user = services.decide_registration(user_id, approve, request.user)
        if user is None:
            return Response(
                {"detail": "This registration was already decided or does not exist."},
                status=status.HTTP_409_CONFLICT,
            )
        # A failed email is logged by apps.core.emails; the decision itself stands.
        if approve:
            emails.send_approval_email(user)
        else:
            emails.send_rejection_email(user)
        return Response({"detail": "Account approved." if approve else "Registration rejected."})


class FarmListView(ListAPIView):
    permission_classes = [IsSystemAdmin]
    serializer_class = AdminFarmSerializer

    @extend_schema(summary="Registered farms (system admin)", parameters=[FarmFilterSerializer])
    def get(self, request: Request, *args, **kwargs) -> Response:
        return super().get(request, *args, **kwargs)

    def get_queryset(self):
        filters = FarmFilterSerializer(data=self.request.query_params)
        filters.is_valid(raise_exception=True)
        data = filters.validated_data
        queryset = services.farms()
        if data.get("farm_type"):
            queryset = queryset.filter(farm_type=data["farm_type"])
        for word in data.get("q", "").split()[:5]:
            queryset = queryset.filter(
                Q(name__icontains=word)
                | Q(district__name__icontains=word)
                | Q(district__parent__name__icontains=word)
            )
        return queryset

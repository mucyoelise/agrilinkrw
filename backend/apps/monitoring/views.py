from django.core.exceptions import ObjectDoesNotExist
from django.db.models import Q
from django.utils.translation import gettext_lazy as _
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import status
from rest_framework.exceptions import NotFound
from rest_framework.generics import GenericAPIView, ListAPIView
from rest_framework.permissions import BasePermission
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts import emails, roles
from apps.accounts.models import ApprovalStatus, RoleRequest
from apps.accounts.serializers import DetailSerializer
from apps.cooperatives import services as cooperatives
from apps.cooperatives.emails import send_decision_email
from apps.monitoring import reviews, services
from apps.monitoring.serializers import (
    REVIEW_KINDS,
    AccountFilterSerializer,
    AdminAccountSerializer,
    AdminCooperativeSerializer,
    AdminFarmSerializer,
    AdminRoleRequestSerializer,
    CooperativeFilterSerializer,
    CooperativeSuspensionSerializer,
    DecisionWithNoteSerializer,
    FarmFilterSerializer,
    MonitoringOverviewSerializer,
    MonitoringReportSerializer,
    RegistrationDecisionSerializer,
    ReviewActionSerializer,
    ReviewFilterSerializer,
    ReviewItemSerializer,
    RoleRequestFilterSerializer,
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
                {"detail": _("This registration was already decided or does not exist.")},
                status=status.HTTP_409_CONFLICT,
            )
        # A failed email is logged by apps.core.emails; the decision itself stands.
        if approve:
            emails.send_approval_email(user)
        else:
            emails.send_rejection_email(user)
        return Response(
            {"detail": _("Account approved.") if approve else _("Registration rejected.")}
        )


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


class ReviewListView(GenericAPIView):
    permission_classes = [IsSystemAdmin]
    serializer_class = ReviewItemSerializer

    @extend_schema(
        summary="Shops and transport companies to review, or reviewed (system admin)",
        parameters=[ReviewFilterSerializer],
        responses=ReviewItemSerializer(many=True),
    )
    def get(self, request: Request) -> Response:
        filters = ReviewFilterSerializer(data=request.query_params)
        filters.is_valid(raise_exception=True)
        data = filters.validated_data
        rows = reviews.review_rows(
            data["status"], data.get("kind", ""), data.get("q", "").split()[:5]
        )
        page = reviews.load(self.paginate_queryset(rows))
        return self.get_paginated_response(self.get_serializer(page, many=True).data)


class ReviewDecisionView(APIView):
    permission_classes = [IsSystemAdmin]

    @extend_schema(
        summary="Give or remove the review badge (system admin)",
        parameters=[OpenApiParameter("kind", str, OpenApiParameter.PATH, enum=REVIEW_KINDS)],
        request=ReviewActionSerializer,
        responses=DetailSerializer,
    )
    def post(self, request: Request, kind: str, profile_id: int) -> Response:
        if kind not in reviews.KINDS:
            raise NotFound
        serializer = ReviewActionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        approve = serializer.validated_data["decision"] == "approve"
        try:
            changed = reviews.decide(
                kind, profile_id, approve, request.user, serializer.validated_data["note"]
            )
        except ObjectDoesNotExist:
            raise NotFound from None
        if not changed:
            detail = _("It already has the badge.") if approve else _("It has no badge to remove.")
            return Response({"detail": detail}, status=status.HTTP_409_CONFLICT)
        return Response({"detail": _("Badge given.") if approve else _("Badge removed.")})


class CooperativeListView(ListAPIView):
    permission_classes = [IsSystemAdmin]
    serializer_class = AdminCooperativeSerializer

    @extend_schema(
        summary="Cooperatives and applications (system admin)",
        parameters=[CooperativeFilterSerializer],
    )
    def get(self, request: Request, *args, **kwargs) -> Response:
        return super().get(request, *args, **kwargs)

    def get_queryset(self):
        filters = CooperativeFilterSerializer(data=self.request.query_params)
        filters.is_valid(raise_exception=True)
        data = filters.validated_data
        queryset = services.cooperatives()
        if data.get("status"):
            queryset = queryset.filter(status=data["status"])
        if data["suspended"] is not None:
            queryset = queryset.filter(suspended_at__isnull=not data["suspended"])
        for word in data.get("q", "").split()[:5]:
            queryset = queryset.filter(
                Q(name__icontains=word)
                | Q(registration_number__icontains=word)
                | Q(district__name__icontains=word)
                | Q(district__parent__name__icontains=word)
            )
        return queryset.order_by("-created_at", "-pk")


class CooperativeDecisionView(APIView):
    permission_classes = [IsSystemAdmin]

    @extend_schema(
        summary="Approve or reject a cooperative (system admin)",
        description="Approval makes the applicant its manager. The applicant is emailed.",
        request=DecisionWithNoteSerializer,
        responses=DetailSerializer,
    )
    def post(self, request: Request, cooperative_id: int) -> Response:
        serializer = DecisionWithNoteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        approve = serializer.validated_data["decision"] == "approve"
        cooperative = cooperatives.decide_application(
            cooperative_id, approve, request.user, serializer.validated_data["note"]
        )
        if cooperative is None:
            return Response(
                {"detail": _("This application was already decided or does not exist.")},
                status=status.HTTP_409_CONFLICT,
            )
        # A failed email is logged by apps.core.emails; the decision itself stands.
        send_decision_email(cooperative)
        return Response(
            {"detail": _("Cooperative approved.") if approve else _("Cooperative rejected.")}
        )


class CooperativeSuspensionView(APIView):
    permission_classes = [IsSystemAdmin]

    @extend_schema(
        summary="Suspend an approved cooperative or lift its suspension (system admin)",
        request=CooperativeSuspensionSerializer,
        responses=DetailSerializer,
    )
    def post(self, request: Request, cooperative_id: int) -> Response:
        serializer = CooperativeSuspensionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        suspended = serializer.validated_data["suspended"]
        if not cooperatives.set_suspended(cooperative_id, suspended, request.user):
            detail = (
                _("This cooperative is already suspended.")
                if suspended
                else _("This cooperative is not suspended.")
            )
            return Response({"detail": detail}, status=status.HTTP_409_CONFLICT)
        return Response({"detail": _("Suspended.") if suspended else _("Suspension lifted.")})


class RoleRequestListView(ListAPIView):
    permission_classes = [IsSystemAdmin]
    serializer_class = AdminRoleRequestSerializer

    @extend_schema(
        summary="People asking for another role (system admin)",
        parameters=[RoleRequestFilterSerializer],
    )
    def get(self, request: Request, *args, **kwargs) -> Response:
        return super().get(request, *args, **kwargs)

    def get_queryset(self):
        filters = RoleRequestFilterSerializer(data=self.request.query_params)
        filters.is_valid(raise_exception=True)
        queryset = RoleRequest.objects.select_related("user", "decided_by").prefetch_related(
            "user__platform_roles"
        )
        if wanted := filters.validated_data.get("status"):
            queryset = queryset.filter(status=wanted)
        if wanted == ApprovalStatus.PENDING:
            return queryset.order_by("created_at", "pk")  # longest waiting first
        return queryset.order_by("-created_at", "-pk")


class RoleRequestDecisionView(APIView):
    permission_classes = [IsSystemAdmin]

    @extend_schema(
        summary="Approve or reject a role request (system admin)",
        description="Approval adds the role and keeps the others. The person is emailed.",
        request=DecisionWithNoteSerializer,
        responses=DetailSerializer,
    )
    def post(self, request: Request, request_id: int) -> Response:
        serializer = DecisionWithNoteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        approve = serializer.validated_data["decision"] == "approve"
        decided = roles.decide_request(
            request_id, approve, request.user, serializer.validated_data["note"]
        )
        if decided is None:
            return Response(
                {"detail": _("This request was already decided or does not exist.")},
                status=status.HTTP_409_CONFLICT,
            )
        # A failed email is logged by apps.core.emails; the decision itself stands.
        emails.send_role_decision_email(decided)
        return Response({"detail": _("Role added.") if approve else _("Request rejected.")})

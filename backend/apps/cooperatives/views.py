"""Cooperative endpoints under ``/api/v1/cooperatives/`` (DEC-65).

Signed-in people search approved cooperatives, ask to join and apply to register one. Members read
their cooperative. ``manage/`` is for its managers. Access is resolved in ``services``.
"""

from django.db import IntegrityError, transaction
from django.db.models import Count, Q
from django.http import Http404
from django.utils import timezone
from django.utils.translation import gettext_lazy as _
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema, inline_serializer
from rest_framework import serializers, status
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response

from apps.accounts.serializers import DetailSerializer
from apps.cooperatives import services
from apps.cooperatives.models import (
    OPEN_MEMBERSHIPS,
    Announcement,
    CollectionCentre,
    Cooperative,
    CooperativeMembership,
    CooperativeStatus,
    MemberRole,
    MembershipStatus,
)
from apps.cooperatives.serializers import (
    AnnouncementSerializer,
    ApplicationInputSerializer,
    CentreSerializer,
    CooperativeDetailSerializer,
    CooperativeProfileSerializer,
    CooperativeSerializer,
    JoinSerializer,
    MemberSerializer,
    MyCooperativesSerializer,
    RequestDecisionSerializer,
    RoleSerializer,
)
from apps.farms.scoped import choice_param, int_param
from apps.marketplace.views import MarketView


class CoopView(MarketView):
    permission_classes = [IsAuthenticated]


# --- Everyone signed in -------------------------------------------------------------------------
class CooperativeListView(CoopView):
    serializer_class = CooperativeSerializer
    throttle_scope = "cooperative_requests"

    @extend_schema(
        summary="Search approved cooperatives",
        parameters=[
            OpenApiParameter("district", OpenApiTypes.INT),
            OpenApiParameter("q", OpenApiTypes.STR, description="Words in the name"),
        ],
        responses=CooperativeSerializer(many=True),
    )
    def get(self, request: Request) -> Response:
        qs = Cooperative.objects.open().select_related("district__parent")
        if (district := int_param(request, "district")) is not None:
            qs = qs.filter(district=district)
        for word in request.query_params.get("q", "")[:100].split()[:5]:
            qs = qs.filter(name__icontains=word)
        page = self.paginate_queryset(qs)
        mine = CooperativeMembership.objects.filter(
            user=request.user, status__in=OPEN_MEMBERSHIPS, cooperative__in=[c.pk for c in page]
        )
        context = {"my_statuses": dict(mine.values_list("cooperative_id", "status"))}
        return self.get_paginated_response(
            CooperativeSerializer(page, many=True, context=context).data
        )

    @extend_schema(
        summary="Apply to register a cooperative (confirmed email required)",
        request=ApplicationInputSerializer,
        responses={201: ApplicationInputSerializer},
    )
    def post(self, request: Request) -> Response:
        services.require_confirmed_email(request.user)
        serializer = ApplicationInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        cooperative = services.apply(request.user, serializer.validated_data)
        return Response(
            ApplicationInputSerializer(cooperative).data, status=status.HTTP_201_CREATED
        )


class MyCooperativesView(CoopView):
    serializer_class = MyCooperativesSerializer

    @extend_schema(
        summary="My cooperatives, join requests and applications",
        description="A refused join request is listed until the person asks again.",
    )
    def get(self, request: Request) -> Response:
        # Newest membership per cooperative; ones that ended by leaving or removal are left out.
        latest = (
            CooperativeMembership.objects.filter(user=request.user)
            .order_by("cooperative_id", "-pk")
            .distinct("cooperative_id")
        )
        memberships = (
            CooperativeMembership.objects.filter(
                pk__in=latest.values("pk"), status__in=[*OPEN_MEMBERSHIPS, "rejected"]
            )
            .select_related("cooperative__district")
            .order_by("cooperative__name", "pk")
        )
        managed = [m.cooperative_id for m in memberships if m.role == MemberRole.MANAGER]
        pending = dict(
            CooperativeMembership.objects.filter(
                cooperative__in=managed, status=MembershipStatus.PENDING
            )
            .order_by()
            .values_list("cooperative_id")
            .annotate(n=Count("pk"))
        )
        applications = Cooperative.objects.filter(applicant=request.user).exclude(
            status=CooperativeStatus.APPROVED
        )
        data = {"memberships": memberships, "applications": applications.order_by("-created_at")}
        return Response(MyCooperativesSerializer(data, context={"pending": pending}).data)


class JoinView(CoopView):
    serializer_class = JoinSerializer
    throttle_scope = "cooperative_requests"

    @extend_schema(
        summary="Ask to join a cooperative (confirmed email required)",
        description="Its managers then see my name, phone number and this district.",
        responses={201: DetailSerializer},
    )
    def post(self, request: Request, cooperative_id: int) -> Response:
        services.require_confirmed_email(request.user)
        if not Cooperative.objects.open().filter(pk=cooperative_id).exists():
            raise Http404
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        services.join(request.user, cooperative_id, serializer.validated_data["district"])
        return Response({"detail": _("Request sent.")}, status=status.HTTP_201_CREATED)


class LeaveView(CoopView):
    serializer_class = None

    @extend_schema(
        summary="Leave a cooperative, or withdraw my request", request=None, responses={204: None}
    )
    def post(self, request: Request, cooperative_id: int) -> Response:
        services.leave(request.user, cooperative_id)
        return Response(status=status.HTTP_204_NO_CONTENT)


# --- Members ------------------------------------------------------------------------------------
class MemberView(CoopView):
    """Resolves the membership before any handler runs."""

    manager = False

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        self.membership = services.get_membership(
            request.user, kwargs["cooperative_id"], manager=self.manager
        )
        self.cooperative = self.membership.cooperative

    def get_serializer_context(self):
        context = super().get_serializer_context()
        context["cooperative"] = getattr(self, "cooperative", None)
        context["membership"] = getattr(self, "membership", None)
        return context


class CooperativeDetailView(MemberView):
    serializer_class = CooperativeDetailSerializer

    @extend_schema(summary="A cooperative I belong to, with its collection centres")
    def get(self, request: Request, cooperative_id: int) -> Response:
        return Response(self.get_serializer(self.cooperative).data)


class AnnouncementListView(MemberView):
    serializer_class = AnnouncementSerializer

    @extend_schema(summary="Announcements to members", responses=AnnouncementSerializer(many=True))
    def get(self, request: Request, cooperative_id: int) -> Response:
        return self.paginated(
            self.cooperative.announcements.filter(archived_at__isnull=True), AnnouncementSerializer
        )


# --- Managers -----------------------------------------------------------------------------------
class ManageView(MemberView):
    manager = True


class ManageOverviewView(ManageView):
    serializer_class = CooperativeProfileSerializer

    @extend_schema(
        summary="Cooperative overview (manager)",
        responses=inline_serializer(
            "CooperativeOverview",
            fields={
                "cooperative": CooperativeProfileSerializer(),
                "members": serializers.IntegerField(),
                "managers": serializers.IntegerField(),
                "pending_requests": serializers.IntegerField(),
                "centres": serializers.IntegerField(),
                "announcements": serializers.IntegerField(),
            },
        ),
    )
    def get(self, request: Request, cooperative_id: int) -> Response:
        active = Q(status=MembershipStatus.ACTIVE)
        counts = self.cooperative.memberships.aggregate(
            members=Count("pk", filter=active),
            managers=Count("pk", filter=active & Q(role=MemberRole.MANAGER)),
            pending_requests=Count("pk", filter=Q(status=MembershipStatus.PENDING)),
        )
        return Response(
            {
                "cooperative": self.get_serializer(self.cooperative).data,
                **counts,
                "centres": self.cooperative.centres.filter(archived_at__isnull=True).count(),
                "announcements": self.cooperative.announcements.filter(
                    archived_at__isnull=True
                ).count(),
            }
        )

    @extend_schema(summary="Change description, district or address (manager)")
    def patch(self, request: Request, cooperative_id: int) -> Response:
        serializer = self.get_serializer(self.cooperative, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)


class ManageMembersView(ManageView):
    serializer_class = MemberSerializer

    @extend_schema(
        summary="Members or join requests (manager)",
        description="Name, phone number and district only. People who left are not listed.",
        parameters=[
            OpenApiParameter("status", OpenApiTypes.STR, enum=OPEN_MEMBERSHIPS),
            OpenApiParameter("q", OpenApiTypes.STR, description="Words in the name or phone"),
        ],
        responses=MemberSerializer(many=True),
    )
    def get(self, request: Request, cooperative_id: int) -> Response:
        wanted = choice_param(request, "status", OPEN_MEMBERSHIPS) or MembershipStatus.ACTIVE
        qs = self.cooperative.memberships.filter(status=wanted).select_related("user", "district")
        for word in request.query_params.get("q", "")[:100].split()[:5]:
            qs = qs.filter(
                Q(user__first_name__icontains=word)
                | Q(user__last_name__icontains=word)
                | Q(user__phone_number__icontains=word)
            )
        return self.paginated(
            qs.order_by("role", "user__first_name", "user__last_name", "pk"), MemberSerializer
        )


class ManageMemberView(ManageView):
    serializer_class = RoleSerializer

    @extend_schema(summary="Make someone manager or member (manager)", responses=MemberSerializer)
    def patch(self, request: Request, cooperative_id: int, membership_id: int) -> Response:
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        member = services.change_role(
            request.user, cooperative_id, membership_id, serializer.validated_data["role"]
        )
        return Response(MemberSerializer(member, context=self.get_serializer_context()).data)

    @extend_schema(summary="Remove a member (manager)", responses={204: None})
    def delete(self, request: Request, cooperative_id: int, membership_id: int) -> Response:
        services.remove_member(request.user, cooperative_id, membership_id)
        return Response(status=status.HTTP_204_NO_CONTENT)


class ManageRequestView(ManageView):
    serializer_class = RequestDecisionSerializer

    @extend_schema(summary="Accept or refuse a join request (manager)", responses=DetailSerializer)
    def post(self, request: Request, cooperative_id: int, membership_id: int) -> Response:
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        approve = serializer.validated_data["decision"] == "approve"
        if not services.decide_request(request.user, cooperative_id, membership_id, approve):
            return Response(
                {"detail": _("This person is already a member.")}, status=status.HTTP_409_CONFLICT
            )
        return Response({"detail": "Accepted." if approve else "Refused."})


class _ManageListView(ManageView):
    """Create and list one kind of record of the cooperative."""

    model = None

    def rows(self):
        return self.model.objects.filter(cooperative=self.cooperative, archived_at__isnull=True)

    def save(self, serializer, **extra) -> None:
        try:
            with transaction.atomic():
                serializer.save(**extra)
        except IntegrityError:  # The same name saved twice at the same moment.
            raise ValidationError({"name": [_("This name is already used.")]}) from None

    def create(self, request: Request, **extra) -> Response:
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        self.save(serializer, cooperative=self.cooperative, **extra)
        return Response(serializer.data, status=status.HTTP_201_CREATED)

    def change(self, request: Request, pk: int) -> Response:
        row = self.get_object_or_404(pk)
        serializer = self.get_serializer(row, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        self.save(serializer)
        return Response(serializer.data)

    def archive(self, pk: int) -> Response:
        row = self.get_object_or_404(pk)
        row.archived_at = timezone.now()
        row.save(update_fields=["archived_at", "updated_at"])
        return Response(status=status.HTTP_204_NO_CONTENT)

    def get_object_or_404(self, pk: int):
        row = self.rows().filter(pk=pk).first()
        if row is None:
            raise Http404
        return row


class ManageCentresView(_ManageListView):
    model = CollectionCentre
    serializer_class = CentreSerializer

    @extend_schema(summary="Collection centres (manager)", responses=CentreSerializer(many=True))
    def get(self, request: Request, cooperative_id: int) -> Response:
        return self.paginated(self.rows().select_related("district__parent"), CentreSerializer)

    @extend_schema(summary="Add a collection centre (manager)")
    def post(self, request: Request, cooperative_id: int) -> Response:
        return self.create(request)


class ManageCentreView(_ManageListView):
    model = CollectionCentre
    serializer_class = CentreSerializer

    @extend_schema(summary="Change a collection centre (manager)")
    def patch(self, request: Request, cooperative_id: int, centre_id: int) -> Response:
        return self.change(request, centre_id)

    @extend_schema(summary="Remove a collection centre (manager)", responses={204: None})
    def delete(self, request: Request, cooperative_id: int, centre_id: int) -> Response:
        return self.archive(centre_id)


class ManageAnnouncementsView(_ManageListView):
    model = Announcement
    serializer_class = AnnouncementSerializer

    @extend_schema(summary="Write an announcement to members (manager)")
    def post(self, request: Request, cooperative_id: int) -> Response:
        return self.create(request, author=request.user)


class ManageAnnouncementView(_ManageListView):
    model = Announcement
    serializer_class = AnnouncementSerializer

    @extend_schema(summary="Correct an announcement (manager)")
    def patch(self, request: Request, cooperative_id: int, announcement_id: int) -> Response:
        return self.change(request, announcement_id)

    @extend_schema(summary="Remove an announcement (manager)", responses={204: None})
    def delete(self, request: Request, cooperative_id: int, announcement_id: int) -> Response:
        return self.archive(announcement_id)

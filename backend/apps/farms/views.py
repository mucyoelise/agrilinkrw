import logging

from django.db import transaction
from django.db.models import Count, OuterRef, Subquery
from django.http import Http404
from django.utils import timezone
from django.utils.translation import gettext_lazy as _
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import status
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.generics import GenericAPIView
from rest_framework.request import Request
from rest_framework.response import Response

from apps.accounts.models import User
from apps.accounts.roles import require_farm_role
from apps.farms.access import EDITORS, OWNERS, can_manage_member, get_membership, require_role
from apps.farms.models import Farm, FarmMembership, FarmRole, FarmType
from apps.farms.scoped import choices_param
from apps.farms.serializers import (
    AddMemberSerializer,
    ChangeRoleSerializer,
    FarmMembershipSerializer,
    FarmSerializer,
)

audit = logging.getLogger("agrilink.audit")

LAST_OWNER_MESSAGE = _("A farm must keep at least one owner. Add another owner first.")


def farms_for(user):
    my_role = FarmMembership.objects.filter(farm=OuterRef("pk"), user=user).values("role")[:1]
    return (
        Farm.objects.for_user(user)
        .select_related("district__parent", "sector", "cell", "village")
        .annotate(my_role=Subquery(my_role), member_count=Count("memberships", distinct=True))
        .order_by("name", "id")
    )


class FarmListCreateView(GenericAPIView):
    serializer_class = FarmSerializer

    def get_queryset(self):
        return farms_for(self.request.user)

    @extend_schema(
        summary="List my farms",
        parameters=[
            OpenApiParameter(
                "farm_type",
                OpenApiTypes.STR,
                description="One or more farm types, comma-separated (`crop,mixed`).",
            )
        ],
        responses=FarmSerializer(many=True),
    )
    def get(self, request: Request) -> Response:
        farms = self.get_queryset()
        if types := choices_param(request, "farm_type", FarmType.values):
            farms = farms.filter(farm_type__in=types)
        page = self.paginate_queryset(farms)
        return self.get_paginated_response(FarmSerializer(page, many=True).data)

    @extend_schema(
        summary="Register a farm (Farmer role; creator becomes owner)", responses=FarmSerializer
    )
    def post(self, request: Request) -> Response:
        require_farm_role(request.user)
        serializer = FarmSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        with transaction.atomic():
            farm = serializer.save(created_by=request.user)
            FarmMembership.objects.create(
                farm=farm, user=request.user, role=FarmRole.OWNER, added_by=request.user
            )
        audit.info("farm.created farm=%s user=%s", farm.pk, request.user.pk)
        return Response(
            FarmSerializer(farms_for(request.user).get(pk=farm.pk)).data,
            status=status.HTTP_201_CREATED,
        )


class FarmDetailView(GenericAPIView):
    serializer_class = FarmSerializer

    def _farm(self, request, farm_id):
        get_membership(request.user, farm_id)  # 404 for non-members
        return farms_for(request.user).get(pk=farm_id)

    @extend_schema(summary="Farm details", responses=FarmSerializer)
    def get(self, request: Request, farm_id: int) -> Response:
        return Response(FarmSerializer(self._farm(request, farm_id)).data)

    @extend_schema(summary="Update farm (owner/manager)", responses=FarmSerializer)
    def patch(self, request: Request, farm_id: int) -> Response:
        membership = get_membership(request.user, farm_id)
        require_role(membership, EDITORS, _("Only farm owners and managers can edit the farm."))
        serializer = FarmSerializer(membership.farm, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        audit.info("farm.updated farm=%s user=%s", farm_id, request.user.pk)
        return Response(FarmSerializer(self._farm(request, farm_id)).data)

    @extend_schema(summary="Archive farm (owner only)", responses={204: None})
    def delete(self, request: Request, farm_id: int) -> Response:
        membership = get_membership(request.user, farm_id)
        require_role(membership, OWNERS, _("Only farm owners can archive the farm."))
        farm = membership.farm
        farm.archived_at = timezone.now()
        farm.save(update_fields=["archived_at", "updated_at"])
        audit.info("farm.archived farm=%s user=%s", farm.pk, request.user.pk)
        return Response(status=status.HTTP_204_NO_CONTENT)


class FarmMemberListView(GenericAPIView):
    serializer_class = FarmMembershipSerializer

    @extend_schema(summary="List farm members", responses=FarmMembershipSerializer(many=True))
    def get(self, request: Request, farm_id: int) -> Response:
        membership = get_membership(request.user, farm_id)
        qs = FarmMembership.objects.filter(farm=membership.farm).select_related("user")
        page = self.paginate_queryset(qs)
        return self.get_paginated_response(FarmMembershipSerializer(page, many=True).data)

    @extend_schema(
        summary="Add an existing, email-verified user to the farm",
        request=AddMemberSerializer,
        responses=FarmMembershipSerializer,
    )
    def post(self, request: Request, farm_id: int) -> Response:
        actor = get_membership(request.user, farm_id)
        serializer = AddMemberSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        role = serializer.validated_data["role"]
        if not can_manage_member(actor, role):
            raise PermissionDenied(_("You are not allowed to add members with this role."))

        user = User.objects.filter(
            email__iexact=serializer.validated_data["email"].strip(),
            is_active=True,
            email_verified_at__isnull=False,
        ).first()
        if user is None:
            raise ValidationError(
                {
                    "email": [
                        _("No account with a confirmed email address was found for this email.")
                    ]
                }
            )
        if FarmMembership.objects.filter(farm=actor.farm, user=user).exists():
            raise ValidationError({"email": [_("This person is already a member of this farm.")]})

        member = FarmMembership.objects.create(
            farm=actor.farm, user=user, role=role, added_by=request.user
        )
        audit.info(
            "farm.member_added farm=%s member=%s role=%s by=%s",
            actor.farm_id,
            user.pk,
            role,
            request.user.pk,
        )
        return Response(FarmMembershipSerializer(member).data, status=status.HTTP_201_CREATED)


class FarmMemberDetailView(GenericAPIView):
    serializer_class = FarmMembershipSerializer

    def _target(self, actor: FarmMembership, member_id) -> FarmMembership:
        # Lock this farm's owner rows so concurrent changes cannot remove the last owner.
        list(
            FarmMembership.objects.select_for_update()
            .filter(farm=actor.farm, role=FarmRole.OWNER)
            .values_list("pk", flat=True)
        )
        target = (
            FarmMembership.objects.select_for_update()
            .select_related("user")
            .filter(farm=actor.farm, pk=member_id)
            .first()
        )
        if target is None:
            raise Http404
        return target

    @staticmethod
    def _other_owners(target: FarmMembership) -> int:
        return (
            FarmMembership.objects.filter(farm_id=target.farm_id, role=FarmRole.OWNER)
            .exclude(pk=target.pk)
            .count()
        )

    @extend_schema(
        summary="Change a member's role (owner only)",
        request=ChangeRoleSerializer,
        responses=FarmMembershipSerializer,
    )
    def patch(self, request: Request, farm_id: int, member_id: int) -> Response:
        actor = get_membership(request.user, farm_id)
        require_role(actor, OWNERS, _("Only farm owners can change member roles."))
        serializer = ChangeRoleSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        new_role = serializer.validated_data["role"]
        with transaction.atomic():
            target = self._target(actor, member_id)
            if (
                target.role == FarmRole.OWNER
                and new_role != FarmRole.OWNER
                and self._other_owners(target) == 0
            ):
                raise ValidationError({"role": [LAST_OWNER_MESSAGE]})
            old_role = target.role
            target.role = new_role
            target.save(update_fields=["role", "updated_at"])
        audit.info(
            "farm.member_role_changed farm=%s member=%s from=%s to=%s by=%s",
            farm_id,
            target.user_id,
            old_role,
            new_role,
            request.user.pk,
        )
        return Response(FarmMembershipSerializer(target).data)

    @extend_schema(summary="Remove a member, or leave the farm", responses={204: None})
    def delete(self, request: Request, farm_id: int, member_id: int) -> Response:
        actor = get_membership(request.user, farm_id)
        with transaction.atomic():
            target = self._target(actor, member_id)
            is_self = target.pk == actor.pk
            if not is_self and not can_manage_member(actor, target.role):
                raise PermissionDenied(_("You are not allowed to remove this member."))
            if target.role == FarmRole.OWNER and self._other_owners(target) == 0:
                raise ValidationError({"detail": LAST_OWNER_MESSAGE})
            target.delete()
        audit.info(
            "farm.member_removed farm=%s member=%s by=%s self=%s",
            farm_id,
            target.user_id,
            request.user.pk,
            is_self,
        )
        return Response(status=status.HTTP_204_NO_CONTENT)

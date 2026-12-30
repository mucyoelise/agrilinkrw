"""Farm record endpoints: plots, activities, transactions, financial summary and dashboard.

Access rules (docs/permissions.md, DEC-21). Every view resolves the farm through
``get_membership``, so non-members always get 404 and record ids are only looked up inside the
requesting member's farm.

| Resource      | Owner / manager | Worker                                                        |
|---------------|-----------------|---------------------------------------------------------------|
| Plots         | read + write    | read                                                          |
| Activities    | read + write    | read, create, change status of any, edit/delete own           |
| Transactions  | read + write    | 403                                                           |
| Dashboard     | full            | without the finance block                                     |
"""

import logging
from datetime import timedelta

from django.utils import timezone
from django.utils.translation import gettext_lazy as _
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema, inline_serializer
from rest_framework import serializers, status
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.generics import GenericAPIView
from rest_framework.request import Request
from rest_framework.response import Response

from apps.farms.access import EDITORS, get_membership, require_role
from apps.farms.models import (
    ActivityCategory,
    ActivityStatus,
    Farm,
    FarmActivity,
    FarmMembership,
    FarmRole,
    FarmType,
    FinancialTransaction,
    Plot,
    TransactionCategory,
    TransactionKind,
    TransactionSource,
)
from apps.farms.record_serializers import (
    ActivitySerializer,
    MyTransactionSerializer,
    PlotSerializer,
    TransactionSerializer,
)
from apps.farms.scoped import (
    DATE_PARAMS,
    FarmScopedView,
    choice_param,
    choices_param,
    date_range,
    int_param,
)
from apps.farms.summaries import (
    FINANCE_WINDOW_DAYS,
    farm_dashboard,
    finance_totals,
    financial_summary,
)

audit = logging.getLogger("agrilink.audit")

FINANCE_DENIED = _("Only farm owners and managers can see or record farm finances.")
PLOTS_DENIED = _("Only farm owners and managers can change plots.")
ACTIVITY_DENIED = _("Workers can only edit or delete activities they recorded themselves.")
MAX_RANGE_DAYS = 366 * 5


# --- Plots ------------------------------------------------------------------------------------
class PlotQuerysetMixin:
    def get_queryset(self):
        return Plot.objects.filter(farm=self.farm, archived_at__isnull=True).order_by("name", "id")


class PlotListView(PlotQuerysetMixin, FarmScopedView):
    serializer_class = PlotSerializer

    @extend_schema(summary="List the farm's active plots", responses=PlotSerializer(many=True))
    def get(self, request: Request, farm_id: int) -> Response:
        return self.paginated(self.get_queryset())

    @extend_schema(summary="Register a plot (owner/manager)", responses=PlotSerializer)
    def post(self, request: Request, farm_id: int) -> Response:
        require_role(self.membership, EDITORS, PLOTS_DENIED)
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        plot = serializer.save(farm=self.farm, created_by=request.user)
        return Response(self.get_serializer(plot).data, status=status.HTTP_201_CREATED)


class PlotDetailView(PlotQuerysetMixin, FarmScopedView):
    serializer_class = PlotSerializer

    @extend_schema(summary="Plot details", responses=PlotSerializer)
    def get(self, request: Request, farm_id: int, plot_id: int) -> Response:
        return Response(
            self.get_serializer(self.get_object_or_404(self.get_queryset(), plot_id)).data
        )

    @extend_schema(summary="Update a plot (owner/manager)", responses=PlotSerializer)
    def patch(self, request: Request, farm_id: int, plot_id: int) -> Response:
        plot = self.get_object_or_404(self.get_queryset(), plot_id)
        require_role(self.membership, EDITORS, PLOTS_DENIED)
        serializer = self.get_serializer(plot, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)

    @extend_schema(summary="Archive a plot (owner/manager)", responses={204: None})
    def delete(self, request: Request, farm_id: int, plot_id: int) -> Response:
        plot = self.get_object_or_404(self.get_queryset(), plot_id)
        require_role(self.membership, EDITORS, PLOTS_DENIED)
        plot.archived_at = timezone.now()
        plot.save(update_fields=["archived_at", "updated_at"])
        audit.info("plot.archived farm=%s plot=%s user=%s", self.farm.pk, plot.pk, request.user.pk)
        return Response(status=status.HTTP_204_NO_CONTENT)


# --- Activities -------------------------------------------------------------------------------
class ActivityQuerysetMixin:
    def get_queryset(self):
        return FarmActivity.objects.filter(farm=self.farm).select_related("plot", "created_by")


class ActivityListView(ActivityQuerysetMixin, FarmScopedView):
    serializer_class = ActivitySerializer

    @extend_schema(
        summary="List farm activities",
        parameters=[
            *DATE_PARAMS,
            OpenApiParameter("status", OpenApiTypes.STR, enum=ActivityStatus.values),
            OpenApiParameter("category", OpenApiTypes.STR, enum=ActivityCategory.values),
            OpenApiParameter("plot", OpenApiTypes.INT),
            OpenApiParameter(
                "ordering",
                OpenApiTypes.STR,
                enum=["date", "-date"],
                description="Default: newest first (-date)",
            ),
        ],
        responses=ActivitySerializer(many=True),
    )
    def get(self, request: Request, farm_id: int) -> Response:
        qs = self.get_queryset()
        date_from, date_to = date_range(request)
        if date_from:
            qs = qs.filter(date__gte=date_from)
        if date_to:
            qs = qs.filter(date__lte=date_to)
        if value := choice_param(request, "status", ActivityStatus.values):
            qs = qs.filter(status=value)
        if value := choice_param(request, "category", ActivityCategory.values):
            qs = qs.filter(category=value)
        if (plot_id := int_param(request, "plot")) is not None:
            qs = qs.filter(plot_id=plot_id)
        ordering = choice_param(request, "ordering", ["date", "-date"]) or "-date"
        qs = qs.order_by(ordering, "id" if ordering == "date" else "-id")
        return self.paginated(qs)

    @extend_schema(summary="Record or plan an activity (any member)", responses=ActivitySerializer)
    def post(self, request: Request, farm_id: int) -> Response:
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        activity = serializer.save(farm=self.farm, created_by=request.user)
        return Response(self.get_serializer(activity).data, status=status.HTTP_201_CREATED)


class ActivityDetailView(ActivityQuerysetMixin, FarmScopedView):
    serializer_class = ActivitySerializer

    def _check_change(self, activity: FarmActivity, fields: set[str]) -> None:
        if self.is_editor or activity.created_by_id == self.request.user.pk:
            return
        # Workers may mark anyone's activity done (or planned again), nothing else.
        if not fields or fields - {"status"}:
            raise PermissionDenied(ACTIVITY_DENIED)

    @extend_schema(summary="Activity details", responses=ActivitySerializer)
    def get(self, request: Request, farm_id: int, activity_id: int) -> Response:
        activity = self.get_object_or_404(self.get_queryset(), activity_id)
        return Response(self.get_serializer(activity).data)

    @extend_schema(
        summary="Update an activity",
        description="Owners/managers: any activity. Workers: their own, or `status` only.",
        responses=ActivitySerializer,
    )
    def patch(self, request: Request, farm_id: int, activity_id: int) -> Response:
        activity = self.get_object_or_404(self.get_queryset(), activity_id)
        self._check_change(activity, set(request.data.keys()))
        serializer = self.get_serializer(activity, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)

    @extend_schema(
        summary="Delete an activity (owner/manager, or the worker who recorded it)",
        responses={204: None},
    )
    def delete(self, request: Request, farm_id: int, activity_id: int) -> Response:
        activity = self.get_object_or_404(self.get_queryset(), activity_id)
        self._check_change(activity, set())
        activity.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


# --- Transactions -----------------------------------------------------------------------------
def _transactions():
    return FinancialTransaction.objects.active().select_related(
        "plot", "created_by", "planting_cycle__crop_type", "planting_cycle__plot"
    )


def _in_range(request: Request, qs):
    date_from, date_to = date_range(request)
    if date_from:
        qs = qs.filter(date__gte=date_from)
    if date_to:
        qs = qs.filter(date__lte=date_to)
    return qs


def _summary_range(request: Request):
    """The requested dates, or the last 30 days; at most five years."""
    date_from, date_to = date_range(request)
    if date_from is None and date_to is None:
        date_to = timezone.localdate()
        date_from = date_to - timedelta(days=FINANCE_WINDOW_DAYS - 1)
    if date_from and date_to and (date_to - date_from).days > MAX_RANGE_DAYS:
        raise ValidationError({"date_from": [_("The date range may cover at most five years.")]})
    return date_from, date_to


class FinanceView(FarmScopedView):
    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        require_role(self.membership, EDITORS, FINANCE_DENIED)

    def get_queryset(self):
        return _transactions().filter(farm=self.farm)


class TransactionListView(FinanceView):
    serializer_class = TransactionSerializer

    @extend_schema(
        summary="List income and expenses (owner/manager)",
        parameters=[
            *DATE_PARAMS,
            OpenApiParameter("kind", OpenApiTypes.STR, enum=TransactionKind.values),
            OpenApiParameter("category", OpenApiTypes.STR, enum=TransactionCategory.values),
            OpenApiParameter("plot", OpenApiTypes.INT),
            OpenApiParameter("planting_cycle", OpenApiTypes.INT),
        ],
        responses=TransactionSerializer(many=True),
    )
    def get(self, request: Request, farm_id: int) -> Response:
        qs = _in_range(request, self.get_queryset())
        if value := choice_param(request, "kind", TransactionKind.values):
            qs = qs.filter(kind=value)
        if value := choice_param(request, "category", TransactionCategory.values):
            qs = qs.filter(category=value)
        if (plot_id := int_param(request, "plot")) is not None:
            qs = qs.filter(plot_id=plot_id)
        if (cycle_id := int_param(request, "planting_cycle")) is not None:
            qs = qs.filter(planting_cycle_id=cycle_id)
        return self.paginated(qs.order_by("-date", "-id"))

    @extend_schema(
        summary="Record income or an expense (owner/manager)", responses=TransactionSerializer
    )
    def post(self, request: Request, farm_id: int) -> Response:
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        txn = serializer.save(farm=self.farm, created_by=request.user)
        audit.info(
            "transaction.created farm=%s txn=%s kind=%s amount=%s user=%s",
            self.farm.pk,
            txn.pk,
            txn.kind,
            txn.amount_rwf,
            request.user.pk,
        )
        return Response(self.get_serializer(txn).data, status=status.HTTP_201_CREATED)


LINKED_ENTRY = _(
    "This entry was recorded from a crop input, a livestock record, a marketplace order or a "
    "transport job. "
    "Change or remove it there instead."
)


def _check_manual(txn: FinancialTransaction) -> None:
    """Entries posted from another record (DEC-25) are only changed through that record."""
    if txn.source != TransactionSource.MANUAL:
        raise ValidationError({"detail": LINKED_ENTRY})


class TransactionDetailView(FinanceView):
    serializer_class = TransactionSerializer

    @extend_schema(summary="Transaction details (owner/manager)", responses=TransactionSerializer)
    def get(self, request: Request, farm_id: int, transaction_id: int) -> Response:
        txn = self.get_object_or_404(self.get_queryset(), transaction_id)
        return Response(self.get_serializer(txn).data)

    @extend_schema(summary="Correct a transaction (owner/manager)", responses=TransactionSerializer)
    def patch(self, request: Request, farm_id: int, transaction_id: int) -> Response:
        txn = self.get_object_or_404(self.get_queryset(), transaction_id)
        _check_manual(txn)
        before = (txn.kind, txn.category, txn.amount_rwf, txn.date)
        serializer = self.get_serializer(txn, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        audit.info(
            "transaction.updated farm=%s txn=%s before=%s after=%s user=%s",
            self.farm.pk,
            txn.pk,
            before,
            (txn.kind, txn.category, txn.amount_rwf, txn.date),
            request.user.pk,
        )
        return Response(serializer.data)

    @extend_schema(
        summary="Void a transaction (owner/manager)",
        description="The entry is kept for the record but no longer listed or counted in totals.",
        responses={204: None},
    )
    def delete(self, request: Request, farm_id: int, transaction_id: int) -> Response:
        txn = self.get_object_or_404(self.get_queryset(), transaction_id)
        _check_manual(txn)
        txn.voided_at = timezone.now()
        txn.voided_by = request.user
        txn.save(update_fields=["voided_at", "voided_by", "updated_at"])
        audit.info(
            "transaction.voided farm=%s txn=%s user=%s", self.farm.pk, txn.pk, request.user.pk
        )
        return Response(status=status.HTTP_204_NO_CONTENT)


# --- Summaries --------------------------------------------------------------------------------
_category_totals = inline_serializer(
    "CategoryTotal",
    many=True,
    fields={
        "kind": serializers.CharField(),
        "category": serializers.CharField(),
        "total": serializers.DecimalField(max_digits=16, decimal_places=2),
        "count": serializers.IntegerField(),
    },
)
_summary_fields = {
    "currency": serializers.CharField(),
    "date_from": serializers.DateField(allow_null=True),
    "date_to": serializers.DateField(allow_null=True),
    "income": serializers.DecimalField(max_digits=16, decimal_places=2),
    "expense": serializers.DecimalField(max_digits=16, decimal_places=2),
    "net": serializers.DecimalField(max_digits=16, decimal_places=2),
    "transaction_count": serializers.IntegerField(),
    "by_category": _category_totals,
}


class FinancialSummaryView(FinanceView):
    serializer_class = None

    @extend_schema(
        summary="Income, expenses and net for a date range (owner/manager)",
        description=f"Defaults to the last {FINANCE_WINDOW_DAYS} days including today. Voided "
        "entries are excluded.",
        parameters=DATE_PARAMS,
        responses=inline_serializer("FinancialSummary", fields=_summary_fields),
    )
    def get(self, request: Request, farm_id: int) -> Response:
        return Response(financial_summary(self.farm, *_summary_range(request)))


# --- Finance across my farms (DEC-63) ---------------------------------------------------------
FARM_PARAM = OpenApiParameter(
    "farm", OpenApiTypes.INT, description="Only this farm (I must be its owner or manager)"
)
FARM_TYPE_PARAM = OpenApiParameter(
    "farm_type",
    OpenApiTypes.STR,
    description="Only farms of one or more types, comma-separated (`crop,mixed`).",
)


class MyFinanceView(GenericAPIView):
    """Read-only finance of every farm the user owns or manages; nothing from other farms.

    Farms where the user is only a worker are left out. Asking for one of them is a 403, and
    asking for a farm the user is not a member of is a 404 (DEC-15, DEC-21).
    """

    serializer_class = None

    def my_transactions(self, request: Request):
        qs = _transactions().filter(
            farm__in=Farm.objects.active().filter(
                memberships__in=FarmMembership.objects.filter(user=request.user, role__in=EDITORS)
            )
        )
        if (farm_id := int_param(request, "farm")) is not None:
            require_role(get_membership(request.user, farm_id), EDITORS, FINANCE_DENIED)
            qs = qs.filter(farm_id=farm_id)
        if types := choices_param(request, "farm_type", FarmType.values):
            qs = qs.filter(farm__farm_type__in=types)
        return qs


class MyTransactionListView(MyFinanceView):
    serializer_class = MyTransactionSerializer

    @extend_schema(
        summary="Income and expenses of all farms I own or manage",
        parameters=[
            *DATE_PARAMS,
            FARM_PARAM,
            FARM_TYPE_PARAM,
            OpenApiParameter("kind", OpenApiTypes.STR, enum=TransactionKind.values),
        ],
        responses=MyTransactionSerializer(many=True),
    )
    def get(self, request: Request) -> Response:
        qs = _in_range(request, self.my_transactions(request)).select_related("farm")
        if value := choice_param(request, "kind", TransactionKind.values):
            qs = qs.filter(kind=value)
        page = self.paginate_queryset(qs.order_by("-date", "-id"))
        return self.get_paginated_response(self.get_serializer(page, many=True).data)


class MyFinancialSummaryView(MyFinanceView):
    @extend_schema(
        summary="Income, expenses and net of all farms I own or manage",
        description=f"Defaults to the last {FINANCE_WINDOW_DAYS} days including today.",
        parameters=[*DATE_PARAMS, FARM_PARAM, FARM_TYPE_PARAM],
        responses=inline_serializer("MyFinancialSummary", fields=_summary_fields),
    )
    def get(self, request: Request) -> Response:
        return Response(finance_totals(self.my_transactions(request), *_summary_range(request)))


class DashboardView(FarmScopedView):
    serializer_class = None

    @extend_schema(
        summary="Farm dashboard figures derived from persisted records",
        description="`finance` is null for members who may not see finances (workers).",
        responses=inline_serializer(
            "FarmDashboard",
            fields={
                "today": serializers.DateField(),
                "agenda_start": serializers.DateField(),
                "agenda_end": serializers.DateField(),
                "my_role": serializers.ChoiceField(choices=FarmRole.choices),
                "plots": inline_serializer(
                    "DashboardPlots",
                    fields={
                        "count": serializers.IntegerField(),
                        "total_area_hectares": serializers.DecimalField(
                            max_digits=16, decimal_places=4
                        ),
                    },
                ),
                "activities": inline_serializer(
                    "DashboardActivities",
                    fields={
                        name: serializers.IntegerField()
                        for name in (
                            "total",
                            "due_today",
                            "overdue",
                            "upcoming",
                            "done_last_30_days",
                        )
                    },
                ),
                "crops": inline_serializer(
                    "DashboardCrops",
                    fields={
                        "total_cycles": serializers.IntegerField(),
                        "growing_cycles": serializers.IntegerField(),
                        "harvests_last_30_days": serializers.IntegerField(),
                    },
                ),
                "livestock": inline_serializer(
                    "DashboardLivestock",
                    fields={
                        "head_count": serializers.IntegerField(),
                        "animals": serializers.IntegerField(),
                        "active_batches": serializers.IntegerField(),
                        "by_species": serializers.ListField(child=serializers.DictField()),
                    },
                ),
                "care": inline_serializer(
                    "DashboardCare",
                    fields={
                        "reminders": serializers.ListField(child=serializers.DictField()),
                        "overdue": serializers.IntegerField(),
                        "due_soon": serializers.IntegerField(),
                        "production_last_7_days": serializers.ListField(
                            child=serializers.DictField()
                        ),
                    },
                ),
                "agenda": ActivitySerializer(many=True),
                "overdue": ActivitySerializer(many=True),
                "finance": inline_serializer(
                    "DashboardFinance",
                    fields={
                        **_summary_fields,
                        "all_time_transaction_count": serializers.IntegerField(),
                    },
                    allow_null=True,
                ),
            },
        ),
    )
    def get(self, request: Request, farm_id: int) -> Response:
        data = farm_dashboard(self.farm, include_finance=self.is_editor)
        context = self.get_serializer_context()
        data["my_role"] = self.membership.role
        data["agenda"] = ActivitySerializer(data["agenda"], many=True, context=context).data
        data["overdue"] = ActivitySerializer(data["overdue"], many=True, context=context).data
        return Response(data)

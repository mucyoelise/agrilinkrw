"""Derived farm figures. Everything here is computed from persisted records at request time.

Nothing is cached or stored, so a summary can never drift from the records it describes.
Dates are calendar dates in the platform timezone (Africa/Kigali).
"""

from datetime import date, timedelta
from decimal import Decimal

from django.db.models import Count, Q, Sum
from django.utils import timezone

from apps.crops.models import CycleStatus, Harvest, PlantingCycle
from apps.farms.models import (
    ActivityStatus,
    Farm,
    FarmActivity,
    FinancialTransaction,
    Plot,
    TransactionKind,
)
from apps.livestock.care import care_totals, reminders
from apps.livestock.summaries import livestock_counts

CENT = Decimal("0.01")
FINANCE_WINDOW_DAYS = 30
AGENDA_DAYS = 7
AGENDA_LIMIT = 50


def money(value: Decimal | None) -> str:
    return str((value or Decimal("0")).quantize(CENT))


def financial_summary(farm: Farm, date_from: date | None, date_to: date | None) -> dict:
    """One farm's income, expenses and net in an inclusive date range."""
    return finance_totals(
        FinancialTransaction.objects.active().filter(farm=farm), date_from, date_to
    )


def finance_totals(qs, date_from: date | None, date_to: date | None) -> dict:
    """Income, expenses and net for the given active (non-voided) transactions."""
    if date_from:
        qs = qs.filter(date__gte=date_from)
    if date_to:
        qs = qs.filter(date__lte=date_to)

    totals = qs.aggregate(
        income=Sum("amount_rwf", filter=Q(kind=TransactionKind.INCOME)),
        expense=Sum("amount_rwf", filter=Q(kind=TransactionKind.EXPENSE)),
        count=Count("id"),
    )
    income = totals["income"] or Decimal("0")
    expense = totals["expense"] or Decimal("0")
    by_category = (
        qs.values("kind", "category")
        .annotate(total=Sum("amount_rwf"), count=Count("id"))
        .order_by("kind", "-total", "category")
    )
    return {
        "currency": "RWF",
        "date_from": date_from,
        "date_to": date_to,
        "income": money(income),
        "expense": money(expense),
        "net": money(income - expense),
        "transaction_count": totals["count"],
        "by_category": [
            {
                "kind": row["kind"],
                "category": row["category"],
                "total": money(row["total"]),
                "count": row["count"],
            }
            for row in by_category
        ],
    }


def farm_dashboard(farm: Farm, include_finance: bool) -> dict:
    today = timezone.localdate()
    agenda_end = today + timedelta(days=AGENDA_DAYS - 1)

    plots = list(Plot.objects.filter(farm=farm, archived_at__isnull=True))
    total_hectares = sum((plot.area_hectares for plot in plots), Decimal("0"))

    activities = FarmActivity.objects.filter(farm=farm)
    planned = activities.filter(status=ActivityStatus.PLANNED)
    counts = activities.aggregate(
        total=Count("id"),
        due_today=Count("id", filter=Q(status=ActivityStatus.PLANNED, date=today)),
        overdue=Count("id", filter=Q(status=ActivityStatus.PLANNED, date__lt=today)),
        upcoming=Count(
            "id",
            filter=Q(status=ActivityStatus.PLANNED, date__gt=today, date__lte=agenda_end),
        ),
        done_last_30_days=Count(
            "id",
            filter=Q(
                status=ActivityStatus.DONE,
                date__gt=today - timedelta(days=FINANCE_WINDOW_DAYS),
                date__lte=today,
            ),
        ),
    )
    agenda = (
        planned.filter(date__gte=today, date__lte=agenda_end)
        .select_related("plot", "created_by")
        .order_by("date", "id")[:AGENDA_LIMIT]
    )
    overdue = planned.filter(date__lt=today).select_related("plot", "created_by")
    overdue = overdue.order_by("date", "id")[:AGENDA_LIMIT]

    crops = {
        "total_cycles": PlantingCycle.objects.filter(farm=farm).count(),
        "growing_cycles": PlantingCycle.objects.filter(
            farm=farm, status=CycleStatus.GROWING
        ).count(),
        "harvests_last_30_days": Harvest.objects.filter(
            cycle__farm=farm,
            date__gt=today - timedelta(days=FINANCE_WINDOW_DAYS),
            date__lte=today,
        ).count(),
    }

    finance = None
    if include_finance:
        window_start = today - timedelta(days=FINANCE_WINDOW_DAYS - 1)
        finance = financial_summary(farm, window_start, today)
        finance["all_time_transaction_count"] = (
            FinancialTransaction.objects.active().filter(farm=farm).count()
        )

    return {
        "today": today,
        "agenda_start": today,
        "agenda_end": agenda_end,
        "plots": {
            "count": len(plots),
            "total_area_hectares": f"{total_hectares:.4f}",
        },
        "activities": counts,
        "crops": crops,
        "livestock": livestock_counts(farm),
        "care": _care(farm, today, agenda_end),
        "agenda": list(agenda),
        "overdue": list(overdue),
        "finance": finance,
    }


def _care(farm: Farm, today: date, agenda_end: date) -> dict:
    """Reminders up to the end of the agenda window (overdue included) and last week's output."""
    items = reminders(farm, agenda_end)
    week = care_totals(farm, {}, today - timedelta(days=6), today, with_money=False)
    return {
        "reminders": items,
        "overdue": sum(1 for item in items if item["overdue"]),
        "due_soon": sum(1 for item in items if not item["overdue"]),
        "production_last_7_days": week["production"],
    }

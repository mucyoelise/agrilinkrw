"""Derived crop figures, computed from saved records on every request (DEC-23, DEC-25).

Recorded cost and income of a planting cycle are the active (non-voided) Finance entries linked
to it. Profit is income minus cost of what was *recorded*: missing records make it incomplete,
and the UI says so.
"""

from collections import defaultdict
from decimal import Decimal

from django.db.models import Count, DecimalField, IntegerField, OuterRef, QuerySet, Subquery, Sum
from django.db.models.functions import Coalesce

from apps.crops.models import CropInput, Harvest, PlantingCycle
from apps.farms.models import FinancialTransaction, TransactionKind

ZERO = Decimal("0")


def _money_subquery(kind: str):
    totals = (
        FinancialTransaction.objects.active()
        .filter(planting_cycle=OuterRef("pk"), kind=kind)
        .order_by()
        .values("planting_cycle")
        .annotate(total=Sum("amount_rwf"))
        .values("total")[:1]
    )
    return Coalesce(
        Subquery(totals, output_field=DecimalField(max_digits=16, decimal_places=2)),
        ZERO,
        output_field=DecimalField(max_digits=16, decimal_places=2),
    )


def _count_subquery(model, field: str = "cycle"):
    counts = (
        model.objects.filter(**{field: OuterRef("pk")})
        .order_by()
        .values(field)
        .annotate(n=Count("id"))
        .values("n")[:1]
    )
    return Coalesce(Subquery(counts, output_field=IntegerField()), 0)


def with_figures(qs: QuerySet[PlantingCycle]) -> QuerySet[PlantingCycle]:
    """Annotate counts and recorded money without multiplying rows through joins."""
    entries = (
        FinancialTransaction.objects.active()
        .filter(planting_cycle=OuterRef("pk"))
        .order_by()
        .values("planting_cycle")
        .annotate(n=Count("id"))
        .values("n")[:1]
    )
    return qs.annotate(
        recorded_cost=_money_subquery(TransactionKind.EXPENSE),
        recorded_income=_money_subquery(TransactionKind.INCOME),
        entry_count=Coalesce(Subquery(entries, output_field=IntegerField()), 0),
        input_count=_count_subquery(CropInput),
        harvest_count=_count_subquery(Harvest),
    )


def harvest_totals(cycle_ids) -> dict[int, list[tuple[str, Decimal]]]:
    """Harvested quantity per unit for each cycle. Different units are never added together."""
    rows = (
        Harvest.objects.filter(cycle_id__in=list(cycle_ids))
        .values("cycle_id", "unit")
        .annotate(total=Sum("quantity"))
        .order_by("cycle_id", "unit")
    )
    totals: dict[int, list[tuple[str, Decimal]]] = defaultdict(list)
    for row in rows:
        totals[row["cycle_id"]].append((row["unit"], row["total"]))
    return totals


def season_summary(cycles: QuerySet[PlantingCycle]) -> dict:
    """Totals across the given (already annotated) cycles."""
    cycles = list(cycles)
    cost = sum((c.recorded_cost for c in cycles), ZERO)
    income = sum((c.recorded_income for c in cycles), ZERO)
    harvested: dict[tuple[str, str], Decimal] = defaultdict(lambda: ZERO)
    totals = harvest_totals(c.pk for c in cycles)
    for cycle in cycles:
        for unit, quantity in totals.get(cycle.pk, []):
            harvested[(cycle.crop_type.name, unit)] += quantity
    return {
        "cycles": cycles,
        "harvest_totals": totals,
        "totals": {
            "currency": "RWF",
            "recorded_cost": f"{cost:.2f}",
            "recorded_income": f"{income:.2f}",
            "profit": f"{income - cost:.2f}",
            "cycle_count": len(cycles),
        },
        "harvest_by_crop": [
            {"crop": crop, "unit": unit, "quantity": f"{quantity.normalize():f}"}
            for (crop, unit), quantity in sorted(harvested.items())
        ],
    }

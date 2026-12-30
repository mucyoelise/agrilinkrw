"""Animal care (Phase 3c): rules, Finance postings, reminders and totals.

- A care record belongs to one animal or one batch of the farm, dated while it was on the farm.
- Health and feeding costs are one linked Finance entry per record (DEC-25), never stored here.
- Reminders are derived from saved due dates on every request (DEC-32): health follow-ups with
  a ``next_due_date`` and pending pregnancies with an ``expected_birth_date``. Recording the
  follow-up (same animal/batch, kind and title) or an outcome resolves them; they can also be
  dismissed.
"""

from collections import defaultdict
from datetime import date, timedelta
from decimal import Decimal

from django.db import transaction
from django.db.models import Q, Sum
from django.utils import timezone
from django.utils.translation import gettext_lazy as _
from rest_framework.exceptions import ValidationError

from apps.farms.models import FinancialTransaction, TransactionCategory, TransactionKind
from apps.livestock.models import (
    Animal,
    AnimalStatus,
    BreedingOutcome,
    BreedingRecord,
    FeedingRecord,
    HealthKind,
    HealthRecord,
    ProductionRecord,
)
from apps.livestock.services import _void, linked_amount, sync_linked_entry

ZERO = Decimal("0")


def target_label(record) -> str:
    if record.animal_id:
        return f"{record.animal.species.name} #{record.animal.tag}"
    return record.batch.name


def target_ref(record) -> dict:
    if record.animal_id:
        return {"kind": "animal", "id": record.animal_id, "label": target_label(record)}
    return {"kind": "batch", "id": record.batch_id, "label": target_label(record)}


def check_date_on_farm(target, when: date) -> None:
    """The record's date must fall while the animal/batch was on the farm, and not in the future."""
    if when > timezone.localdate():
        raise ValidationError({"date": [_("This date is in the future.")]})
    if isinstance(target, Animal):
        arrival = target.movements.filter(count_change__gt=0).first()
        departure = target.movements.filter(count_change__lt=0).first()
        if arrival and when < arrival.date:
            raise ValidationError({"date": [_("This date is before the animal arrived.")]})
        if departure and when > departure.date:
            raise ValidationError({"date": [_("This date is after the animal left the farm.")]})
    elif when < target.started_on:
        raise ValidationError({"date": [_("This date is before the batch started.")]})


# --- Finance ----------------------------------------------------------------------------------
def _cost_entry(record) -> dict:
    if isinstance(record, HealthRecord):
        kind = HealthKind(record.kind).label
        return {
            "kind": TransactionKind.EXPENSE,
            "category": TransactionCategory.VETERINARY,
            "description": f"{kind}: {record.title} ({target_label(record)})",
        }
    quantity = f"{record.quantity.normalize():f}"
    return {
        "kind": TransactionKind.EXPENSE,
        "category": TransactionCategory.FEED,
        "description": f"Feed: {record.feed}, {quantity} {record.unit} ({target_label(record)})",
    }


def sync_cost(record, cost, user) -> None:
    sync_linked_entry(record, cost, user=user, **_cost_entry(record))


def record_cost(record):
    return linked_amount(record) if hasattr(record, "transaction") else None


@transaction.atomic
def save_record(record, cost_given: bool, cost, user) -> None:
    record.save()
    if not hasattr(record, "transaction"):
        return
    if cost_given:
        sync_cost(record, cost, user)
    elif record.transaction_id is not None:
        sync_cost(record, record_cost(record), user)  # keep amount, refresh date/description
    if isinstance(record, HealthRecord):
        resolve_earlier_reminders(record)


@transaction.atomic
def delete_record(record, user) -> None:
    linked = getattr(record, "transaction", None)
    if linked is not None and linked.voided_at is None:
        _void(linked, user)
    record.delete()


# --- Reminders --------------------------------------------------------------------------------
def resolve_earlier_reminders(record: HealthRecord) -> int:
    """Recording a follow-up (same target, kind and title, on or after) resolves earlier dues."""
    target = {"animal_id": record.animal_id} if record.animal_id else {"batch_id": record.batch_id}
    return (
        HealthRecord.objects.filter(
            **target,
            kind=record.kind,
            title__iexact=record.title,
            next_due_date__isnull=False,
            reminder_resolved_at__isnull=True,
            date__lte=record.date,
        )
        .exclude(pk=record.pk)
        .update(reminder_resolved_at=timezone.now())
    )


def reminders(farm, until: date) -> list[dict]:
    """Open reminders due on or before ``until`` (overdue ones included), soonest first."""
    today = timezone.localdate()
    on_farm = Q(animal__isnull=True) | Q(animal__status=AnimalStatus.ACTIVE)
    items = []
    health = (
        HealthRecord.objects.filter(
            on_farm,
            farm=farm,
            next_due_date__isnull=False,
            next_due_date__lte=until,
            reminder_resolved_at__isnull=True,
        )
        .select_related("animal__species", "batch")
        .order_by("next_due_date", "id")
    )
    for record in health:
        items.append(
            {
                "type": "health",
                "record_id": record.pk,
                "due_date": record.next_due_date,
                "kind": record.kind,
                "title": record.title,
                "target": target_ref(record),
                "overdue": record.next_due_date < today,
            }
        )
    births = (
        BreedingRecord.objects.filter(
            farm=farm,
            animal__status=AnimalStatus.ACTIVE,
            outcome=BreedingOutcome.PENDING,
            expected_birth_date__isnull=False,
            expected_birth_date__lte=until,
            reminder_resolved_at__isnull=True,
        )
        .select_related("animal__species")
        .order_by("expected_birth_date", "id")
    )
    for record in births:
        items.append(
            {
                "type": "birth",
                "record_id": record.pk,
                "due_date": record.expected_birth_date,
                "kind": "birth",
                "title": "Expected birth",
                "target": target_ref(record),
                "overdue": record.expected_birth_date < today,
            }
        )
    items.sort(key=lambda item: (item["due_date"], item["type"], item["record_id"]))
    return items


# --- Totals -----------------------------------------------------------------------------------
def _filter(qs, target_filter: dict, date_from, date_to):
    return qs.filter(**target_filter, date__gte=date_from, date__lte=date_to)


def care_totals(farm, target_filter: dict, date_from: date, date_to: date, with_money: bool):
    """Production and feed per unit (never mixed), and recorded care costs, for a date range."""
    production = (
        _filter(ProductionRecord.objects.filter(farm=farm), target_filter, date_from, date_to)
        .values("product", "unit")
        .annotate(total=Sum("quantity"))
        .order_by("product", "unit")
    )
    feed = (
        _filter(FeedingRecord.objects.filter(farm=farm), target_filter, date_from, date_to)
        .values("feed", "unit")
        .annotate(total=Sum("quantity"))
        .order_by("feed", "unit")
    )
    data = {
        "date_from": date_from,
        "date_to": date_to,
        "production": [
            {"product": r["product"], "unit": r["unit"], "quantity": f"{r['total'].normalize():f}"}
            for r in production
        ],
        "feed": [
            {"feed": r["feed"], "unit": r["unit"], "quantity": f"{r['total'].normalize():f}"}
            for r in feed
        ],
        "health_events": _filter(
            HealthRecord.objects.filter(farm=farm), target_filter, date_from, date_to
        ).count(),
        "costs": None,
    }
    if with_money:
        costs: dict[str, Decimal] = defaultdict(lambda: ZERO)
        for model, key in ((FeedingRecord, "feed"), (HealthRecord, "health")):
            linked = _filter(
                model.objects.filter(farm=farm, transaction__voided_at__isnull=True),
                target_filter,
                date_from,
                date_to,
            ).values_list("transaction_id", flat=True)
            total = FinancialTransaction.objects.filter(pk__in=linked).aggregate(
                total=Sum("amount_rwf")
            )["total"]
            costs[key] = total or ZERO
        data["costs"] = {
            "currency": "RWF",
            "feed": f"{costs['feed']:.2f}",
            "health": f"{costs['health']:.2f}",
            "total": f"{costs['feed'] + costs['health']:.2f}",
        }
    return data


def default_range() -> tuple[date, date]:
    today = timezone.localdate()
    return today - timedelta(days=29), today

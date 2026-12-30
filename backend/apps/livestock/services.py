"""Livestock writes that must stay consistent: counts, animal status and Finance postings.

- Batch counts are the sum of movements. Every change takes a row lock on the batch and checks
  that the count would not go below zero, so two people recording deaths at once cannot push
  a flock negative (DEC-28).
- An animal has exactly one arrival movement and at most one departure; its ``status`` follows
  the departure.
- A purchase or sale price is one linked Finance entry per movement (DEC-25): created, updated
  or voided together with the movement, never edited in Finance.
"""

import logging

from django.db import transaction
from django.db.models import Sum
from django.utils import timezone
from django.utils.translation import gettext_lazy as _
from rest_framework.exceptions import ValidationError

from apps.farms.models import (
    FinancialTransaction,
    TransactionCategory,
    TransactionKind,
    TransactionSource,
)
from apps.livestock.models import (
    EXIT_STATUS,
    IN_TYPES,
    PRICED_TYPES,
    Animal,
    AnimalBatch,
    AnimalStatus,
    LivestockMovement,
    MovementType,
)

audit = logging.getLogger("agrilink.audit")

NEGATIVE_COUNT = _("This would leave the batch with fewer than 0 animals (it has {count}).")


# --- Finance ----------------------------------------------------------------------------------
def _describe(movement: LivestockMovement) -> str:
    target = movement.animal or movement.batch
    if movement.animal_id:
        label = f"{target.species.name} #{target.tag}"
    else:
        label = f"{target.name} ({abs(movement.count_change)} {target.species.name.lower()})"
    return f"{MovementType(movement.movement_type).label}: {label}"[:255]


def _void(txn: FinancialTransaction, user) -> None:
    txn.voided_at = timezone.now()
    txn.voided_by = user
    txn.save(update_fields=["voided_at", "voided_by", "updated_at"])
    audit.info(
        "transaction.voided farm=%s txn=%s source=livestock user=%s", txn.farm_id, txn.pk, user.pk
    )


def movement_price(movement: LivestockMovement):
    return linked_amount(movement)


def sync_linked_entry(record, amount, *, kind, category, description, user) -> None:
    """Make ``record.transaction`` (one-to-one) match ``amount``; None voids and unlinks it."""
    linked = record.transaction
    if linked is not None and linked.voided_at is not None:
        linked = None

    if amount is None:
        if linked is not None:
            _void(linked, user)
        if record.transaction_id is not None:
            record.transaction = None
            record.save(update_fields=["transaction", "updated_at"])
        return

    values = {
        "kind": kind,
        "category": category,
        "amount_rwf": amount,
        "date": record.date,
        "description": description[:255],
        "source": TransactionSource.LIVESTOCK,
    }
    if linked is None:
        linked = FinancialTransaction.objects.create(farm=record.farm, created_by=user, **values)
        record.transaction = linked
        record.save(update_fields=["transaction", "updated_at"])
        action = "created"
    else:
        for field, value in values.items():
            setattr(linked, field, value)
        linked.save()
        action = "updated"
    audit.info(
        "transaction.%s farm=%s txn=%s source=livestock record=%s:%s amount=%s user=%s",
        action,
        linked.farm_id,
        linked.pk,
        type(record).__name__,
        record.pk,
        amount,
        user.pk,
    )


def linked_amount(record):
    linked = record.transaction
    if linked is None or linked.voided_at is not None:
        return None
    return linked.amount_rwf


def sync_price(movement: LivestockMovement, price, user) -> None:
    """Make the movement's linked Finance entry match ``price`` (None removes it)."""
    if price is not None and movement.movement_type not in PRICED_TYPES:
        raise ValidationError({"price_rwf": [_("Only purchases and sales have a price.")]})
    purchase = movement.movement_type == MovementType.PURCHASE
    sync_linked_entry(
        movement,
        price,
        kind=TransactionKind.EXPENSE if purchase else TransactionKind.INCOME,
        category=(
            TransactionCategory.LIVESTOCK_PURCHASE
            if purchase
            else TransactionCategory.LIVESTOCK_SALE
        ),
        description=_describe(movement),
        user=user,
    )


# --- Batches ----------------------------------------------------------------------------------
def batch_count(batch: AnimalBatch, exclude_pk=None) -> int:
    qs = LivestockMovement.objects.filter(batch=batch)
    if exclude_pk is not None:
        qs = qs.exclude(pk=exclude_pk)
    return qs.aggregate(total=Sum("count_change"))["total"] or 0


def _lock(batch: AnimalBatch) -> None:
    AnimalBatch.objects.select_for_update().filter(pk=batch.pk).first()


def _check_not_negative(batch: AnimalBatch, change: int, exclude_pk=None) -> None:
    current = batch_count(batch, exclude_pk=exclude_pk)
    if current + change < 0:
        raise ValidationError({"count": [NEGATIVE_COUNT.format(count=current)]})


@transaction.atomic
def create_batch(data: dict, origin: str, count: int, price, user) -> AnimalBatch:
    batch = AnimalBatch.objects.create(created_by=user, **data)
    movement = LivestockMovement.objects.create(
        farm=batch.farm,
        batch=batch,
        movement_type=origin,
        date=batch.started_on,
        count_change=count,
        created_by=user,
    )
    if price is not None:
        sync_price(movement, price, user)
    return batch


@transaction.atomic
def record_batch_movement(batch, movement_type, date, change, price, notes, user):
    _lock(batch)
    _check_not_negative(batch, change)
    movement = LivestockMovement.objects.create(
        farm=batch.farm,
        batch=batch,
        movement_type=movement_type,
        date=date,
        count_change=change,
        notes=notes,
        created_by=user,
    )
    if price is not None:
        sync_price(movement, price, user)
    return movement


@transaction.atomic
def update_movement(movement: LivestockMovement, changes: dict, price_given: bool, price, user):
    if movement.batch_id:
        _lock(movement.batch)
        new_change = changes.get("count_change", movement.count_change)
        _check_not_negative(movement.batch, new_change, exclude_pk=movement.pk)
    for field, value in changes.items():
        setattr(movement, field, value)
    movement.save()
    if price_given:
        sync_price(movement, price, user)
    elif movement.transaction_id is not None:
        sync_price(movement, movement_price(movement), user)  # refresh date/description
    return movement


@transaction.atomic
def delete_movement(movement: LivestockMovement, user) -> None:
    if movement.batch_id:
        _lock(movement.batch)
        if movement.count_change > 0:
            _check_not_negative(movement.batch, 0, exclude_pk=movement.pk)
        if (
            not LivestockMovement.objects.filter(batch=movement.batch)
            .exclude(pk=movement.pk)
            .exists()
        ):
            raise ValidationError(
                {"detail": _("A batch keeps at least one movement. Delete the batch instead.")}
            )
    else:
        animal = Animal.objects.select_for_update().get(pk=movement.animal_id)
        if movement.count_change > 0:
            raise ValidationError(
                {"detail": _("An animal's arrival cannot be removed. Delete the animal instead.")}
            )
        animal.status = AnimalStatus.ACTIVE
        animal.save(update_fields=["status", "updated_at"])
    if movement.transaction is not None and movement.transaction.voided_at is None:
        _void(movement.transaction, user)
    movement.delete()


# --- Individual animals -----------------------------------------------------------------------
@transaction.atomic
def register_animal(data: dict, origin: str, arrived_on, price, user) -> Animal:
    animal = Animal.objects.create(created_by=user, **data)
    movement = LivestockMovement.objects.create(
        farm=animal.farm,
        animal=animal,
        movement_type=origin,
        date=arrived_on,
        count_change=1,
        created_by=user,
    )
    if price is not None:
        sync_price(movement, price, user)
    return animal


@transaction.atomic
def record_departure(animal: Animal, movement_type, date, price, notes, user) -> LivestockMovement:
    animal = Animal.objects.select_for_update().get(pk=animal.pk)
    if animal.status != AnimalStatus.ACTIVE:
        raise ValidationError({"detail": _("This animal is no longer on the farm.")})
    arrival = animal.movements.filter(count_change__gt=0).first()
    if arrival and date < arrival.date:
        raise ValidationError({"date": [_("This date is before the animal arrived on the farm.")]})
    movement = LivestockMovement.objects.create(
        farm=animal.farm,
        animal=animal,
        movement_type=movement_type,
        date=date,
        count_change=-1,
        notes=notes,
        created_by=user,
    )
    animal.status = EXIT_STATUS[movement_type]
    animal.save(update_fields=["status", "updated_at"])
    if price is not None:
        sync_price(movement, price, user)
    return movement


@transaction.atomic
def delete_record(target, user) -> None:
    """Delete an animal or batch that has nothing but its arrival; its price entry is voided."""
    movements = list(target.movements.select_related("transaction"))
    if len(movements) > 1:
        raise ValidationError(
            {"detail": _("This has recorded movements. Record a sale, death or transfer instead.")}
        )
    for related in ("health_records", "feeding_records", "production_records", "breeding_records"):
        manager = getattr(target, related, None)
        if manager is not None and manager.exists():
            raise ValidationError(
                {"detail": _("This has care records. Record a sale, death or transfer instead.")}
            )
    for movement in movements:
        if movement.transaction is not None and movement.transaction.voided_at is None:
            _void(movement.transaction, user)
    target.delete()


def is_arrival(movement_type: str) -> bool:
    return movement_type in IN_TYPES

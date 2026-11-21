"""Posting crop-input costs to Finance (DEC-25).

An input with a cost owns exactly one linked expense entry (``CropInput.transaction``, one-to-one).
Editing the input updates that entry; removing the cost or deleting the input voids it. The
entry can't be edited or voided from Finance itself, so the two never disagree and the cost is
never counted twice.
"""

import logging

from django.db import transaction
from django.utils import timezone

from apps.crops.models import CropInput, InputType
from apps.farms.models import (
    FinancialTransaction,
    TransactionCategory,
    TransactionKind,
    TransactionSource,
)

audit = logging.getLogger("agrilink.audit")

EXPENSE_CATEGORY = {
    InputType.SEED: TransactionCategory.SEEDS,
    InputType.FERTILIZER: TransactionCategory.FERTILIZER,
    InputType.MANURE: TransactionCategory.FERTILIZER,
    InputType.PESTICIDE: TransactionCategory.PESTICIDES,
    InputType.HERBICIDE: TransactionCategory.PESTICIDES,
    InputType.OTHER: TransactionCategory.OTHER_EXPENSE,
}


def _description(item: CropInput) -> str:
    quantity = f"{item.quantity.normalize():f}"
    crop = item.cycle.crop_type.name
    return f"{item.product_name}, {quantity} {item.unit} ({crop})"[:255]


def _void(txn: FinancialTransaction, user) -> None:
    txn.voided_at = timezone.now()
    txn.voided_by = user
    txn.save(update_fields=["voided_at", "voided_by", "updated_at"])
    audit.info(
        "transaction.voided farm=%s txn=%s source=crop_input user=%s", txn.farm_id, txn.pk, user.pk
    )


@transaction.atomic
def sync_input_cost(item: CropInput, cost, user) -> None:
    """Make the linked Finance entry match ``cost`` (a Decimal, or None for "no cost")."""
    linked = item.transaction
    if linked is not None and linked.voided_at is not None:
        linked = None

    if cost is None:
        if linked is not None:
            _void(linked, user)
        if item.transaction_id is not None:
            item.transaction = None
            item.save(update_fields=["transaction", "updated_at"])
        return

    values = {
        "kind": TransactionKind.EXPENSE,
        "category": EXPENSE_CATEGORY[item.input_type],
        "amount_rwf": cost,
        "date": item.date,
        "description": _description(item),
        "plot": item.cycle.plot,
        "planting_cycle": item.cycle,
        "source": TransactionSource.CROP_INPUT,
    }
    if linked is None:
        linked = FinancialTransaction.objects.create(
            farm=item.cycle.farm, created_by=user, **values
        )
        item.transaction = linked
        item.save(update_fields=["transaction", "updated_at"])
        audit.info(
            "transaction.created farm=%s txn=%s source=crop_input input=%s amount=%s user=%s",
            linked.farm_id,
            linked.pk,
            item.pk,
            cost,
            user.pk,
        )
    else:
        for field, value in values.items():
            setattr(linked, field, value)
        linked.save()
        audit.info(
            "transaction.updated farm=%s txn=%s source=crop_input input=%s amount=%s user=%s",
            linked.farm_id,
            linked.pk,
            item.pk,
            cost,
            user.pk,
        )


@transaction.atomic
def delete_input(item: CropInput, user) -> None:
    """Delete an input; its Finance entry is voided (kept as evidence), not deleted."""
    linked = item.transaction
    if linked is not None and linked.voided_at is None:
        _void(linked, user)
    item.delete()


def input_cost(item: CropInput):
    """The input's current cost (from its active linked entry), or None."""
    linked = item.transaction
    if linked is None or linked.voided_at is not None:
        return None
    return linked.amount_rwf

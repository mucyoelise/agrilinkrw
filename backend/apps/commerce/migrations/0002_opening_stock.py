"""Give every existing listing an opening stock movement equal to its current quantity, so the
ledger balance matches ``Listing.quantity`` from the start (DEC-41)."""

from django.db import migrations


def forwards(apps, schema_editor):
    Listing = apps.get_model("marketplace", "Listing")
    StockMovement = apps.get_model("commerce", "StockMovement")
    movements = [
        StockMovement(
            listing_id=listing.pk,
            kind="initial",
            quantity_change=listing.quantity,
            balance_after=listing.quantity,
            note="Opening quantity (Phase 5 migration)",
        )
        for listing in Listing.objects.filter(quantity__gt=0).only("pk", "quantity")
    ]
    StockMovement.objects.bulk_create(movements, batch_size=500)


def backwards(apps, schema_editor):
    apps.get_model("commerce", "StockMovement").objects.filter(kind="initial").delete()


class Migration(migrations.Migration):
    dependencies = [("commerce", "0001_initial")]

    operations = [migrations.RunPython(forwards, backwards)]

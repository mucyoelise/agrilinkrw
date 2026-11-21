"""Seed the platform species catalog (DEC-29). Data is frozen here, not imported from the app."""

from django.db import migrations

SPECIES = [
    ('Cattle', 'individual'),
    ('Goat', 'individual'),
    ('Sheep', 'individual'),
    ('Pig', 'individual'),
    ('Chicken', 'batch'),
    ('Duck', 'batch'),
    ('Turkey', 'batch'),
    ('Rabbit', 'batch'),
    ('Fish', 'batch'),
]


def seed(apps, schema_editor):
    Species = apps.get_model("livestock", "Species")
    for name, tracking in SPECIES:
        Species.objects.get_or_create(name=name, farm=None, defaults={"default_tracking": tracking})


def unseed(apps, schema_editor):
    Species = apps.get_model("livestock", "Species")
    Species.objects.filter(
        farm=None, name__in=[name for name, _ in SPECIES], animals=None, batches=None
    ).delete()


class Migration(migrations.Migration):
    dependencies = [("livestock", "0001_initial")]

    operations = [migrations.RunPython(seed, unseed)]

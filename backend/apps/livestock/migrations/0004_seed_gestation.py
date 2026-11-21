"""Typical gestation lengths for catalog species (DEC-31), used to suggest expected birth dates.

Approximate averages; farmers can always enter their own expected date.
"""

from django.db import migrations

GESTATION_DAYS = {"Cattle": 283, "Goat": 150, "Sheep": 147, "Pig": 114, "Rabbit": 31}


def seed(apps, schema_editor):
    Species = apps.get_model("livestock", "Species")
    for name, days in GESTATION_DAYS.items():
        Species.objects.filter(farm=None, name=name).update(gestation_days=days)


def unseed(apps, schema_editor):
    Species = apps.get_model("livestock", "Species")
    Species.objects.filter(farm=None, name__in=list(GESTATION_DAYS)).update(gestation_days=None)


class Migration(migrations.Migration):
    dependencies = [("livestock", "0003_animal_care")]

    operations = [migrations.RunPython(seed, unseed)]

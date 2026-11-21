"""Derived livestock counts, computed from saved records on every request (DEC-28)."""

from django.db.models import Count, Sum
from django.db.models.functions import Coalesce

from apps.livestock.models import (
    Animal,
    AnimalBatch,
    AnimalStatus,
    LivestockMovement,
    Species,
)


def livestock_counts(farm) -> dict:
    """Head counts per species: active animals + batch counts (never the same animal twice)."""
    rows: dict[int, dict] = {}

    def row(species: Species) -> dict:
        return rows.setdefault(
            species.pk,
            {"species": {"id": species.pk, "name": species.name}, "animals": 0, "in_batches": 0},
        )

    animals = (
        Animal.objects.filter(farm=farm, status=AnimalStatus.ACTIVE)
        .values("species")
        .annotate(n=Count("id"))
    )
    species_by_id = {s.pk: s for s in Species.objects.available_to(farm)}
    for item in animals:
        row(species_by_id[item["species"]])["animals"] = item["n"]
    batches = (
        LivestockMovement.objects.filter(farm=farm, batch__isnull=False)
        .values("batch__species")
        .annotate(n=Sum("count_change"))
    )
    for item in batches:
        row(species_by_id[item["batch__species"]])["in_batches"] = item["n"] or 0
    result = []
    for item in sorted(rows.values(), key=lambda r: r["species"]["name"]):
        item["total"] = item["animals"] + item["in_batches"]
        if item["total"]:
            result.append(item)
    return {
        "by_species": result,
        "head_count": sum(r["total"] for r in result),
        "animals": sum(r["animals"] for r in result),
        "active_batches": AnimalBatch.objects.filter(farm=farm)
        .annotate(current=Coalesce(Sum("movements__count_change"), 0))
        .filter(current__gt=0)
        .count(),
    }

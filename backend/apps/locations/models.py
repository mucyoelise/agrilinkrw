from django.db import models
from django.db.models import Q


class AreaLevel(models.TextChoices):
    PROVINCE = "province", "Province"
    DISTRICT = "district", "District"
    SECTOR = "sector", "Sector"
    CELL = "cell", "Cell"
    VILLAGE = "village", "Village"


LEVEL_ORDER = [
    AreaLevel.PROVINCE,
    AreaLevel.DISTRICT,
    AreaLevel.SECTOR,
    AreaLevel.CELL,
    AreaLevel.VILLAGE,
]
PARENT_LEVEL = {child: parent for parent, child in zip(LEVEL_ORDER, LEVEL_ORDER[1:], strict=False)}


class AdministrativeArea(models.Model):
    """Rwanda administrative hierarchy: province > district > sector > cell > village (umudugudu).

    Provinces and districts are seeded by migration. Sectors, cells and villages are loaded from an
    authoritative dataset with ``manage.py import_rwanda_locations`` (see docs/decisions.md DEC-14).
    """

    level = models.CharField(max_length=10, choices=AreaLevel.choices)
    name = models.CharField(max_length=120)
    parent = models.ForeignKey(
        "self", null=True, blank=True, on_delete=models.PROTECT, related_name="children"
    )
    official_code = models.CharField(
        max_length=20,
        null=True,
        blank=True,
        unique=True,
        help_text="Code from the authoritative source dataset, when available.",
    )

    class Meta:
        ordering = ["name"]
        constraints = [
            models.UniqueConstraint(
                fields=["parent", "level", "name"], name="locations_area_unique_name_in_parent"
            ),
            models.UniqueConstraint(
                fields=["name"],
                condition=Q(parent__isnull=True),
                name="locations_area_unique_root_name",
            ),
            models.CheckConstraint(
                condition=(Q(level="province") & Q(parent__isnull=True))
                | (~Q(level="province") & Q(parent__isnull=False)),
                name="locations_area_only_provinces_are_roots",
            ),
        ]
        indexes = [models.Index(fields=["level", "parent"])]

    def __str__(self) -> str:
        return f"{self.name} ({self.get_level_display()})"

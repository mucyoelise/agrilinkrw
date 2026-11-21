"""Crop production records (Phase 3a): crop types, planting cycles, inputs and harvests.

Every record belongs to one farm, directly (crop types, cycles) or through its planting cycle
(inputs, harvests). Access always goes through the farm membership (apps/farms/access.py).
Money is never stored here: an input's cost is posted to Finance as one linked expense
(apps/crops/finance.py, DEC-25), so the same franc is never counted twice.
"""

from django.conf import settings
from django.db import models
from django.db.models import F, Q
from django.db.models.functions import Lower

from apps.farms.models import Farm, Plot


class CropCategory(models.TextChoices):
    CEREAL = "cereal", "Cereals"
    LEGUME = "legume", "Legumes and pulses"
    ROOT_TUBER = "root_tuber", "Roots and tubers"
    FRUIT = "fruit", "Fruits and bananas"
    VEGETABLE = "vegetable", "Vegetables"
    CASH_CROP = "cash_crop", "Cash crops"
    FODDER = "fodder", "Fodder and forage"
    OTHER = "other", "Other"


class CropTypeQuerySet(models.QuerySet):
    def available_to(self, farm: Farm):
        """The platform catalog plus the farm's own crop types."""
        return self.filter(Q(farm__isnull=True) | Q(farm=farm))


class CropType(models.Model):
    """A crop. ``farm`` is null for the platform catalog, set for a farm's own additions."""

    name = models.CharField(max_length=80)
    category = models.CharField(max_length=16, choices=CropCategory.choices)
    farm = models.ForeignKey(
        Farm, on_delete=models.PROTECT, null=True, blank=True, related_name="crop_types"
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    created_at = models.DateTimeField(auto_now_add=True)

    objects = CropTypeQuerySet.as_manager()

    class Meta:
        ordering = ["name", "id"]
        constraints = [
            models.UniqueConstraint(
                Lower("name"), "farm", name="crops_croptype_unique_name", nulls_distinct=False
            ),
            models.CheckConstraint(
                condition=Q(category__in=CropCategory.values), name="crops_croptype_category_valid"
            ),
        ]

    def __str__(self) -> str:
        return self.name


class Season(models.TextChoices):
    """Rwanda's agricultural seasons."""

    A = "A", "Season A (September–February)"
    B = "B", "Season B (March–July)"
    C = "C", "Season C (July–September)"


class CycleStatus(models.TextChoices):
    PLANNED = "planned", "Planned"
    GROWING = "growing", "Growing"
    HARVESTED = "harvested", "Harvested / finished"
    FAILED = "failed", "Failed / lost"


class PlantingCycle(models.Model):
    """One crop grown on one plot, from planting to the end of harvesting."""

    farm = models.ForeignKey(Farm, on_delete=models.PROTECT, related_name="planting_cycles")
    plot = models.ForeignKey(Plot, on_delete=models.PROTECT, related_name="planting_cycles")
    crop_type = models.ForeignKey(CropType, on_delete=models.PROTECT, related_name="cycles")
    variety = models.CharField(max_length=120, blank=True, default="")
    season_year = models.PositiveSmallIntegerField(null=True, blank=True)
    season = models.CharField(max_length=1, choices=Season.choices, blank=True, default="")
    planting_date = models.DateField()
    expected_harvest_date = models.DateField(null=True, blank=True)
    ended_on = models.DateField(null=True, blank=True)
    status = models.CharField(
        max_length=16, choices=CycleStatus.choices, default=CycleStatus.GROWING
    )
    notes = models.TextField(blank=True, default="", max_length=2000)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name="+"
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-planting_date", "-id"]
        indexes = [models.Index(fields=["farm", "status"], name="crops_cycle_farm_status")]
        constraints = [
            models.CheckConstraint(
                condition=Q(status__in=CycleStatus.values), name="crops_cycle_status_valid"
            ),
            models.CheckConstraint(
                condition=(
                    Q(season="", season_year__isnull=True)
                    | (Q(season__in=Season.values) & Q(season_year__isnull=False))
                ),
                name="crops_cycle_season_complete",
            ),
            models.CheckConstraint(
                condition=Q(expected_harvest_date__isnull=True)
                | Q(expected_harvest_date__gte=F("planting_date")),
                name="crops_cycle_expected_after_planting",
            ),
            models.CheckConstraint(
                condition=Q(ended_on__isnull=True) | Q(ended_on__gte=F("planting_date")),
                name="crops_cycle_end_after_planting",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.crop_type} on {self.plot} ({self.planting_date})"

    @property
    def season_label(self) -> str:
        return f"{self.season_year}{self.season}" if self.season else ""


class InputType(models.TextChoices):
    SEED = "seed", "Seeds and seedlings"
    FERTILIZER = "fertilizer", "Fertilizer"
    MANURE = "manure", "Manure or compost"
    PESTICIDE = "pesticide", "Pesticide or fungicide"
    HERBICIDE = "herbicide", "Herbicide"
    OTHER = "other", "Other input"


class InputUnit(models.TextChoices):
    KG = "kg", "kg"
    G = "g", "g"
    LITRE = "litre", "litres"
    ML = "ml", "ml"
    BAG = "bag", "bags"
    SACHET = "sachet", "sachets"
    PIECE = "piece", "pieces"


class CropInput(models.Model):
    """Seed, fertilizer, pesticide... used on a planting cycle. Its cost lives in Finance."""

    cycle = models.ForeignKey(PlantingCycle, on_delete=models.PROTECT, related_name="inputs")
    date = models.DateField()
    input_type = models.CharField(max_length=16, choices=InputType.choices)
    product_name = models.CharField(max_length=120)
    quantity = models.DecimalField(max_digits=12, decimal_places=3)
    unit = models.CharField(max_length=8, choices=InputUnit.choices)
    # The linked Finance entry holding this input's cost (null when no cost was recorded).
    transaction = models.OneToOneField(
        "farms.FinancialTransaction",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="crop_input",
    )
    notes = models.CharField(max_length=500, blank=True, default="")
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name="+"
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-date", "-id"]
        constraints = [
            models.CheckConstraint(
                condition=Q(quantity__gt=0), name="crops_input_quantity_positive"
            ),
            models.CheckConstraint(
                condition=Q(input_type__in=InputType.values), name="crops_input_type_valid"
            ),
            models.CheckConstraint(
                condition=Q(unit__in=InputUnit.values), name="crops_input_unit_valid"
            ),
        ]

    def __str__(self) -> str:
        return f"{self.product_name} {self.quantity} {self.unit}"


class HarvestUnit(models.TextChoices):
    KG = "kg", "kg"
    TONNE = "tonne", "tonnes"
    BAG = "bag", "bags"
    CRATE = "crate", "crates"
    BUNCH = "bunch", "bunches"
    PIECE = "piece", "pieces"


class Harvest(models.Model):
    """A harvest from a planting cycle. A cycle may be harvested several times."""

    cycle = models.ForeignKey(PlantingCycle, on_delete=models.PROTECT, related_name="harvests")
    date = models.DateField()
    quantity = models.DecimalField(max_digits=12, decimal_places=3)
    unit = models.CharField(max_length=8, choices=HarvestUnit.choices)
    notes = models.CharField(max_length=500, blank=True, default="")
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name="+"
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-date", "-id"]
        constraints = [
            models.CheckConstraint(
                condition=Q(quantity__gt=0), name="crops_harvest_quantity_positive"
            ),
            models.CheckConstraint(
                condition=Q(unit__in=HarvestUnit.values), name="crops_harvest_unit_valid"
            ),
        ]

    def __str__(self) -> str:
        return f"{self.quantity} {self.unit} ({self.date})"

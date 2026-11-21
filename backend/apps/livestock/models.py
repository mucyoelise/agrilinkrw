"""Livestock register (Phase 3b): species, individual animals, batches and the movement ledger.

Counting rules (DEC-28):
- An animal is tracked **either** individually (``Animal``) **or** as part of a batch count
  (``AnimalBatch``), never both, so totals cannot double-count.
- Every arrival or departure is a ``LivestockMovement`` with a signed ``count_change``. A batch's
  current count is the sum of its movements and is never stored or edited directly. An animal is
  present while it has no exit movement.
- A movement's price lives in Finance as one linked entry (DEC-25), never here.
"""

from django.conf import settings
from django.db import models
from django.db.models import Q
from django.db.models.functions import Lower

from apps.farms.models import Farm


class Tracking(models.TextChoices):
    INDIVIDUAL = "individual", "Individually (one record per animal)"
    BATCH = "batch", "As a group (batch / flock count)"


class SpeciesQuerySet(models.QuerySet):
    def available_to(self, farm: Farm):
        return self.filter(Q(farm__isnull=True) | Q(farm=farm))


class Species(models.Model):
    """A kind of animal. ``farm`` is null for the platform catalog, set for a farm's additions."""

    name = models.CharField(max_length=80)
    default_tracking = models.CharField(max_length=16, choices=Tracking.choices)
    farm = models.ForeignKey(
        Farm, on_delete=models.PROTECT, null=True, blank=True, related_name="species"
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    created_at = models.DateTimeField(auto_now_add=True)

    objects = SpeciesQuerySet.as_manager()

    class Meta:
        ordering = ["name", "id"]
        verbose_name_plural = "species"
        constraints = [
            models.UniqueConstraint(
                Lower("name"), "farm", name="livestock_species_unique_name", nulls_distinct=False
            ),
            models.CheckConstraint(
                condition=Q(default_tracking__in=Tracking.values),
                name="livestock_species_tracking_valid",
            ),
        ]

    def __str__(self) -> str:
        return self.name


class Sex(models.TextChoices):
    FEMALE = "female", "Female"
    MALE = "male", "Male"
    UNKNOWN = "unknown", "Unknown"


class AnimalStatus(models.TextChoices):
    ACTIVE = "active", "On the farm"
    SOLD = "sold", "Sold"
    DEAD = "dead", "Died"
    SLAUGHTERED = "slaughtered", "Slaughtered"
    TRANSFERRED = "transferred", "Transferred out"


class Animal(models.Model):
    """One individually identified animal, e.g. Cow #015."""

    farm = models.ForeignKey(Farm, on_delete=models.PROTECT, related_name="animals")
    species = models.ForeignKey(Species, on_delete=models.PROTECT, related_name="animals")
    tag = models.CharField(max_length=40, help_text="Ear tag or farm number, unique in the farm.")
    name = models.CharField(max_length=80, blank=True, default="")
    breed = models.CharField(max_length=80, blank=True, default="")
    sex = models.CharField(max_length=8, choices=Sex.choices, default=Sex.UNKNOWN)
    birth_date = models.DateField(null=True, blank=True)
    birth_date_estimated = models.BooleanField(default=False)
    mother = models.ForeignKey(
        "self", on_delete=models.SET_NULL, null=True, blank=True, related_name="offspring"
    )
    # Kept in step with the exit movement (see apps/livestock/services.py).
    status = models.CharField(
        max_length=16, choices=AnimalStatus.choices, default=AnimalStatus.ACTIVE
    )
    notes = models.TextField(blank=True, default="", max_length=2000)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name="+"
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["tag", "id"]
        indexes = [models.Index(fields=["farm", "status"], name="livestock_animal_farm_status")]
        constraints = [
            models.UniqueConstraint(Lower("tag"), "farm", name="livestock_animal_unique_tag"),
            models.CheckConstraint(
                condition=Q(sex__in=Sex.values), name="livestock_animal_sex_valid"
            ),
            models.CheckConstraint(
                condition=Q(status__in=AnimalStatus.values), name="livestock_animal_status_valid"
            ),
            models.CheckConstraint(
                condition=~Q(mother=models.F("pk")), name="livestock_animal_not_own_mother"
            ),
        ]

    def __str__(self) -> str:
        return f"{self.species} #{self.tag}"


class AnimalBatch(models.Model):
    """A group counted together, e.g. a flock of 200 layers. Its count comes from movements."""

    farm = models.ForeignKey(Farm, on_delete=models.PROTECT, related_name="animal_batches")
    species = models.ForeignKey(Species, on_delete=models.PROTECT, related_name="batches")
    name = models.CharField(
        max_length=80, help_text="e.g. 'Layers house 1' or 'Broilers Nov 2026'."
    )
    purpose = models.CharField(max_length=80, blank=True, default="")
    started_on = models.DateField()
    notes = models.TextField(blank=True, default="", max_length=2000)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name="+"
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-started_on", "-id"]
        verbose_name_plural = "animal batches"
        constraints = [
            models.UniqueConstraint(Lower("name"), "farm", name="livestock_batch_unique_name"),
        ]

    def __str__(self) -> str:
        return self.name


class MovementType(models.TextChoices):
    PURCHASE = "purchase", "Bought"
    BIRTH = "birth", "Born / hatched on the farm"
    TRANSFER_IN = "transfer_in", "Received from elsewhere"
    SALE = "sale", "Sold"
    DEATH = "death", "Died"
    SLAUGHTER = "slaughter", "Slaughtered for use"
    TRANSFER_OUT = "transfer_out", "Given or moved away"
    CORRECTION = "correction", "Count correction"


IN_TYPES = frozenset({MovementType.PURCHASE, MovementType.BIRTH, MovementType.TRANSFER_IN})
OUT_TYPES = frozenset(
    {MovementType.SALE, MovementType.DEATH, MovementType.SLAUGHTER, MovementType.TRANSFER_OUT}
)
EXIT_STATUS = {
    MovementType.SALE: AnimalStatus.SOLD,
    MovementType.DEATH: AnimalStatus.DEAD,
    MovementType.SLAUGHTER: AnimalStatus.SLAUGHTERED,
    MovementType.TRANSFER_OUT: AnimalStatus.TRANSFERRED,
}
PRICED_TYPES = frozenset({MovementType.PURCHASE, MovementType.SALE})


class LivestockMovement(models.Model):
    """An arrival or departure of one animal, or a change in a batch's count."""

    farm = models.ForeignKey(Farm, on_delete=models.PROTECT, related_name="livestock_movements")
    animal = models.ForeignKey(
        Animal, on_delete=models.CASCADE, null=True, blank=True, related_name="movements"
    )
    batch = models.ForeignKey(
        AnimalBatch, on_delete=models.CASCADE, null=True, blank=True, related_name="movements"
    )
    movement_type = models.CharField(max_length=16, choices=MovementType.choices)
    date = models.DateField()
    count_change = models.IntegerField(help_text="+ arrivals, - departures; ±1 for an animal.")
    transaction = models.OneToOneField(
        "farms.FinancialTransaction",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="livestock_movement",
    )
    notes = models.CharField(max_length=500, blank=True, default="")
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name="+"
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-date", "-id"]
        indexes = [models.Index(fields=["farm", "date"], name="livestock_move_farm_date")]
        constraints = [
            models.CheckConstraint(
                condition=(
                    Q(animal__isnull=False, batch__isnull=True)
                    | Q(animal__isnull=True, batch__isnull=False)
                ),
                name="livestock_move_one_target",
            ),
            models.CheckConstraint(
                condition=(
                    Q(movement_type__in=sorted(IN_TYPES), count_change__gt=0)
                    | Q(movement_type__in=sorted(OUT_TYPES), count_change__lt=0)
                    | (Q(movement_type=MovementType.CORRECTION) & ~Q(count_change=0))
                ),
                name="livestock_move_sign_matches_type",
            ),
            models.CheckConstraint(
                condition=Q(animal__isnull=True)
                | (Q(count_change__in=[1, -1]) & ~Q(movement_type=MovementType.CORRECTION)),
                name="livestock_move_animal_single",
            ),
            # At most one arrival and one departure per individual animal.
            models.UniqueConstraint(
                "animal",
                condition=Q(animal__isnull=False, count_change__gt=0),
                name="livestock_move_one_entry_per_animal",
            ),
            models.UniqueConstraint(
                "animal",
                condition=Q(animal__isnull=False, count_change__lt=0),
                name="livestock_move_one_exit_per_animal",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.movement_type} {self.count_change:+d} ({self.date})"

    @property
    def target(self):
        return self.animal or self.batch

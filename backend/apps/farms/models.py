from decimal import Decimal

from django.conf import settings
from django.db import models
from django.db.models import Q
from django.db.models.functions import Lower

from apps.locations.models import AdministrativeArea


class FarmType(models.TextChoices):
    CROP = "crop", "Crop farm"
    LIVESTOCK = "livestock", "Livestock farm"
    MIXED = "mixed", "Crop and livestock"


class FarmRole(models.TextChoices):
    OWNER = "owner", "Owner"
    MANAGER = "manager", "Manager"
    WORKER = "worker", "Worker"


class FarmQuerySet(models.QuerySet):
    def active(self):
        return self.filter(archived_at__isnull=True)

    def for_user(self, user):
        """Farms where ``user`` holds a membership. The single entry point for farm access."""
        if not user or not user.is_authenticated:
            return self.none()
        return self.active().filter(memberships__user=user)


class Farm(models.Model):
    name = models.CharField(max_length=120)
    farm_type = models.CharField(max_length=16, choices=FarmType.choices)
    description = models.TextField(blank=True, default="", max_length=2000)
    area_hectares = models.DecimalField(
        max_digits=10,
        decimal_places=4,
        null=True,
        blank=True,
        help_text="Approximate total farm size in hectares (optional).",
    )
    # Location: district required; lower levels optional (available once imported).
    district = models.ForeignKey(
        AdministrativeArea,
        on_delete=models.PROTECT,
        related_name="+",
        limit_choices_to={"level": "district"},
    )
    sector = models.ForeignKey(
        AdministrativeArea,
        on_delete=models.PROTECT,
        related_name="+",
        null=True,
        blank=True,
        limit_choices_to={"level": "sector"},
    )
    cell = models.ForeignKey(
        AdministrativeArea,
        on_delete=models.PROTECT,
        related_name="+",
        null=True,
        blank=True,
        limit_choices_to={"level": "cell"},
    )
    village = models.ForeignKey(
        AdministrativeArea,
        on_delete=models.PROTECT,
        related_name="+",
        null=True,
        blank=True,
        limit_choices_to={"level": "village"},
    )
    location_details = models.CharField(
        max_length=255,
        blank=True,
        default="",
        help_text="Landmark or directions, e.g. 'near Rugende market'.",
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name="+"
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    # Soft delete: farm records (and later financial/health history) are never cascade-deleted.
    archived_at = models.DateTimeField(null=True, blank=True)

    objects = FarmQuerySet.as_manager()

    class Meta:
        ordering = ["name", "id"]
        constraints = [
            models.CheckConstraint(
                condition=Q(area_hectares__isnull=True) | Q(area_hectares__gt=0),
                name="farms_farm_area_positive",
            ),
            models.CheckConstraint(
                condition=Q(cell__isnull=True) | Q(sector__isnull=False),
                name="farms_farm_cell_requires_sector",
            ),
            models.CheckConstraint(
                condition=Q(village__isnull=True) | Q(cell__isnull=False),
                name="farms_farm_village_requires_cell",
            ),
        ]

    def __str__(self) -> str:
        return self.name

    @property
    def province(self) -> AdministrativeArea:
        return self.district.parent


class FarmMembership(models.Model):
    farm = models.ForeignKey(Farm, on_delete=models.CASCADE, related_name="memberships")
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="farm_memberships"
    )
    role = models.CharField(max_length=16, choices=FarmRole.choices)
    added_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name="+"
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["farm", "created_at", "id"]
        constraints = [
            models.UniqueConstraint(fields=["farm", "user"], name="farms_membership_unique_user"),
        ]

    def __str__(self) -> str:
        return f"{self.user} @ {self.farm} ({self.role})"


# --- Phase 2: plots, activities and basic finance --------------------------------------------
# Every record below belongs to exactly one farm and is only reachable through that farm's
# membership (apps/farms/access.py). Farm foreign keys use PROTECT: farms are archived, never
# deleted, and records must not disappear through a cascade.


class AreaUnit(models.TextChoices):
    HECTARE = "hectare", "Hectares"
    ARE = "are", "Ares"
    SQUARE_METRE = "square_metre", "Square metres"


# Exact conversion factors (these units are commensurable; nothing is approximated).
HECTARES_PER_UNIT = {
    AreaUnit.HECTARE: Decimal("1"),
    AreaUnit.ARE: Decimal("0.01"),
    AreaUnit.SQUARE_METRE: Decimal("0.0001"),
}


class Plot(models.Model):
    """A field or plot inside a farm. Archived instead of deleted (crop cycles will refer to it)."""

    farm = models.ForeignKey(Farm, on_delete=models.PROTECT, related_name="plots")
    name = models.CharField(max_length=120)
    area_value = models.DecimalField(max_digits=12, decimal_places=4)
    area_unit = models.CharField(max_length=16, choices=AreaUnit.choices)
    notes = models.TextField(blank=True, default="", max_length=1000)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name="+"
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    archived_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["name", "id"]
        constraints = [
            models.CheckConstraint(condition=Q(area_value__gt=0), name="farms_plot_area_positive"),
            models.CheckConstraint(
                condition=Q(area_unit__in=AreaUnit.values), name="farms_plot_area_unit_valid"
            ),
            models.UniqueConstraint(
                Lower("name"),
                "farm",
                condition=Q(archived_at__isnull=True),
                name="farms_plot_unique_active_name",
            ),
        ]

    def __str__(self) -> str:
        return self.name

    @property
    def area_hectares(self) -> Decimal:
        return self.area_value * HECTARES_PER_UNIT[self.area_unit]


class ActivityCategory(models.TextChoices):
    LAND_PREPARATION = "land_preparation", "Land preparation"
    PLANTING = "planting", "Planting"
    FERTILIZING = "fertilizing", "Fertilizing"
    CROP_PROTECTION = "crop_protection", "Crop protection"
    WEEDING = "weeding", "Weeding"
    IRRIGATION = "irrigation", "Irrigation"
    HARVESTING = "harvesting", "Harvesting"
    ANIMAL_CARE = "animal_care", "Animal care"
    MAINTENANCE = "maintenance", "Maintenance"
    OTHER = "other", "Other"


class ActivityStatus(models.TextChoices):
    PLANNED = "planned", "Planned"
    DONE = "done", "Done"


class FarmActivity(models.Model):
    """Planned or completed farm work. Planned activities are the farm's tasks and calendar."""

    farm = models.ForeignKey(Farm, on_delete=models.PROTECT, related_name="activities")
    plot = models.ForeignKey(
        Plot, on_delete=models.PROTECT, null=True, blank=True, related_name="activities"
    )
    category = models.CharField(max_length=32, choices=ActivityCategory.choices)
    title = models.CharField(max_length=160)
    details = models.TextField(blank=True, default="", max_length=2000)
    date = models.DateField()
    status = models.CharField(
        max_length=16, choices=ActivityStatus.choices, default=ActivityStatus.PLANNED
    )
    completed_at = models.DateTimeField(null=True, blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name="+"
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-date", "-id"]
        indexes = [models.Index(fields=["farm", "date"], name="farms_activity_farm_date")]
        constraints = [
            models.CheckConstraint(
                condition=Q(category__in=ActivityCategory.values),
                name="farms_activity_category_valid",
            ),
            models.CheckConstraint(
                condition=Q(status__in=ActivityStatus.values), name="farms_activity_status_valid"
            ),
        ]

    def __str__(self) -> str:
        return f"{self.title} ({self.date})"


class TransactionKind(models.TextChoices):
    INCOME = "income", "Income"
    EXPENSE = "expense", "Expense"


class TransactionCategory(models.TextChoices):
    # Income
    CROP_SALE = "crop_sale", "Crop sale"
    LIVESTOCK_SALE = "livestock_sale", "Livestock sale"
    ANIMAL_PRODUCT_SALE = "animal_product_sale", "Milk, eggs or other animal products"
    SERVICE_INCOME = "service_income", "Services provided"
    OTHER_INCOME = "other_income", "Other income"
    # Expense
    SEEDS = "seeds", "Seeds and seedlings"
    FERTILIZER = "fertilizer", "Fertilizer"
    PESTICIDES = "pesticides", "Pesticides and crop protection"
    LIVESTOCK_PURCHASE = "livestock_purchase", "Animal purchase"
    FEED = "feed", "Animal feed"
    VETERINARY = "veterinary", "Veterinary care and medicine"
    LABOUR = "labour", "Labour"
    EQUIPMENT = "equipment", "Tools and equipment"
    TRANSPORT = "transport", "Transport"
    LAND_RENT = "land_rent", "Land rent"
    UTILITIES = "utilities", "Water and electricity"
    OTHER_EXPENSE = "other_expense", "Other expense"


INCOME_CATEGORIES = frozenset(
    {
        TransactionCategory.CROP_SALE,
        TransactionCategory.LIVESTOCK_SALE,
        TransactionCategory.ANIMAL_PRODUCT_SALE,
        TransactionCategory.SERVICE_INCOME,
        TransactionCategory.OTHER_INCOME,
    }
)
EXPENSE_CATEGORIES = frozenset(set(TransactionCategory) - INCOME_CATEGORIES)
CATEGORIES_BY_KIND = {
    TransactionKind.INCOME: INCOME_CATEGORIES,
    TransactionKind.EXPENSE: EXPENSE_CATEGORIES,
}


class TransactionSource(models.TextChoices):
    """Where an entry came from. Entries posted from another record are changed through it."""

    MANUAL = "manual", "Entered in Finance"
    CROP_INPUT = "crop_input", "Crop input"
    LIVESTOCK = "livestock", "Livestock purchase, sale or care"
    MARKETPLACE = "marketplace", "Marketplace order"
    TRANSPORT = "transport", "Transport job"


class FinancialTransactionQuerySet(models.QuerySet):
    def active(self):
        return self.filter(voided_at__isnull=True)


class FinancialTransaction(models.Model):
    """One income or expense entry in RWF (DEC-07). Voided instead of deleted, to keep evidence."""

    farm = models.ForeignKey(Farm, on_delete=models.PROTECT, related_name="transactions")
    kind = models.CharField(max_length=16, choices=TransactionKind.choices)
    category = models.CharField(max_length=32, choices=TransactionCategory.choices)
    amount_rwf = models.DecimalField(max_digits=14, decimal_places=2)
    date = models.DateField()
    description = models.CharField(max_length=255, blank=True, default="")
    plot = models.ForeignKey(
        Plot, on_delete=models.PROTECT, null=True, blank=True, related_name="transactions"
    )
    # Optional link to a planting cycle, for cycle/season costs, revenue and profit (Phase 3a).
    planting_cycle = models.ForeignKey(
        "crops.PlantingCycle",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="transactions",
    )
    source = models.CharField(
        max_length=16, choices=TransactionSource.choices, default=TransactionSource.MANUAL
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name="+"
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    voided_at = models.DateTimeField(null=True, blank=True)
    voided_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="+",
    )

    objects = FinancialTransactionQuerySet.as_manager()

    class Meta:
        ordering = ["-date", "-id"]
        indexes = [models.Index(fields=["farm", "date"], name="farms_txn_farm_date")]
        constraints = [
            models.CheckConstraint(condition=Q(amount_rwf__gt=0), name="farms_txn_amount_positive"),
            models.CheckConstraint(
                condition=(
                    Q(kind=TransactionKind.INCOME, category__in=sorted(INCOME_CATEGORIES))
                    | Q(kind=TransactionKind.EXPENSE, category__in=sorted(EXPENSE_CATEGORIES))
                ),
                name="farms_txn_category_matches_kind",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.kind} {self.amount_rwf} RWF ({self.date})"

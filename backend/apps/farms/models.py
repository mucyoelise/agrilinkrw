from django.conf import settings
from django.db import models
from django.db.models import Q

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

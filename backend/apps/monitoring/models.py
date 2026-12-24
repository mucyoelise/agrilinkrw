from django.conf import settings
from django.db import models
from django.db.models import Q


class ReviewDecision(models.Model):
    """History of the "Reviewed by AgriLink" badge (DEC-64): who gave or removed it, when and why.

    The badge itself stays on the shop or company (``review_status``, ``reviewed_at``,
    ``reviewed_by``). Those fields are cleared when a badge is removed; this record is kept.
    """

    shop = models.ForeignKey(
        "marketplace.SellerProfile",
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="review_decisions",
    )
    provider = models.ForeignKey(
        "transport.TransportProvider",
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="review_decisions",
    )
    approved = models.BooleanField(help_text="True: badge given. False: badge removed.")
    note = models.CharField(max_length=500, blank=True, default="")
    decided_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name="+"
    )
    decided_at = models.DateTimeField()

    class Meta:
        ordering = ["-decided_at", "-pk"]
        constraints = [
            models.CheckConstraint(
                condition=Q(shop__isnull=False, provider__isnull=True)
                | Q(shop__isnull=True, provider__isnull=False),
                name="monitoring_review_one_target",
            )
        ]

    def __str__(self) -> str:
        return f"{self.shop or self.provider}: {'approved' if self.approved else 'removed'}"

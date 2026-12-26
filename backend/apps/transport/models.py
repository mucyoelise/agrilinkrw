"""Transport (Phase 6a): provider profiles and transport requests (DEC-43 to DEC-46).

- A **provider** is one user's public transport service: business name, districts served,
  vehicle types. Like shops (DEC-34), no phone, email or personal name is ever public.
- A **request** goes requested → quoted → scheduled → picked_up → delivered, or ends declined
  (by the provider) or cancelled (either side, before pickup). Status is only what the provider
  records: there is no GPS or live tracking (task 06 §2).
- Each side may post a delivered job to one of their own farms' finance (like DEC-42).
"""

from django.conf import settings
from django.contrib.postgres.fields import ArrayField
from django.db import models
from django.db.models import Q
from django.db.models.functions import Lower

from apps.locations.models import AdministrativeArea
from apps.marketplace.models import MessageReaction, ReactionEmoji, ReviewStatus

MONEY = {"max_digits": 14, "decimal_places": 2}


class VehicleType(models.TextChoices):
    MOTORBIKE = "motorbike", "Motorbike"
    CAR = "car", "Car or pickup"
    SMALL_TRUCK = "small_truck", "Small truck (up to 3.5 t)"
    LARGE_TRUCK = "large_truck", "Large truck"
    REFRIGERATED = "refrigerated", "Refrigerated vehicle"
    LIVESTOCK = "livestock", "Livestock carrier"


class TransportProvider(models.Model):
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="transport_provider"
    )
    business_name = models.CharField(max_length=80)
    description = models.TextField(blank=True, default="", max_length=1000)
    base_district = models.ForeignKey(
        AdministrativeArea,
        on_delete=models.PROTECT,
        related_name="+",
        limit_choices_to={"level": "district"},
    )
    service_districts = models.ManyToManyField(
        AdministrativeArea, related_name="+", limit_choices_to={"level": "district"}
    )
    vehicle_types = ArrayField(models.CharField(max_length=16, choices=VehicleType.choices))
    max_load_kg = models.PositiveIntegerField(null=True, blank=True)
    accepting_requests = models.BooleanField(default=True)
    review_status = models.CharField(
        max_length=16, choices=ReviewStatus.choices, default=ReviewStatus.NOT_REVIEWED
    )
    reviewed_at = models.DateTimeField(null=True, blank=True)
    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    suspended_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["business_name", "id"]
        constraints = [
            models.UniqueConstraint(Lower("business_name"), name="transport_provider_name_unique"),
            models.CheckConstraint(
                condition=Q(review_status__in=ReviewStatus.values),
                name="transport_provider_review_valid",
            ),
            models.CheckConstraint(
                condition=~Q(vehicle_types=[]), name="transport_provider_has_vehicle"
            ),
        ]

    def __str__(self) -> str:
        return self.business_name


class RequestStatus(models.TextChoices):
    REQUESTED = "requested", "Waiting for a quote"
    QUOTED = "quoted", "Quote received"
    SCHEDULED = "scheduled", "Scheduled"
    PICKED_UP = "picked_up", "Picked up"
    DELIVERED = "delivered", "Delivered"
    DECLINED = "declined", "Declined by the provider"
    CANCELLED = "cancelled", "Cancelled"


OPEN_STATUSES = (RequestStatus.REQUESTED, RequestStatus.QUOTED, RequestStatus.SCHEDULED)


class TransportRequest(models.Model):
    requester = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="transport_requests"
    )
    provider = models.ForeignKey(
        TransportProvider, on_delete=models.PROTECT, related_name="requests"
    )
    # Optional: the marketplace order this delivery is for (requester must be a party to it).
    order = models.ForeignKey(
        "commerce.Order",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="transport_requests",
    )
    pickup_district = models.ForeignKey(
        AdministrativeArea, on_delete=models.PROTECT, related_name="+"
    )
    pickup_details = models.CharField(max_length=200, blank=True, default="")
    dropoff_district = models.ForeignKey(
        AdministrativeArea, on_delete=models.PROTECT, related_name="+"
    )
    dropoff_details = models.CharField(max_length=200, blank=True, default="")
    preferred_date = models.DateField()
    load_description = models.CharField(max_length=300)
    load_weight_kg = models.DecimalField(max_digits=10, decimal_places=1, null=True, blank=True)
    status = models.CharField(
        max_length=16, choices=RequestStatus.choices, default=RequestStatus.REQUESTED
    )
    quote_rwf = models.DecimalField(**MONEY, null=True, blank=True)
    quote_note = models.CharField(max_length=300, blank=True, default="")
    quoted_at = models.DateTimeField(null=True, blank=True)
    scheduled_at = models.DateTimeField(null=True, blank=True)
    picked_up_at = models.DateTimeField(null=True, blank=True)
    delivered_at = models.DateTimeField(null=True, blank=True)
    closed_at = models.DateTimeField(null=True, blank=True)  # declined or cancelled
    closed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    close_reason = models.CharField(max_length=300, blank=True, default="")
    requester_transaction = models.OneToOneField(
        "farms.FinancialTransaction",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="transport_as_requester",
    )
    provider_transaction = models.OneToOneField(
        "farms.FinancialTransaction",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="transport_as_provider",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        constraints = [
            models.CheckConstraint(
                condition=Q(status__in=RequestStatus.values), name="transport_request_status"
            ),
            models.CheckConstraint(
                condition=Q(quote_rwf__isnull=True) | Q(quote_rwf__gt=0),
                name="transport_quote_positive",
            ),
            models.CheckConstraint(
                condition=Q(load_weight_kg__isnull=True) | Q(load_weight_kg__gt=0),
                name="transport_weight_positive",
            ),
            models.CheckConstraint(
                condition=~Q(
                    status__in=[
                        RequestStatus.QUOTED,
                        RequestStatus.SCHEDULED,
                        RequestStatus.PICKED_UP,
                        RequestStatus.DELIVERED,
                    ]
                )
                | Q(quote_rwf__isnull=False, quoted_at__isnull=False),
                name="transport_quoted_has_price",
            ),
            models.CheckConstraint(
                condition=~Q(status=RequestStatus.DELIVERED)
                | Q(
                    scheduled_at__isnull=False,
                    picked_up_at__isnull=False,
                    delivered_at__isnull=False,
                ),
                name="transport_delivered_has_dates",
            ),
            models.CheckConstraint(
                condition=~Q(status__in=[RequestStatus.DECLINED, RequestStatus.CANCELLED])
                | Q(closed_at__isnull=False, picked_up_at__isnull=True),
                name="transport_closed_before_pickup",
            ),
            models.CheckConstraint(
                condition=Q(status=RequestStatus.DELIVERED)
                | Q(requester_transaction__isnull=True, provider_transaction__isnull=True),
                name="transport_finance_only_delivered",
            ),
        ]

    def __str__(self) -> str:
        return f"Transport request {self.pk}"


class TransportEventType(models.TextChoices):
    REQUESTED = "requested", "Request sent"
    QUOTED = "quoted", "Quote sent"
    ACCEPTED = "accepted", "Quote accepted"
    PICKED_UP = "picked_up", "Marked as picked up"
    DELIVERED = "delivered", "Marked as delivered"
    DECLINED = "declined", "Declined by the provider"
    CANCELLED = "cancelled", "Cancelled"
    FINANCE_POSTED = "finance_posted", "Recorded in farm finance"
    FINANCE_REMOVED = "finance_removed", "Removed from farm finance"


class TransportEvent(models.Model):
    """Audit trail of a request. Never edited or deleted."""

    request = models.ForeignKey(TransportRequest, on_delete=models.CASCADE, related_name="events")
    event = models.CharField(max_length=16, choices=TransportEventType.choices)
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    from_status = models.CharField(max_length=16, blank=True, default="")
    to_status = models.CharField(max_length=16, blank=True, default="")
    note = models.CharField(max_length=300, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at", "id"]
        constraints = [
            models.CheckConstraint(
                condition=Q(event__in=TransportEventType.values), name="transport_event_valid"
            ),
        ]

    def __str__(self) -> str:
        return f"{self.event} on request {self.request_id}"


class TransportChat(models.Model):
    """One private conversation per customer and transport company (DEC-68)."""

    customer = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="transport_chats"
    )
    provider = models.ForeignKey(TransportProvider, on_delete=models.PROTECT, related_name="chats")
    last_sender = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+"
    )
    customer_read_at = models.DateTimeField(null=True, blank=True)
    provider_read_at = models.DateTimeField(null=True, blank=True)
    # Moves with every message and with every step of a request between the two.
    last_message_at = models.DateTimeField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-last_message_at", "-id"]
        constraints = [
            models.UniqueConstraint(
                fields=["customer", "provider"], name="transport_chat_one_per_pair"
            ),
        ]

    def __str__(self) -> str:
        return f"Transport chat {self.pk}"


class TransportMessage(models.Model):
    chat = models.ForeignKey(TransportChat, on_delete=models.CASCADE, related_name="messages")
    sender = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    body = models.TextField(max_length=2000)
    reply_to = models.ForeignKey(
        "self", on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    # Copied from another chat; the original writer is never shown (DEC-71).
    forwarded = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at", "id"]

    def __str__(self) -> str:
        return f"Message {self.pk} in transport chat {self.chat_id}"


class TransportReaction(MessageReaction):
    message = models.ForeignKey(
        TransportMessage, on_delete=models.CASCADE, related_name="reactions"
    )

    class Meta(MessageReaction.Meta):
        constraints = [
            models.UniqueConstraint(fields=["message", "user"], name="transport_reaction_one_each"),
            models.CheckConstraint(
                condition=Q(emoji__in=ReactionEmoji.values), name="transport_reaction_emoji"
            ),
        ]

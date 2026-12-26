"""Marketplace (Phase 4): seller profiles, listings, photos and private inquiries.

Public data is an explicit projection (apps/marketplace/serializers.py): shop name, district,
listings and an "AgriLink reviewed" badge. No email, phone, personal name or farm record is ever
public (DEC-33, DEC-34). Inquiries are visible to their buyer and seller only. An inquiry is a
conversation, never an order or a completed sale (DEC-05).
"""

import uuid
from pathlib import Path

from django.conf import settings
from django.db import models
from django.db.models import Q
from django.db.models.functions import Lower

from apps.locations.models import AdministrativeArea


class SellerType(models.TextChoices):
    PRODUCER = "producer", "Farm produce and livestock"
    SUPPLIER = "supplier", "Agricultural inputs"
    BOTH = "both", "Both"


class ReviewStatus(models.TextChoices):
    NOT_REVIEWED = "not_reviewed", "Not reviewed"
    REVIEWED = "reviewed", "Reviewed by AgriLink"


class SellerProfile(models.Model):
    """A user's public shop. One per user (DEC-33). Review is a platform-admin action only."""

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="seller_profile"
    )
    shop_name = models.CharField(max_length=80)
    seller_type = models.CharField(max_length=16, choices=SellerType.choices)
    description = models.TextField(blank=True, default="", max_length=1000)
    district = models.ForeignKey(
        AdministrativeArea,
        on_delete=models.PROTECT,
        related_name="+",
        limit_choices_to={"level": "district"},
    )
    review_status = models.CharField(
        max_length=16, choices=ReviewStatus.choices, default=ReviewStatus.NOT_REVIEWED
    )
    reviewed_at = models.DateTimeField(null=True, blank=True)
    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="+",
    )
    # Platform admins can suspend a shop; its listings then disappear from public pages.
    suspended_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["shop_name", "id"]
        constraints = [
            models.UniqueConstraint(Lower("shop_name"), name="marketplace_shop_name_unique"),
            models.CheckConstraint(
                condition=Q(seller_type__in=SellerType.values),
                name="marketplace_seller_type_valid",
            ),
            models.CheckConstraint(
                condition=Q(review_status__in=ReviewStatus.values),
                name="marketplace_review_status_valid",
            ),
        ]

    def __str__(self) -> str:
        return self.shop_name

    @property
    def is_public(self) -> bool:
        return self.suspended_at is None


class ListingCategory(models.TextChoices):
    # Producer categories
    CROP_PRODUCE = "crop_produce", "Crop produce"
    LIVESTOCK = "livestock", "Live animals"
    ANIMAL_PRODUCT = "animal_product", "Milk, eggs and animal products"
    # Supplier (input) categories
    SEEDS = "seeds", "Seeds and seedlings"
    FERTILIZER = "fertilizer", "Fertilizer"
    PESTICIDE = "pesticide", "Crop protection"
    FEED = "feed", "Animal feed"
    VETERINARY = "veterinary", "Veterinary products"
    EQUIPMENT = "equipment", "Tools and equipment"
    OTHER_INPUT = "other_input", "Other inputs"


PRODUCE_CATEGORIES = frozenset(
    {ListingCategory.CROP_PRODUCE, ListingCategory.LIVESTOCK, ListingCategory.ANIMAL_PRODUCT}
)
INPUT_CATEGORIES = frozenset(set(ListingCategory) - PRODUCE_CATEGORIES)
CATEGORIES_FOR_SELLER = {
    SellerType.PRODUCER: PRODUCE_CATEGORIES,
    SellerType.SUPPLIER: INPUT_CATEGORIES,
    SellerType.BOTH: frozenset(ListingCategory),
}


class ListingUnit(models.TextChoices):
    KG = "kg", "kg"
    TONNE = "tonne", "tonne"
    BAG = "bag", "bag"
    CRATE = "crate", "crate"
    BUNCH = "bunch", "bunch"
    PIECE = "piece", "piece"
    LITRE = "litre", "litre"
    EGG = "egg", "egg"
    TRAY = "tray", "tray (30 eggs)"
    HEAD = "head", "animal (head)"
    PACKET = "packet", "packet"
    BOTTLE = "bottle", "bottle"


class ListingStatus(models.TextChoices):
    DRAFT = "draft", "Draft"
    PUBLISHED = "published", "Published"
    CLOSED = "closed", "Closed"


class Listing(models.Model):
    """Something a seller offers. Public only while published and the shop is not suspended."""

    seller = models.ForeignKey(SellerProfile, on_delete=models.PROTECT, related_name="listings")
    category = models.CharField(max_length=16, choices=ListingCategory.choices)
    title = models.CharField(max_length=120)
    description = models.TextField(blank=True, default="", max_length=3000)
    quantity = models.DecimalField(max_digits=12, decimal_places=3)
    unit = models.CharField(max_length=8, choices=ListingUnit.choices)
    price_rwf = models.DecimalField(
        max_digits=14, decimal_places=2, help_text="Asking price per unit, in RWF."
    )
    district = models.ForeignKey(
        AdministrativeArea,
        on_delete=models.PROTECT,
        related_name="+",
        limit_choices_to={"level": "district"},
    )
    status = models.CharField(
        max_length=16, choices=ListingStatus.choices, default=ListingStatus.DRAFT
    )
    published_at = models.DateTimeField(null=True, blank=True)
    # Optional private link to the seller's own farm record (task 04 §5). Never exposed publicly;
    # a listing never changes the record it came from.
    source_cycle = models.ForeignKey(
        "crops.PlantingCycle", on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    source_batch = models.ForeignKey(
        "livestock.AnimalBatch",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="+",
    )
    source_animal = models.ForeignKey(
        "livestock.Animal", on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-published_at", "-id"]
        indexes = [
            models.Index(fields=["status", "category"], name="marketplace_listing_browse"),
            models.Index(fields=["district", "status"], name="marketplace_listing_district"),
        ]
        constraints = [
            # Available quantity; 0 means sold out. Changed only through the stock ledger
            # (apps.commerce.stock, DEC-41).
            models.CheckConstraint(
                condition=Q(quantity__gte=0), name="marketplace_listing_quantity_not_negative"
            ),
            models.CheckConstraint(
                condition=Q(price_rwf__gt=0), name="marketplace_listing_price_positive"
            ),
            models.CheckConstraint(
                condition=Q(category__in=ListingCategory.values),
                name="marketplace_listing_category_valid",
            ),
            models.CheckConstraint(
                condition=Q(unit__in=ListingUnit.values), name="marketplace_listing_unit_valid"
            ),
            models.CheckConstraint(
                condition=Q(status__in=ListingStatus.values),
                name="marketplace_listing_status_valid",
            ),
            models.CheckConstraint(
                condition=~Q(status=ListingStatus.PUBLISHED) | Q(published_at__isnull=False),
                name="marketplace_listing_published_has_date",
            ),
            models.CheckConstraint(
                condition=(
                    Q(source_cycle__isnull=True, source_batch__isnull=True)
                    | Q(source_cycle__isnull=True, source_animal__isnull=True)
                    | Q(source_batch__isnull=True, source_animal__isnull=True)
                ),
                name="marketplace_listing_one_source",
            ),
        ]

    def __str__(self) -> str:
        return self.title


MAX_PHOTOS = 5


def _photo_path(instance, filename: str) -> str:
    # Random names: the original file name (which may contain personal details) is discarded.
    return f"listings/{instance.listing_id}/{uuid.uuid4().hex}{Path(filename).suffix.lower()}"


class ListingPhoto(models.Model):
    """A photo, validated and re-encoded on upload so no camera/GPS metadata is kept (DEC-35)."""

    listing = models.ForeignKey(Listing, on_delete=models.CASCADE, related_name="photos")
    image = models.ImageField(upload_to=_photo_path, width_field="width", height_field="height")
    width = models.PositiveIntegerField(default=0)
    height = models.PositiveIntegerField(default=0)
    position = models.PositiveSmallIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["position", "id"]

    def __str__(self) -> str:
        return self.image.name


class InquiryStatus(models.TextChoices):
    OPEN = "open", "Waiting for the seller"
    ANSWERED = "answered", "Seller replied"
    CLOSED = "closed", "Closed"


class Inquiry(models.Model):
    """A private conversation between a buyer and the seller of one listing."""

    listing = models.ForeignKey(Listing, on_delete=models.PROTECT, related_name="inquiries")
    buyer = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="inquiries"
    )
    seller = models.ForeignKey(
        SellerProfile, on_delete=models.PROTECT, related_name="received_inquiries"
    )
    status = models.CharField(
        max_length=16, choices=InquiryStatus.choices, default=InquiryStatus.OPEN
    )
    quantity_wanted = models.DecimalField(max_digits=12, decimal_places=3, null=True, blank=True)
    closed_at = models.DateTimeField(null=True, blank=True)
    closed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    last_sender = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+"
    )
    buyer_read_at = models.DateTimeField(null=True, blank=True)
    seller_read_at = models.DateTimeField(null=True, blank=True)
    last_message_at = models.DateTimeField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-last_message_at", "-id"]
        verbose_name_plural = "inquiries"
        constraints = [
            models.CheckConstraint(
                condition=Q(status__in=InquiryStatus.values), name="marketplace_inquiry_status"
            ),
            models.CheckConstraint(
                condition=Q(quantity_wanted__isnull=True) | Q(quantity_wanted__gt=0),
                name="marketplace_inquiry_quantity_positive",
            ),
            # One conversation at a time per buyer and listing.
            models.UniqueConstraint(
                "listing",
                "buyer",
                condition=~Q(status=InquiryStatus.CLOSED),
                name="marketplace_inquiry_one_open",
            ),
        ]

    def __str__(self) -> str:
        return f"Inquiry {self.pk} on {self.listing}"


class ReactionEmoji(models.TextChoices):
    THUMBS_UP = "👍", "Thumbs up"
    HEART = "❤️", "Heart"
    LAUGH = "😂", "Laughing"
    SURPRISED = "😮", "Surprised"
    SAD = "😢", "Sad"
    THANKS = "🙏", "Thank you"


class MessageReaction(models.Model):
    """One person's reaction to a chat message; choosing another replaces it (DEC-71)."""

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    emoji = models.CharField(max_length=8, choices=ReactionEmoji.choices)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        abstract = True
        ordering = ["created_at", "id"]

    def __str__(self) -> str:
        return f"Reaction {self.pk} to message {self.message_id}"


class InquiryMessage(models.Model):
    inquiry = models.ForeignKey(Inquiry, on_delete=models.CASCADE, related_name="messages")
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
        return f"Message {self.pk} in inquiry {self.inquiry_id}"


class InquiryReaction(MessageReaction):
    message = models.ForeignKey(InquiryMessage, on_delete=models.CASCADE, related_name="reactions")

    class Meta(MessageReaction.Meta):
        constraints = [
            models.UniqueConstraint(
                fields=["message", "user"], name="marketplace_reaction_one_each"
            ),
            models.CheckConstraint(
                condition=Q(emoji__in=ReactionEmoji.values), name="marketplace_reaction_emoji"
            ),
        ]

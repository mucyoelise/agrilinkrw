"""Marketplace serializers.

Public serializers are explicit projections (architecture §4): they list every field that leaves
the server for anonymous visitors. They never include user names, emails, phone numbers, farm
names or linked farm records (DEC-34).
"""

from decimal import Decimal

from django.utils.translation import gettext_lazy as _
from rest_framework import serializers

from apps.crops.models import PlantingCycle
from apps.livestock.models import Animal, AnimalBatch
from apps.locations.models import AdministrativeArea, AreaLevel
from apps.marketplace.messaging import CHAT_KINDS, forwarded_text
from apps.marketplace.models import (
    CATEGORIES_FOR_SELLER,
    Inquiry,
    InquiryMessage,
    Listing,
    ListingCategory,
    ListingPhoto,
    ListingStatus,
    ReactionEmoji,
    ReviewStatus,
    SellerProfile,
)
from apps.marketplace.services import editable_farm_ids, is_unread, role_in

District = serializers.PrimaryKeyRelatedField(
    queryset=AdministrativeArea.objects.filter(level=AreaLevel.DISTRICT)
)


def _area(area) -> dict:
    return {"id": area.pk, "name": area.name}


def _place(district) -> dict:
    return {"district": _area(district), "province": _area(district.parent)}


# --- Public projections -----------------------------------------------------------------------
class PublicSellerSerializer(serializers.ModelSerializer):
    reviewed = serializers.SerializerMethodField()
    location = serializers.SerializerMethodField()
    member_since = serializers.DateTimeField(source="created_at", format="%Y-%m-%d")

    class Meta:
        model = SellerProfile
        fields = [
            "id",
            "shop_name",
            "seller_type",
            "description",
            "reviewed",
            "location",
            "member_since",
        ]

    def get_reviewed(self, profile) -> bool:
        return profile.review_status == ReviewStatus.REVIEWED

    def get_location(self, profile) -> dict:
        return _place(profile.district)


class PhotoSerializer(serializers.ModelSerializer):
    url = serializers.SerializerMethodField()

    class Meta:
        model = ListingPhoto
        fields = ["id", "url", "width", "height"]

    def get_url(self, photo) -> str:
        return photo.image.url


class PublicListingSerializer(serializers.ModelSerializer):
    location = serializers.SerializerMethodField()
    photos = PhotoSerializer(many=True, read_only=True)
    seller = serializers.SerializerMethodField()

    class Meta:
        model = Listing
        fields = [
            "id",
            "title",
            "description",
            "category",
            "quantity",
            "unit",
            "price_rwf",
            "location",
            "photos",
            "published_at",
            "seller",
        ]

    def get_location(self, listing) -> dict:
        return _place(listing.district)

    def get_seller(self, listing) -> dict:
        seller = listing.seller
        return {
            "id": seller.pk,
            "shop_name": seller.shop_name,
            "reviewed": seller.review_status == ReviewStatus.REVIEWED,
        }


# --- Seller's own data ------------------------------------------------------------------------
class MySellerProfileSerializer(serializers.ModelSerializer):
    district = District
    location = serializers.SerializerMethodField()
    suspended = serializers.SerializerMethodField()

    class Meta:
        model = SellerProfile
        fields = [
            "id",
            "shop_name",
            "seller_type",
            "description",
            "district",
            "location",
            "review_status",
            "suspended",
            "created_at",
        ]
        read_only_fields = ["id", "review_status", "created_at"]
        extra_kwargs = {"description": {"max_length": 1000}}

    def get_location(self, profile) -> dict:
        return _place(profile.district)

    def get_suspended(self, profile) -> bool:
        return profile.suspended_at is not None

    def validate_shop_name(self, value: str) -> str:
        value = value.strip()
        if not value:
            raise serializers.ValidationError(_("This field may not be blank."))
        clash = SellerProfile.objects.filter(shop_name__iexact=value)
        if self.instance is not None:
            clash = clash.exclude(pk=self.instance.pk)
        if clash.exists():
            raise serializers.ValidationError(_("Another shop already uses this name."))
        return value

    def validate_seller_type(self, value):
        if self.instance is not None and value != self.instance.seller_type:
            allowed = CATEGORIES_FOR_SELLER[value]
            if (
                self.instance.listings.exclude(status=ListingStatus.CLOSED)
                .exclude(category__in=allowed)
                .exists()
            ):
                raise serializers.ValidationError(
                    _("Close the listings that do not fit this type first.")
                )
        return value


class _OwnRecordField(serializers.PrimaryKeyRelatedField):
    """A cycle/batch/animal on a farm the requesting user owns or manages."""

    model = None

    def get_queryset(self):
        request = self.context.get("request")
        if request is None or not request.user.is_authenticated:
            return self.model.objects.none()
        return self.model.objects.filter(farm_id__in=editable_farm_ids(request.user))

    def to_internal_value(self, data):
        try:
            return super().to_internal_value(data)
        except serializers.ValidationError:
            raise serializers.ValidationError(_("Choose one of your own farm records.")) from None


class OwnCycleField(_OwnRecordField):
    model = PlantingCycle


class OwnBatchField(_OwnRecordField):
    model = AnimalBatch


class OwnAnimalField(_OwnRecordField):
    model = Animal


def source_ref(listing) -> dict | None:
    """Private to the seller: which of their farm records this listing came from."""
    if listing.source_cycle_id:
        cycle = listing.source_cycle
        label = f"{cycle.crop_type.name} · {cycle.plot.name}"
        if cycle.season_label:
            label += f" · {cycle.season_label}"
        return {"kind": "planting_cycle", "id": cycle.pk, "farm_id": cycle.farm_id, "label": label}
    if listing.source_batch_id:
        batch = listing.source_batch
        return {"kind": "batch", "id": batch.pk, "farm_id": batch.farm_id, "label": batch.name}
    if listing.source_animal_id:
        animal = listing.source_animal
        label = f"{animal.species.name} #{animal.tag}"
        return {"kind": "animal", "id": animal.pk, "farm_id": animal.farm_id, "label": label}
    return None


class MyListingSerializer(serializers.ModelSerializer):
    # Available quantity (0 = sold out). New listings need more than 0 (checked in the view).
    quantity = serializers.DecimalField(max_digits=12, decimal_places=3, min_value=Decimal("0"))
    price_rwf = serializers.DecimalField(max_digits=14, decimal_places=2, min_value=Decimal("1"))
    district = District
    location = serializers.SerializerMethodField()
    photos = PhotoSerializer(many=True, read_only=True)
    source_cycle = OwnCycleField(required=False, allow_null=True, write_only=True)
    source_batch = OwnBatchField(required=False, allow_null=True, write_only=True)
    source_animal = OwnAnimalField(required=False, allow_null=True, write_only=True)
    source = serializers.SerializerMethodField()
    inquiry_count = serializers.SerializerMethodField()

    class Meta:
        model = Listing
        fields = [
            "id",
            "title",
            "description",
            "category",
            "quantity",
            "unit",
            "price_rwf",
            "district",
            "location",
            "status",
            "published_at",
            "photos",
            "source_cycle",
            "source_batch",
            "source_animal",
            "source",
            "inquiry_count",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "published_at", "created_at", "updated_at"]
        extra_kwargs = {"description": {"max_length": 3000}}

    def get_location(self, listing) -> dict:
        return _place(listing.district)

    def get_source(self, listing) -> dict | None:
        return source_ref(listing)

    def get_inquiry_count(self, listing) -> int:
        return getattr(listing, "inquiry_count", None) or listing.inquiries.count()

    def validate_title(self, value: str) -> str:
        value = value.strip()
        if not value:
            raise serializers.ValidationError(_("This field may not be blank."))
        return value

    def validate_category(self, value):
        seller = self.context["seller"]
        if value not in CATEGORIES_FOR_SELLER[seller.seller_type]:
            raise serializers.ValidationError(
                _(
                    "Your shop type ({type}) cannot list this category. "
                    "Change the shop type in your seller profile."
                ).format(type=seller.get_seller_type_display().lower())
            )
        return value

    def validate(self, attrs):
        chosen = [f for f in ("source_cycle", "source_batch", "source_animal") if attrs.get(f)]
        if len(chosen) > 1:
            raise serializers.ValidationError(
                {"source": [_("Link a listing to at most one farm record.")]}
            )
        if chosen:
            # Setting one source clears the others.
            for field in ("source_cycle", "source_batch", "source_animal"):
                attrs.setdefault(field, None)
        return attrs


# --- Inquiries --------------------------------------------------------------------------------
class ForwardSerializer(serializers.Serializer):
    chat = serializers.ChoiceField(choices=CHAT_KINDS)
    message = serializers.IntegerField(min_value=1)


class FirstMessageSerializer(serializers.Serializer):
    """Either a typed ``message`` or a message to ``forward``.

    A forwarded text is copied on the server, so the "Forwarded" label can be trusted.
    """

    message = serializers.CharField(max_length=2000, trim_whitespace=True, required=False)
    forward = ForwardSerializer(required=False)

    def validate(self, attrs):
        forward = attrs.pop("forward", None)
        if (forward is None) == ("message" not in attrs):
            raise serializers.ValidationError({"message": _("Write a message or forward one.")})
        attrs["forwarded"] = forward is not None
        if forward:
            attrs["message"] = forwarded_text(
                self.context["request"].user, forward["chat"], forward["message"]
            )
        return attrs


class InquiryStartSerializer(FirstMessageSerializer):
    quantity_wanted = serializers.DecimalField(
        max_digits=12, decimal_places=3, min_value=Decimal("0.001"), required=False, allow_null=True
    )


class MessageInputSerializer(FirstMessageSerializer):
    reply_to = serializers.IntegerField(
        min_value=1, required=False, allow_null=True, help_text="A message in the same chat"
    )


class ReactionInputSerializer(serializers.Serializer):
    emoji = serializers.ChoiceField(
        choices=ReactionEmoji.choices, allow_null=True, help_text="null removes my reaction"
    )


def buyer_label(user) -> str:
    """Seller-facing buyer name: first name and last initial only, never the email."""
    initial = f" {user.last_name[:1]}." if user.last_name else ""
    return f"{user.first_name or 'Buyer'}{initial}"


class InquirySerializer(serializers.ModelSerializer):
    listing = serializers.SerializerMethodField()
    role = serializers.SerializerMethodField()
    counterpart = serializers.SerializerMethodField()
    unread = serializers.SerializerMethodField()

    class Meta:
        model = Inquiry
        fields = [
            "id",
            "listing",
            "role",
            "counterpart",
            "status",
            "quantity_wanted",
            "unread",
            "last_message_at",
            "created_at",
            "closed_at",
        ]

    def _user(self):
        return self.context["request"].user

    def get_listing(self, inquiry) -> dict:
        listing = inquiry.listing
        photos = listing.photos.all()  # prefetched for lists
        return {
            "id": listing.pk,
            "title": listing.title,
            "photo": PhotoSerializer(photos[0]).data if photos else None,
            "unit": listing.unit,
            "price_rwf": f"{listing.price_rwf:.2f}",
            "status": listing.status,
        }

    def get_role(self, inquiry) -> str:
        return role_in(inquiry, self._user())

    def get_counterpart(self, inquiry) -> str:
        if role_in(inquiry, self._user()) == "buyer":
            return inquiry.seller.shop_name
        return buyer_label(inquiry.buyer)

    def get_unread(self, inquiry) -> bool:
        return is_unread(inquiry, self._user())


class InquiryListSerializer(InquirySerializer):
    """For the chat list; needs ``services.with_preview``."""

    preview = serializers.SerializerMethodField()

    class Meta(InquirySerializer.Meta):
        fields = [*InquirySerializer.Meta.fields, "preview"]

    def get_preview(self, inquiry) -> dict:
        # Making or answering an offer also moves last_message_at, without adding a message.
        is_offer = inquiry.newest_at is None or inquiry.last_message_at > inquiry.newest_at
        return {
            "kind": "offer" if is_offer else "message",
            "from_me": inquiry.last_sender_id == self._user().pk,
            "text": "" if is_offer else inquiry.newest_body[:140],
        }


class ChatMessageBase(serializers.ModelSerializer):
    """Subclasses add ``get_sender``. Needs ``reply_to`` and ``reactions`` loaded."""

    from_me = serializers.SerializerMethodField()
    sender = serializers.SerializerMethodField()
    reply_to = serializers.SerializerMethodField()
    reactions = serializers.SerializerMethodField()

    class Meta:
        fields = [
            "id",
            "from_me",
            "sender",
            "body",
            "forwarded",
            "reply_to",
            "reactions",
            "created_at",
        ]

    def get_from_me(self, message) -> bool:
        return message.sender_id == self.context["request"].user.pk

    def get_reply_to(self, message) -> dict | None:
        original = message.reply_to
        if original is None:
            return None
        return {
            "id": original.pk,
            "from_me": self.get_from_me(original),
            "sender": self.get_sender(original),
            "body": original.body[:140],
        }

    def get_reactions(self, message) -> list[dict]:
        me = self.context["request"].user.pk
        return [{"emoji": r.emoji, "from_me": r.user_id == me} for r in message.reactions.all()]


class InquiryMessageSerializer(ChatMessageBase):
    class Meta(ChatMessageBase.Meta):
        model = InquiryMessage

    def get_sender(self, message) -> str:
        inquiry = self.context["inquiry"]
        if message.sender_id == inquiry.seller.user_id:
            return inquiry.seller.shop_name
        return buyer_label(message.sender)


class InquiryDetailSerializer(InquirySerializer):
    messages = serializers.SerializerMethodField()
    offers = serializers.SerializerMethodField()
    available_quantity = serializers.SerializerMethodField()

    class Meta(InquirySerializer.Meta):
        fields = [*InquirySerializer.Meta.fields, "available_quantity", "messages", "offers"]

    def get_available_quantity(self, inquiry) -> str:
        return f"{inquiry.listing.quantity:.3f}"

    def get_offers(self, inquiry) -> list[dict]:
        from apps.commerce.serializers import OfferSerializer  # commerce builds on this app

        offers = inquiry.offers.select_related("inquiry__seller", "order")
        return OfferSerializer(offers, many=True, context=self.context).data

    def get_messages(self, inquiry) -> list[dict]:
        context = {**self.context, "inquiry": inquiry}
        messages = inquiry.messages.select_related("sender", "reply_to__sender")
        return InquiryMessageSerializer(
            messages.prefetch_related("reactions"), many=True, context=context
        ).data


PRODUCE_GROUP = "produce"
INPUTS_GROUP = "inputs"
CATEGORY_FILTERS = [PRODUCE_GROUP, INPUTS_GROUP, *ListingCategory.values]

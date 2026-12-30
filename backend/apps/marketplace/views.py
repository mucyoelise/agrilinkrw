"""Marketplace endpoints under ``/api/v1/marketplace/`` (Phase 4).

Public (no sign-in): catalog search, listing detail and seller pages, through explicit public
serializers only. Selling requires a confirmed email and a seller profile; sellers only ever
see and change their own profile, listings and photos (other ids → 404). Inquiries are visible
to their buyer and seller only (others → 404). Unsafe requests are rate limited (DEC-36).
"""

from decimal import Decimal, InvalidOperation

from django.db import transaction
from django.db.models import Count, Q
from django.http import Http404
from django.utils import timezone
from django.utils.translation import gettext_lazy as _
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema, inline_serializer
from rest_framework import serializers, status
from rest_framework.exceptions import ValidationError
from rest_framework.generics import GenericAPIView
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle

from apps.accounts.roles import require_seller_role
from apps.commerce import services as commerce
from apps.commerce import stock
from apps.crops.models import CycleStatus, PlantingCycle
from apps.farms.scoped import choice_param, int_param
from apps.livestock.models import Animal, AnimalBatch, AnimalStatus
from apps.marketplace import services
from apps.marketplace.models import (
    INPUT_CATEGORIES,
    MAX_PHOTOS,
    PRODUCE_CATEGORIES,
    Inquiry,
    InquiryStatus,
    Listing,
    ListingPhoto,
    ListingStatus,
    SellerProfile,
)
from apps.marketplace.photos import clean_photo
from apps.marketplace.serializers import (
    CATEGORY_FILTERS,
    INPUTS_GROUP,
    PRODUCE_GROUP,
    InquiryDetailSerializer,
    InquiryListSerializer,
    InquiryStartSerializer,
    MessageInputSerializer,
    MyListingSerializer,
    MySellerProfileSerializer,
    PhotoSerializer,
    PublicListingSerializer,
    PublicSellerSerializer,
    ReactionInputSerializer,
)


class WriteThrottle(ScopedRateThrottle):
    """Applies the view's ``throttle_scope`` to unsafe methods only."""

    def allow_request(self, request, view):
        if request.method in ("GET", "HEAD", "OPTIONS"):
            return True
        return super().allow_request(request, view)


class MarketView(GenericAPIView):
    throttle_scope = None

    def get_throttles(self):
        throttles = super().get_throttles()
        if self.throttle_scope:
            throttles.append(WriteThrottle())
        return throttles

    def paginated(self, queryset, serializer_class) -> Response:
        page = self.paginate_queryset(queryset)
        data = serializer_class(page, many=True, context=self.get_serializer_context()).data
        return self.get_paginated_response(data)


PUBLIC_RELATED = ("seller", "district__parent")


# --- Public catalog ---------------------------------------------------------------------------
def _decimal_param(request: Request, name: str):
    raw = request.query_params.get(name)
    if not raw:
        return None
    try:
        value = Decimal(raw)
    except InvalidOperation:
        raise ValidationError({name: [_("Enter a number.")]}) from None
    if value < 0:
        raise ValidationError({name: [_("Enter a positive number.")]})
    return value


class ListingSearchView(MarketView):
    permission_classes = [AllowAny]
    serializer_class = PublicListingSerializer

    @extend_schema(
        summary="Search published listings (public)",
        parameters=[
            OpenApiParameter(
                "q", OpenApiTypes.STR, description="Words in title, description or shop"
            ),
            OpenApiParameter("category", OpenApiTypes.STR, enum=CATEGORY_FILTERS),
            OpenApiParameter("province", OpenApiTypes.INT),
            OpenApiParameter("district", OpenApiTypes.INT),
            OpenApiParameter("seller", OpenApiTypes.INT),
            OpenApiParameter("price_min", OpenApiTypes.NUMBER),
            OpenApiParameter("price_max", OpenApiTypes.NUMBER),
            OpenApiParameter("ordering", OpenApiTypes.STR, enum=["newest", "price", "-price"]),
        ],
        responses=PublicListingSerializer(many=True),
    )
    def get(self, request: Request) -> Response:
        qs = services.public_listings().select_related(*PUBLIC_RELATED).prefetch_related("photos")
        if q := request.query_params.get("q", "").strip()[:100]:
            for word in q.split()[:5]:
                qs = qs.filter(
                    Q(title__icontains=word)
                    | Q(description__icontains=word)
                    | Q(seller__shop_name__icontains=word)
                )
        category = choice_param(request, "category", CATEGORY_FILTERS)
        if category == PRODUCE_GROUP:
            qs = qs.filter(category__in=sorted(PRODUCE_CATEGORIES))
        elif category == INPUTS_GROUP:
            qs = qs.filter(category__in=sorted(INPUT_CATEGORIES))
        elif category:
            qs = qs.filter(category=category)
        if (province := int_param(request, "province")) is not None:
            qs = qs.filter(district__parent_id=province)
        if (district := int_param(request, "district")) is not None:
            qs = qs.filter(district_id=district)
        if (seller := int_param(request, "seller")) is not None:
            qs = qs.filter(seller_id=seller)
        if (low := _decimal_param(request, "price_min")) is not None:
            qs = qs.filter(price_rwf__gte=low)
        if (high := _decimal_param(request, "price_max")) is not None:
            qs = qs.filter(price_rwf__lte=high)
        ordering = choice_param(request, "ordering", ["newest", "price", "-price"]) or "newest"
        order = {
            "newest": ("-published_at", "-id"),
            "price": ("price_rwf", "-published_at"),
            "-price": ("-price_rwf", "-published_at"),
        }
        return self.paginated(qs.order_by(*order[ordering]), PublicListingSerializer)


class ListingPublicDetailView(MarketView):
    permission_classes = [AllowAny]
    serializer_class = PublicListingSerializer

    @extend_schema(summary="A published listing (public)")
    def get(self, request: Request, listing_id: int) -> Response:
        listing = (
            services.public_listings()
            .select_related(*PUBLIC_RELATED)
            .prefetch_related("photos")
            .filter(pk=listing_id)
            .first()
        )
        if listing is None:
            raise Http404
        return Response(PublicListingSerializer(listing).data)


class SellerPublicView(MarketView):
    permission_classes = [AllowAny]
    serializer_class = PublicSellerSerializer

    @extend_schema(summary="A seller's public page (shop name, district, badge)")
    def get(self, request: Request, seller_id: int) -> Response:
        seller = (
            SellerProfile.objects.filter(pk=seller_id, suspended_at__isnull=True)
            .select_related("district__parent")
            .first()
        )
        if seller is None:
            raise Http404
        data = PublicSellerSerializer(seller).data
        data["listing_count"] = services.public_listings().filter(seller=seller).count()
        return Response(data)


# --- Seller: own profile ----------------------------------------------------------------------
class MyProfileView(MarketView):
    permission_classes = [IsAuthenticated]
    serializer_class = MySellerProfileSerializer
    throttle_scope = "listing_writes"

    def _profile(self) -> SellerProfile:
        profile = SellerProfile.objects.filter(user=self.request.user).first()
        if profile is None:
            raise Http404
        return profile

    @extend_schema(summary="My seller profile (404 if none yet)")
    def get(self, request: Request) -> Response:
        return Response(self.get_serializer(self._profile()).data)

    @extend_schema(summary="Create my seller profile (Farmer or Supplier role, confirmed email)")
    def post(self, request: Request) -> Response:
        services.require_confirmed_email(request.user)
        if SellerProfile.objects.filter(user=request.user).exists():
            raise ValidationError({"detail": _("You already have a seller profile.")})
        require_seller_role(request.user)
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        profile = serializer.save(user=request.user)
        return Response(self.get_serializer(profile).data, status=status.HTTP_201_CREATED)

    @extend_schema(summary="Update my seller profile")
    def patch(self, request: Request) -> Response:
        profile = self._profile()
        serializer = self.get_serializer(profile, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)


# --- Seller: own listings ---------------------------------------------------------------------
class MyListingQuerysetMixin:
    def get_queryset(self):
        return (
            Listing.objects.filter(seller__user=self.request.user)
            .select_related(
                "district__parent",
                "source_cycle__crop_type",
                "source_cycle__plot",
                "source_batch",
                "source_animal__species",
            )
            .prefetch_related("photos")
            .annotate(inquiry_count=Count("inquiries"))
        )

    def get_serializer_context(self):
        context = super().get_serializer_context()
        profile = getattr(self, "_seller", None)
        if profile is not None:
            context["seller"] = profile
        return context


def _apply_status(listing: Listing, new_status: str | None) -> None:
    if new_status == ListingStatus.PUBLISHED and listing.status != ListingStatus.PUBLISHED:
        listing.published_at = timezone.now()


class MyListingsView(MyListingQuerysetMixin, MarketView):
    permission_classes = [IsAuthenticated]
    serializer_class = MyListingSerializer
    throttle_scope = "listing_writes"

    @extend_schema(
        summary="My listings (all statuses)",
        parameters=[OpenApiParameter("status", OpenApiTypes.STR, enum=ListingStatus.values)],
        responses=MyListingSerializer(many=True),
    )
    def get(self, request: Request) -> Response:
        qs = self.get_queryset()
        if value := choice_param(request, "status", ListingStatus.values):
            qs = qs.filter(status=value)
        return self.paginated(qs.order_by("-updated_at", "-id"), MyListingSerializer)

    @extend_schema(summary="Create a listing (draft or published)")
    def post(self, request: Request) -> Response:
        self._seller = services.seller_of(request.user)
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        listing = Listing(seller=self._seller, **serializer.validated_data)
        if listing.quantity <= 0:
            raise ValidationError({"quantity": [_("Enter a quantity greater than 0.")]})
        if listing.status == ListingStatus.PUBLISHED:
            listing.published_at = timezone.now()
        with transaction.atomic():
            listing.save()
            stock.record_opening(listing, request.user)
        return Response(
            self.get_serializer(self.get_queryset().get(pk=listing.pk)).data,
            status=status.HTTP_201_CREATED,
        )


class MyListingDetailView(MyListingQuerysetMixin, MarketView):
    permission_classes = [IsAuthenticated]
    serializer_class = MyListingSerializer
    throttle_scope = "listing_writes"

    def _listing(self, listing_id) -> Listing:
        listing = self.get_queryset().filter(pk=listing_id).first()
        if listing is None:
            raise Http404
        return listing

    @extend_schema(summary="One of my listings, with its private source link")
    def get(self, request: Request, listing_id: int) -> Response:
        return Response(self.get_serializer(self._listing(listing_id)).data)

    @extend_schema(summary="Edit, publish, unpublish or close one of my listings")
    def patch(self, request: Request, listing_id: int) -> Response:
        listing = self._listing(listing_id)
        self._seller = services.seller_of(request.user)
        serializer = self.get_serializer(listing, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        _apply_status(listing, serializer.validated_data.get("status"))
        # The available quantity changes only through the stock ledger (DEC-41).
        new_quantity = serializer.validated_data.pop("quantity", None)
        with transaction.atomic():
            # Lock first, so saving the other fields never overwrites a concurrent reservation.
            stock.locked_listing(listing.pk)
            if new_quantity is not None:
                stock.set_available(listing.pk, new_quantity, request.user)
            listing.refresh_from_db(fields=["quantity"])
            serializer.save(published_at=listing.published_at)
        return Response(self.get_serializer(self._listing(listing_id)).data)

    @extend_schema(
        summary="Delete a draft listing without inquiries",
        description="Listings that were inquired about are closed instead, to keep the record.",
        responses={204: None},
    )
    def delete(self, request: Request, listing_id: int) -> Response:
        listing = self._listing(listing_id)
        if listing.inquiries.exists():
            raise ValidationError(
                {"detail": _("This listing has inquiries. Close it instead of deleting it.")}
            )
        with transaction.atomic():
            for photo in listing.photos.all():
                photo.image.delete(save=False)
            listing.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class MyListingPhotosView(MarketView):
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser]
    serializer_class = PhotoSerializer
    throttle_scope = "uploads"

    @extend_schema(
        summary="Add a photo to one of my listings (JPEG/PNG/WebP, max 5 MB, 5 per listing)",
        description="The photo is re-encoded; camera and GPS metadata are removed.",
        request={
            "multipart/form-data": {
                "type": "object",
                "properties": {"image": {"type": "string", "format": "binary"}},
            }
        },
        responses=PhotoSerializer,
    )
    def post(self, request: Request, listing_id: int) -> Response:
        services.seller_of(request.user)
        listing = Listing.objects.filter(pk=listing_id, seller__user=request.user).first()
        if listing is None:
            raise Http404
        upload = request.FILES.get("image")
        if upload is None:
            raise ValidationError({"image": [_("Choose a photo to upload.")]})
        if listing.photos.count() >= MAX_PHOTOS:
            raise ValidationError(
                {"image": [_("A listing can have at most {max} photos.").format(max=MAX_PHOTOS)]}
            )
        cleaned = clean_photo(upload)
        position = (
            listing.photos.order_by("-position").values_list("position", flat=True).first() or 0
        ) + 1
        photo = ListingPhoto(listing=listing, position=position)
        photo.image.save(cleaned.name, cleaned, save=True)
        return Response(PhotoSerializer(photo).data, status=status.HTTP_201_CREATED)


class MyListingPhotoDetailView(MarketView):
    permission_classes = [IsAuthenticated]
    serializer_class = PhotoSerializer

    @extend_schema(summary="Remove a photo from one of my listings", responses={204: None})
    def delete(self, request: Request, listing_id: int, photo_id: int) -> Response:
        photo = ListingPhoto.objects.filter(
            pk=photo_id, listing_id=listing_id, listing__seller__user=request.user
        ).first()
        if photo is None:
            raise Http404
        photo.image.delete(save=False)
        photo.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class ListingSourcesView(MarketView):
    permission_classes = [IsAuthenticated]
    serializer_class = None

    @extend_schema(
        summary="My farm records a listing can come from (private)",
        description="Planting cycles, batches and animals on farms I own or manage.",
        responses=inline_serializer(
            "ListingSources",
            fields={
                "planting_cycles": serializers.ListField(child=serializers.DictField()),
                "batches": serializers.ListField(child=serializers.DictField()),
                "animals": serializers.ListField(child=serializers.DictField()),
            },
        ),
    )
    def get(self, request: Request) -> Response:
        farms = services.editable_farm_ids(request.user)
        cycles = (
            PlantingCycle.objects.filter(farm_id__in=farms)
            .exclude(status=CycleStatus.FAILED)
            .select_related("crop_type", "plot", "farm")
            .order_by("-planting_date")[:100]
        )
        batches = AnimalBatch.objects.filter(farm_id__in=farms).select_related("species", "farm")
        animals = (
            Animal.objects.filter(farm_id__in=farms, status=AnimalStatus.ACTIVE)
            .select_related("species", "farm")
            .order_by("tag")[:200]
        )
        return Response(
            {
                "planting_cycles": [
                    {
                        "id": c.pk,
                        "label": " · ".join(
                            filter(None, [c.crop_type.name, c.plot.name, c.season_label])
                        ),
                        "farm": c.farm.name,
                        "crop": c.crop_type.name,
                    }
                    for c in cycles
                ],
                "batches": [
                    {"id": b.pk, "label": b.name, "farm": b.farm.name, "species": b.species.name}
                    for b in batches
                ],
                "animals": [
                    {
                        "id": a.pk,
                        "label": f"{a.species.name} #{a.tag}",
                        "farm": a.farm.name,
                        "species": a.species.name,
                    }
                    for a in animals
                ],
            }
        )


# --- Inquiries --------------------------------------------------------------------------------
class StartInquiryView(MarketView):
    permission_classes = [IsAuthenticated]
    serializer_class = InquiryStartSerializer
    throttle_scope = "inquiries"

    @extend_schema(
        summary="Send an inquiry about a published listing (confirmed email required)",
        responses=InquiryDetailSerializer,
    )
    def post(self, request: Request, listing_id: int) -> Response:
        services.require_confirmed_email(request.user)
        listing = (
            services.public_listings().select_related("seller__user").filter(pk=listing_id).first()
        )
        if listing is None:
            raise Http404
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        inquiry = services.start_inquiry(
            listing,
            request.user,
            serializer.validated_data["message"],
            serializer.validated_data.get("quantity_wanted"),
            forwarded=serializer.validated_data["forwarded"],
        )
        return Response(
            InquiryDetailSerializer(inquiry, context=self.get_serializer_context()).data,
            status=status.HTTP_201_CREATED,
        )


class InquiryQuerysetMixin:
    def get_queryset(self):
        return services.participant_inquiries(self.request.user).select_related(
            "listing", "seller", "buyer"
        )

    def _inquiry(self, inquiry_id) -> Inquiry:
        inquiry = self.get_queryset().filter(pk=inquiry_id).first()
        if inquiry is None:
            raise Http404  # not a participant, or does not exist
        return inquiry


class InquiryListView(InquiryQuerysetMixin, MarketView):
    permission_classes = [IsAuthenticated]
    serializer_class = InquiryListSerializer

    @extend_schema(
        summary="My inquiries, as buyer or seller",
        parameters=[
            OpenApiParameter("role", OpenApiTypes.STR, enum=["buying", "selling"]),
            OpenApiParameter("status", OpenApiTypes.STR, enum=InquiryStatus.values),
            OpenApiParameter("listing", OpenApiTypes.INT),
        ],
        responses=InquiryListSerializer(many=True),
    )
    def get(self, request: Request) -> Response:
        qs = self.get_queryset()
        role = choice_param(request, "role", ["buying", "selling"])
        if role == "buying":
            qs = qs.filter(buyer=request.user)
        elif role == "selling":
            qs = qs.filter(seller__user=request.user)
        if value := choice_param(request, "status", InquiryStatus.values):
            qs = qs.filter(status=value)
        if (listing := int_param(request, "listing")) is not None:
            qs = qs.filter(listing_id=listing)
        qs = services.with_preview(qs).order_by("-last_message_at", "-id")
        return self.paginated(qs, InquiryListSerializer)


class InquiryDetailView(InquiryQuerysetMixin, MarketView):
    permission_classes = [IsAuthenticated]
    serializer_class = InquiryDetailSerializer

    @extend_schema(summary="An inquiry with its messages (participants only); marks it read")
    def get(self, request: Request, inquiry_id: int) -> Response:
        inquiry = self._inquiry(inquiry_id)
        services.mark_read(inquiry, request.user)
        return Response(self.get_serializer(inquiry).data)


class InquiryMessageView(InquiryQuerysetMixin, MarketView):
    permission_classes = [IsAuthenticated]
    serializer_class = MessageInputSerializer
    throttle_scope = "messages"

    @extend_schema(
        summary="Reply in an inquiry",
        description="Send ``message``, or ``forward`` a message from one of my own chats.",
        responses=InquiryDetailSerializer,
    )
    def post(self, request: Request, inquiry_id: int) -> Response:
        inquiry = self._inquiry(inquiry_id)
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        services.add_message(
            inquiry,
            request.user,
            data["message"],
            reply_to=data.get("reply_to"),
            forwarded=data["forwarded"],
        )
        inquiry = self._inquiry(inquiry_id)
        return Response(
            InquiryDetailSerializer(inquiry, context=self.get_serializer_context()).data,
            status=status.HTTP_201_CREATED,
        )


class InquiryReactionView(InquiryQuerysetMixin, MarketView):
    permission_classes = [IsAuthenticated]
    serializer_class = ReactionInputSerializer
    throttle_scope = "messages"

    @extend_schema(
        summary="React to a message in an inquiry, or remove my reaction",
        responses={200: InquiryDetailSerializer},
    )
    def post(self, request: Request, inquiry_id: int, message_id: int) -> Response:
        inquiry = self._inquiry(inquiry_id)
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        services.react(inquiry, request.user, message_id, serializer.validated_data["emoji"])
        return Response(
            InquiryDetailSerializer(inquiry, context=self.get_serializer_context()).data
        )


class InquiryCloseView(InquiryQuerysetMixin, MarketView):
    permission_classes = [IsAuthenticated]
    serializer_class = None

    @extend_schema(
        summary="Close an inquiry (either participant)",
        description="Closing means the conversation ended; it does not record a sale.",
        request=None,
        responses=InquiryDetailSerializer,
    )
    def post(self, request: Request, inquiry_id: int) -> Response:
        inquiry = services.close_inquiry(self._inquiry(inquiry_id), request.user)
        return Response(
            InquiryDetailSerializer(inquiry, context=self.get_serializer_context()).data
        )


class NotificationsView(MarketView):
    permission_classes = [IsAuthenticated]
    serializer_class = None

    @extend_schema(
        summary="Unread inquiries and orders waiting for the signed-in user",
        description="``orders``: sellers have confirmed orders to hand over, buyers have "
        "handed-over orders to confirm.",
        responses=inline_serializer(
            "MarketNotifications",
            fields={
                "buying": serializers.IntegerField(),
                "selling": serializers.IntegerField(),
                "total": serializers.IntegerField(),
                "orders": inline_serializer(
                    "OrderActionCounts",
                    fields={
                        "buying": serializers.IntegerField(),
                        "selling": serializers.IntegerField(),
                        "total": serializers.IntegerField(),
                    },
                ),
            },
        ),
    )
    def get(self, request: Request) -> Response:
        counts = services.unread_counts(request.user)
        orders = commerce.action_counts(request.user)
        orders["total"] = orders["buying"] + orders["selling"]
        return Response({**counts, "orders": orders})

"""Transport serializers.

The public provider projection lists every field visitors see: business name, districts,
vehicle types, capacity, badge. Never a phone, email, personal name or GPS position (DEC-43).
Pickup/drop-off details are shared only between the two parties of a request.
"""

from decimal import Decimal

from django.utils import timezone
from rest_framework import serializers

from apps.commerce.models import Order, OrderStatus
from apps.locations.models import AdministrativeArea, AreaLevel
from apps.marketplace.models import ReviewStatus
from apps.marketplace.serializers import buyer_label
from apps.transport import chats
from apps.transport.models import (
    TransportChat,
    TransportEvent,
    TransportMessage,
    TransportProvider,
    TransportRequest,
    VehicleType,
)
from apps.transport.services import role_in

DISTRICTS = AdministrativeArea.objects.filter(level=AreaLevel.DISTRICT)
MAX_SERVICE_DISTRICTS = 30


def _area(area) -> dict:
    return {"id": area.pk, "name": area.name}


class PublicProviderSerializer(serializers.ModelSerializer):
    reviewed = serializers.SerializerMethodField()
    base_district = serializers.SerializerMethodField()
    service_districts = serializers.SerializerMethodField()
    completed_jobs = serializers.IntegerField(read_only=True)

    class Meta:
        model = TransportProvider
        fields = [
            "id",
            "business_name",
            "description",
            "base_district",
            "service_districts",
            "vehicle_types",
            "max_load_kg",
            "accepting_requests",
            "reviewed",
            "completed_jobs",
        ]

    def get_reviewed(self, provider) -> bool:
        return provider.review_status == ReviewStatus.REVIEWED

    def get_base_district(self, provider) -> dict:
        return _area(provider.base_district)

    def get_service_districts(self, provider) -> list[dict]:
        return [_area(d) for d in provider.service_districts.all()]


class MyProviderSerializer(serializers.ModelSerializer):
    base_district = serializers.PrimaryKeyRelatedField(queryset=DISTRICTS)
    service_districts = serializers.PrimaryKeyRelatedField(queryset=DISTRICTS, many=True)
    vehicle_types = serializers.ListField(
        child=serializers.ChoiceField(choices=VehicleType.choices), min_length=1, max_length=6
    )
    suspended = serializers.SerializerMethodField()
    base_district_name = serializers.CharField(source="base_district.name", read_only=True)
    service_district_names = serializers.SerializerMethodField()

    class Meta:
        model = TransportProvider
        fields = [
            "id",
            "business_name",
            "description",
            "base_district",
            "base_district_name",
            "service_districts",
            "service_district_names",
            "vehicle_types",
            "max_load_kg",
            "accepting_requests",
            "review_status",
            "suspended",
            "created_at",
        ]
        read_only_fields = ["id", "review_status", "created_at"]
        extra_kwargs = {"description": {"max_length": 1000}}

    def get_suspended(self, provider) -> bool:
        return provider.suspended_at is not None

    def get_service_district_names(self, provider) -> list[dict]:
        return [_area(d) for d in provider.service_districts.all()]

    def validate_business_name(self, value: str) -> str:
        value = value.strip()
        if not value:
            raise serializers.ValidationError("This field may not be blank.")
        clash = TransportProvider.objects.filter(business_name__iexact=value)
        if self.instance is not None:
            clash = clash.exclude(pk=self.instance.pk)
        if clash.exists():
            raise serializers.ValidationError("Another transport provider already uses this name.")
        return value

    def validate_vehicle_types(self, value):
        return sorted(set(value))

    def validate_service_districts(self, value):
        if not value:
            raise serializers.ValidationError("Choose at least one district you serve.")
        if len(value) > MAX_SERVICE_DISTRICTS:
            raise serializers.ValidationError("Choose at most 30 districts.")
        return value

    def validate_max_load_kg(self, value):
        if value is not None and value <= 0:
            raise serializers.ValidationError("Enter a load greater than 0, or leave it empty.")
        return value


class RequestInputSerializer(serializers.Serializer):
    pickup_district = serializers.PrimaryKeyRelatedField(queryset=DISTRICTS)
    pickup_details = serializers.CharField(
        max_length=200, required=False, allow_blank=True, default=""
    )
    dropoff_district = serializers.PrimaryKeyRelatedField(queryset=DISTRICTS)
    dropoff_details = serializers.CharField(
        max_length=200, required=False, allow_blank=True, default=""
    )
    preferred_date = serializers.DateField()
    load_description = serializers.CharField(max_length=300)
    load_weight_kg = serializers.DecimalField(
        max_digits=10,
        decimal_places=1,
        min_value=Decimal("0.1"),
        required=False,
        allow_null=True,
    )
    order = serializers.IntegerField(required=False, allow_null=True, min_value=1)

    def validate_preferred_date(self, value):
        if value < timezone.localdate():
            raise serializers.ValidationError("Choose today or a later date.")
        return value

    def validate_load_description(self, value: str) -> str:
        value = value.strip()
        if not value:
            raise serializers.ValidationError("Describe what needs to be transported.")
        return value

    def validate_order(self, value):
        """Only one of your own marketplace orders (as buyer or seller), not cancelled."""
        if value is None:
            return None
        user = self.context["request"].user
        order = (
            Order.objects.filter(pk=value)
            .exclude(status=OrderStatus.CANCELLED)
            .filter(buyer=user)
            .first()
            or Order.objects.filter(pk=value, seller__user=user)
            .exclude(status=OrderStatus.CANCELLED)
            .first()
        )
        if order is None:
            raise serializers.ValidationError("Choose one of your own marketplace orders.")
        return order


class QuoteSerializer(serializers.Serializer):
    price_rwf = serializers.DecimalField(max_digits=14, decimal_places=2, min_value=Decimal("1"))
    note = serializers.CharField(max_length=300, required=False, allow_blank=True, default="")


class ReasonSerializer(serializers.Serializer):
    reason = serializers.CharField(min_length=3, max_length=300, trim_whitespace=True)


class FinanceFarmSerializer(serializers.Serializer):
    farm = serializers.IntegerField(min_value=1)


class RequestSerializer(serializers.ModelSerializer):
    role = serializers.SerializerMethodField()
    counterpart = serializers.SerializerMethodField()
    pickup_district = serializers.SerializerMethodField()
    dropoff_district = serializers.SerializerMethodField()
    needs_action = serializers.SerializerMethodField()

    class Meta:
        model = TransportRequest
        fields = [
            "id",
            "role",
            "counterpart",
            "pickup_district",
            "dropoff_district",
            "preferred_date",
            "load_description",
            "status",
            "quote_rwf",
            "needs_action",
            "created_at",
            "updated_at",
        ]

    def _user(self):
        return self.context["request"].user

    def get_role(self, req) -> str:
        return role_in(req, self._user())

    def get_counterpart(self, req) -> str:
        if self.get_role(req) == "requester":
            return req.provider.business_name
        return buyer_label(req.requester)

    def get_pickup_district(self, req) -> dict:
        return _area(req.pickup_district)

    def get_dropoff_district(self, req) -> dict:
        return _area(req.dropoff_district)

    def get_needs_action(self, req) -> bool:
        role, s = self.get_role(req), req.status
        if role == "provider":
            return s in ("requested", "scheduled", "picked_up")
        return s == "quoted"


class ProviderJobCountsSerializer(serializers.Serializer):
    requested = serializers.IntegerField()
    quoted = serializers.IntegerField()
    scheduled = serializers.IntegerField()
    picked_up = serializers.IntegerField()
    delivered = serializers.IntegerField()


class ProviderDashboardSerializer(serializers.Serializer):
    """A provider's own overview. Values are agreed quotes; AgriLink handles no payments."""

    provider = MyProviderSerializer()
    counts = ProviderJobCountsSerializer()
    delivered_last_30_days = serializers.IntegerField()
    value_last_30_days_rwf = serializers.DecimalField(max_digits=16, decimal_places=2)
    to_do = RequestSerializer(many=True)


class EventSerializer(serializers.ModelSerializer):
    by = serializers.SerializerMethodField()

    class Meta:
        model = TransportEvent
        fields = ["id", "event", "by", "from_status", "to_status", "note", "created_at"]

    def get_by(self, event) -> str:
        req, user = self.context["transport_request"], self.context["request"].user
        if event.actor_id == user.pk:
            return "me"
        return "provider" if event.actor_id == req.provider.user_id else "requester"


class RequestDetailSerializer(RequestSerializer):
    provider = serializers.SerializerMethodField()
    order = serializers.SerializerMethodField()
    events = serializers.SerializerMethodField()
    actions = serializers.SerializerMethodField()
    finance = serializers.SerializerMethodField()
    chat = serializers.SerializerMethodField()

    class Meta(RequestSerializer.Meta):
        fields = [
            *RequestSerializer.Meta.fields,
            "provider",
            "pickup_details",
            "dropoff_details",
            "load_weight_kg",
            "order",
            "quote_note",
            "quoted_at",
            "scheduled_at",
            "picked_up_at",
            "delivered_at",
            "closed_at",
            "close_reason",
            "events",
            "actions",
            "finance",
            "chat",
        ]

    def get_chat(self, req) -> int | None:
        """The chat of these two parties."""
        if "chat_id" in self.context:
            return self.context["chat_id"]
        pair = TransportChat.objects.filter(customer=req.requester_id, provider=req.provider_id)
        return pair.values_list("pk", flat=True).first()

    def get_provider(self, req) -> dict:
        return {"id": req.provider_id, "business_name": req.provider.business_name}

    def get_order(self, req) -> dict | None:
        """The linked order, only if the viewer is a party to it (the provider isn't)."""
        order = req.order
        user = self._user()
        if order is None or user.pk not in (order.buyer_id, order.seller.user_id):
            return None
        return {"id": order.pk, "title": order.title}

    def get_events(self, req) -> list[dict]:
        context = {**self.context, "transport_request": req}
        return EventSerializer(req.events.all(), many=True, context=context).data

    def get_actions(self, req) -> list[str]:
        role, s = self.get_role(req), req.status
        actions = []
        if role == "provider":
            if s in ("requested", "quoted"):
                actions += ["quote", "decline"]
            if s == "scheduled":
                actions += ["pickup", "cancel"]
            if s == "picked_up":
                actions.append("deliver")
        else:
            if s == "quoted":
                actions.append("accept")
            if s in ("requested", "quoted", "scheduled"):
                actions.append("cancel")
        if s == "delivered":
            actions.append("finance")
        return actions

    def get_finance(self, req) -> dict | None:
        txn = getattr(req, f"{self.get_role(req)}_transaction")
        if txn is None:
            return None
        return {
            "farm_id": txn.farm_id,
            "farm_name": txn.farm.name,
            "transaction_id": txn.pk,
            "kind": txn.kind,
            "category": txn.category,
            "amount_rwf": f"{txn.amount_rwf:.2f}",
            "date": txn.date.isoformat(),
        }


class ChatSerializer(serializers.ModelSerializer):
    role = serializers.SerializerMethodField()
    counterpart = serializers.SerializerMethodField()
    provider = serializers.SerializerMethodField()
    unread = serializers.SerializerMethodField()

    class Meta:
        model = TransportChat
        fields = [
            "id",
            "role",
            "counterpart",
            "provider",
            "unread",
            "last_message_at",
            "created_at",
        ]

    def _user(self):
        return self.context["request"].user

    def get_role(self, chat) -> str:
        return "requester" if chats.side_of(chat, self._user()) == "customer" else "provider"

    def get_counterpart(self, chat) -> str:
        if self.get_role(chat) == "requester":
            return chat.provider.business_name
        return buyer_label(chat.customer)

    def get_provider(self, chat) -> dict:
        provider = chat.provider
        return {
            "id": provider.pk,
            "business_name": provider.business_name,
            "accepting_requests": provider.accepting_requests,
            "suspended": provider.suspended_at is not None,
        }

    def get_unread(self, chat) -> bool:
        return chats.is_unread(chat, self._user())


class ChatListSerializer(ChatSerializer):
    """For the chat list; needs ``chats.with_preview``."""

    preview = serializers.SerializerMethodField()

    class Meta(ChatSerializer.Meta):
        fields = [*ChatSerializer.Meta.fields, "preview"]

    def get_preview(self, chat) -> dict:
        # A step of a request also moves last_message_at, without adding a message.
        is_request = chat.newest_at is None or chat.last_message_at > chat.newest_at
        return {
            "kind": "request" if is_request else "message",
            "from_me": chat.last_sender_id == self._user().pk,
            "text": "" if is_request else chat.newest_body[:140],
        }


class ChatMessageSerializer(serializers.ModelSerializer):
    from_me = serializers.SerializerMethodField()
    sender = serializers.SerializerMethodField()

    class Meta:
        model = TransportMessage
        fields = ["id", "from_me", "sender", "body", "created_at"]

    def get_from_me(self, message) -> bool:
        return message.sender_id == self.context["request"].user.pk

    def get_sender(self, message) -> str:
        chat = self.context["chat"]
        if message.sender_id == chat.customer_id:
            return buyer_label(chat.customer)
        return chat.provider.business_name


class ChatDetailSerializer(ChatSerializer):
    """Needs ``requests`` in the context: the pair's transport requests."""

    messages = serializers.SerializerMethodField()
    requests = serializers.SerializerMethodField()

    class Meta(ChatSerializer.Meta):
        fields = [*ChatSerializer.Meta.fields, "messages", "requests"]

    def get_messages(self, chat) -> list[dict]:
        context = {**self.context, "chat": chat}
        return ChatMessageSerializer(chat.messages.all(), many=True, context=context).data

    def get_requests(self, chat) -> list[dict]:
        context = {**self.context, "chat_id": chat.pk}
        return RequestDetailSerializer(self.context["requests"], many=True, context=context).data

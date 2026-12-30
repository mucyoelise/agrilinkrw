"""Chats between customers and transport companies (DEC-68).

One chat per customer and company. Transport requests between the two appear in the same chat,
so each step of a request counts as activity there. Only the two parties can read a chat.
"""

import logging

from django.db import transaction
from django.db.models import F, OuterRef, Q, Subquery
from django.utils import timezone
from django.utils.text import format_lazy
from django.utils.translation import gettext_lazy as _
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError

from apps.marketplace.messaging import replied_message, set_reaction
from apps.marketplace.services import notify, should_email
from apps.transport.models import TransportChat, TransportMessage, TransportProvider

audit = logging.getLogger("agrilink.audit")

SUSPENDED = _("This transport company is suspended, so no new messages can be sent.")


def party_chats(user):
    return TransportChat.objects.filter(Q(customer=user) | Q(provider__user=user)).select_related(
        "customer", "provider"
    )


def side_of(chat: TransportChat, user) -> str:
    """The user's side, matching the ``*_read_at`` field names."""
    return "customer" if chat.customer_id == user.pk else "provider"


def chat_path(chat: TransportChat, side: str) -> str:
    # The role keeps people who are also customers in their company portal.
    return f"/messages/transport/{chat.pk}" + ("?role=provider" if side == "provider" else "")


def with_preview(chats):
    newest = TransportMessage.objects.filter(chat=OuterRef("pk")).order_by("-created_at", "-id")
    return chats.annotate(
        newest_body=Subquery(newest.values("body")[:1]),
        newest_at=Subquery(newest.values("created_at")[:1]),
    )


def _touch(chat: TransportChat, user, when) -> None:
    read_field = f"{side_of(chat, user)}_read_at"
    chat.last_sender = user
    chat.last_message_at = when
    setattr(chat, read_field, when)
    chat.save(update_fields=["last_sender", "last_message_at", read_field])


def _open_chat(customer, provider: TransportProvider, user) -> tuple[TransportChat, bool]:
    """The pair's chat, locked for this transaction; created if this is their first contact."""
    now = timezone.now()
    chat, created = TransportChat.objects.get_or_create(
        customer=customer,
        provider=provider,
        defaults={"last_sender": user, "last_message_at": now},
    )
    return TransportChat.objects.select_for_update().get(pk=chat.pk), created


def record_request_activity(req, user) -> None:
    """A step of a request moves the chat up for the other side. The request sends the email."""
    chat, _created = _open_chat(req.requester, req.provider, user)
    _touch(chat, user, timezone.now())


@transaction.atomic
def start_chat(
    provider: TransportProvider, customer, body: str, *, forwarded: bool = False
) -> TransportChat:
    if provider.user_id == customer.pk:
        raise ValidationError({"detail": _("You cannot send a message to your own company.")})
    chat, created = _open_chat(customer, provider, customer)
    _send(chat, customer, body, first=created, forwarded=forwarded)
    if created:
        audit.info("transport.chat_created chat=%s by=%s", chat.pk, customer.pk)
    return chat


@transaction.atomic
def add_message(
    chat: TransportChat, user, body: str, *, reply_to: int | None = None, forwarded: bool = False
) -> None:
    chat = TransportChat.objects.select_for_update().get(pk=chat.pk)
    if chat.provider.suspended_at is not None:
        raise PermissionDenied(SUSPENDED)
    _send(chat, user, body, reply_to=replied_message(chat, reply_to), forwarded=forwarded)


@transaction.atomic
def react(chat: TransportChat, user, message_id: int, emoji: str | None) -> None:
    chat = TransportChat.objects.select_for_update().get(pk=chat.pk)
    message = chat.messages.filter(pk=message_id).first()
    if message is None:
        raise NotFound
    if chat.provider.suspended_at is not None:
        raise PermissionDenied(SUSPENDED)
    set_reaction(message, user, emoji)


def _send(
    chat: TransportChat, user, body: str, *, first=False, reply_to=None, forwarded=False
) -> None:
    other = "provider" if side_of(chat, user) == "customer" else "customer"
    send_email = first or should_email(chat, user, other)
    message = TransportMessage.objects.create(
        chat=chat, sender=user, body=body, reply_to=reply_to, forwarded=forwarded
    )
    _touch(chat, user, message.created_at)
    if send_email:
        recipient = chat.provider.user if other == "provider" else chat.customer
        line = (
            _("A customer sent your transport company a message.")
            if other == "provider"
            else format_lazy(
                _("There is a new message from “{name}”."), name=chat.provider.business_name
            )
        )
        path = chat_path(chat, other)
        transaction.on_commit(lambda: notify(recipient, _("New message"), line, path))


def mark_read(chat: TransportChat, user) -> None:
    field = f"{side_of(chat, user)}_read_at"
    setattr(chat, field, timezone.now())
    chat.save(update_fields=[field])


def is_unread(chat: TransportChat, user) -> bool:
    if chat.last_sender_id == user.pk:
        return False
    read_at = getattr(chat, f"{side_of(chat, user)}_read_at")
    return read_at is None or read_at < chat.last_message_at


def unread_counts(user) -> dict:
    def count(side: str, **mine) -> int:
        field = f"{side}_read_at"
        unread = Q(**{f"{field}__isnull": True}) | Q(**{f"{field}__lt": F("last_message_at")})
        return TransportChat.objects.filter(unread, **mine).exclude(last_sender=user).count()

    return {
        "requester": count("customer", customer=user),
        "provider": count("provider", provider__user=user),
    }

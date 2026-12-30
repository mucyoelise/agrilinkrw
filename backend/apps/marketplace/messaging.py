"""What product chats and transport chats share: replies, forwarding and reactions (DEC-71)."""

from django.utils.translation import gettext_lazy as _
from rest_framework.exceptions import ValidationError

PRODUCT = "product"
TRANSPORT = "transport"
CHAT_KINDS = [PRODUCT, TRANSPORT]


def forwarded_text(user, chat: str, message_id: int) -> str:
    """The text of a message the user can read. Unknown and private messages look the same."""
    from apps.marketplace.services import participant_inquiries

    if chat == PRODUCT:
        from apps.marketplace.models import InquiryMessage

        found = InquiryMessage.objects.filter(inquiry__in=participant_inquiries(user))
    else:
        from apps.transport.chats import party_chats  # transport builds on this app
        from apps.transport.models import TransportMessage

        found = TransportMessage.objects.filter(chat__in=party_chats(user))
    body = found.filter(pk=message_id).values_list("body", flat=True).first()
    if body is None:
        raise ValidationError({"forward": _("This message was not found.")})
    return body


def replied_message(conversation, message_id: int | None):
    """The message being answered, which must be in the same conversation."""
    if message_id is None:
        return None
    message = conversation.messages.filter(pk=message_id).first()
    if message is None:
        raise ValidationError({"reply_to": _("The message you are replying to was not found.")})
    return message


def set_reaction(message, user, emoji: str | None) -> None:
    """Sets, replaces or (without an emoji) removes the user's reaction. Sends no email."""
    if emoji:
        message.reactions.update_or_create(user=user, defaults={"emoji": emoji})
    else:
        message.reactions.filter(user=user).delete()

"""Marketplace rules: who may sell, private source links, inquiry state changes, notifications."""

import logging
from datetime import timedelta

from django.db import IntegrityError, transaction
from django.db.models import F, OuterRef, Q, Subquery
from django.utils import timezone
from django.utils.text import format_lazy
from django.utils.translation import gettext_lazy as _
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError

from apps.core.emails import frontend_link, send_to_user
from apps.farms.access import EDITORS
from apps.farms.models import FarmMembership
from apps.marketplace.messaging import replied_message, set_reaction
from apps.marketplace.models import (
    Inquiry,
    InquiryMessage,
    InquiryStatus,
    Listing,
    ListingStatus,
    SellerProfile,
)

audit = logging.getLogger("agrilink.audit")

EMAIL_REQUIRED = _("Confirm your email address before using the marketplace.")
NO_PROFILE = _("Create your seller profile first.")
SUSPENDED = _("This shop is suspended. Contact AgriLink support.")


def require_confirmed_email(user) -> None:
    if user.email_verified_at is None:
        raise PermissionDenied(EMAIL_REQUIRED)


def seller_of(user) -> SellerProfile:
    """The user's own seller profile, usable for selling (404 if none, 403 if suspended)."""
    profile = SellerProfile.objects.filter(user=user).select_related("district__parent").first()
    if profile is None:
        raise NotFound(NO_PROFILE)
    if profile.suspended_at is not None:
        raise PermissionDenied(SUSPENDED)
    return profile


def public_listings():
    """Listings anyone may see: published, from a shop that is not suspended."""
    return Listing.objects.filter(status=ListingStatus.PUBLISHED, seller__suspended_at__isnull=True)


# --- Private links to farm records ------------------------------------------------------------
def editable_farm_ids(user) -> list[int]:
    return list(
        FarmMembership.objects.filter(
            user=user, role__in=EDITORS, farm__archived_at__isnull=True
        ).values_list("farm_id", flat=True)
    )


# --- Notifications ----------------------------------------------------------------------------
def notify(user, subject: str, line: str, path: str = "/messages") -> None:
    """Short email without message text or terms; the details stay in the app (DEC-37)."""
    send_to_user(
        user,
        kind="notification",
        subject=format_lazy("{} — AgriLink Rwanda", subject),
        template="emails/notification",
        context={"heading": subject, "line": line, "link": frontend_link(path)},
    )


# --- Inquiries --------------------------------------------------------------------------------
@transaction.atomic
def start_inquiry(
    listing: Listing, buyer, body: str, quantity, *, forwarded: bool = False
) -> Inquiry:
    if listing.seller.user_id == buyer.pk:
        raise ValidationError({"detail": _("You cannot send an inquiry about your own listing.")})
    now = timezone.now()
    try:
        with transaction.atomic():
            inquiry = Inquiry.objects.create(
                listing=listing,
                buyer=buyer,
                seller=listing.seller,
                quantity_wanted=quantity,
                last_sender=buyer,
                last_message_at=now,
                buyer_read_at=now,
            )
    except IntegrityError:
        existing = Inquiry.objects.filter(listing=listing, buyer=buyer).exclude(
            status=InquiryStatus.CLOSED
        )
        raise ValidationError(
            {
                "detail": _("You already have an open inquiry about this listing."),
                "inquiry": existing.values_list("pk", flat=True).first(),
            }
        ) from None
    InquiryMessage.objects.create(inquiry=inquiry, sender=buyer, body=body, forwarded=forwarded)
    audit.info("inquiry.created inquiry=%s listing=%s buyer=%s", inquiry.pk, listing.pk, buyer.pk)
    transaction.on_commit(
        lambda: notify(
            listing.seller.user,
            _("New inquiry"),
            format_lazy(
                _("A buyer sent an inquiry about your listing “{title}”."), title=listing.title
            ),
            f"/messages/{inquiry.pk}",
        )
    )
    return inquiry


def participant_inquiries(user):
    return Inquiry.objects.filter(Q(buyer=user) | Q(seller__user=user))


def role_in(inquiry: Inquiry, user) -> str:
    return "buyer" if inquiry.buyer_id == user.pk else "seller"


def with_preview(inquiries):
    """Adds the newest message and the listing photos, for the chat list."""
    newest = InquiryMessage.objects.filter(inquiry=OuterRef("pk")).order_by("-created_at", "-id")
    return inquiries.annotate(
        newest_body=Subquery(newest.values("body")[:1]),
        newest_at=Subquery(newest.values("created_at")[:1]),
    ).prefetch_related("listing__photos")


# An open chat refreshes every few seconds and each refresh marks it read, so someone who read
# it this recently is looking at it.
READING_NOW = timedelta(seconds=30)


def should_email(conversation, sender, recipient_role: str) -> bool:
    """One email per unread stretch: none while the recipient reads along, none for follow-ups."""
    read_at = getattr(conversation, f"{recipient_role}_read_at")
    if read_at is None:
        return False  # never opened: the first message already sent an email
    if timezone.now() - read_at < READING_NOW:
        return False
    already_emailed = conversation.messages.filter(
        sender=sender, created_at__gte=read_at + READING_NOW
    ).exists()
    return not already_emailed


@transaction.atomic
def add_message(
    inquiry: Inquiry, user, body: str, *, reply_to: int | None = None, forwarded: bool = False
) -> InquiryMessage:
    inquiry = Inquiry.objects.select_for_update().get(pk=inquiry.pk)
    if inquiry.status == InquiryStatus.CLOSED:
        raise ValidationError({"detail": _("This inquiry is closed.")})
    answered = replied_message(inquiry, reply_to)
    role = role_in(inquiry, user)
    send_email = should_email(inquiry, user, "seller" if role == "buyer" else "buyer")
    message = InquiryMessage.objects.create(
        inquiry=inquiry, sender=user, body=body, reply_to=answered, forwarded=forwarded
    )
    inquiry.status = InquiryStatus.ANSWERED if role == "seller" else InquiryStatus.OPEN
    inquiry.last_sender = user
    inquiry.last_message_at = message.created_at
    setattr(inquiry, f"{role}_read_at", message.created_at)
    inquiry.save(update_fields=["status", "last_sender", "last_message_at", f"{role}_read_at"])
    recipient = inquiry.seller.user if role == "buyer" else inquiry.buyer
    title = inquiry.listing.title
    if send_email:
        transaction.on_commit(
            lambda: notify(
                recipient,
                _("New reply"),
                format_lazy(_("There is a new message about “{title}”."), title=title),
                f"/messages/{inquiry.pk}",
            )
        )
    return message


@transaction.atomic
def react(inquiry: Inquiry, user, message_id: int, emoji: str | None) -> None:
    inquiry = Inquiry.objects.select_for_update().get(pk=inquiry.pk)
    message = inquiry.messages.filter(pk=message_id).first()
    if message is None:
        raise NotFound
    if inquiry.status == InquiryStatus.CLOSED:
        raise ValidationError({"detail": _("This inquiry is closed.")})
    set_reaction(message, user, emoji)


@transaction.atomic
def close_inquiry(inquiry: Inquiry, user) -> Inquiry:
    from apps.commerce.services import withdraw_pending_on_close  # commerce builds on this app

    inquiry = (
        Inquiry.objects.select_for_update()
        .select_related("listing", "seller", "buyer")
        .get(pk=inquiry.pk)
    )
    if inquiry.status != InquiryStatus.CLOSED:
        withdraw_pending_on_close(inquiry, user)
        inquiry.status = InquiryStatus.CLOSED
        inquiry.closed_at = timezone.now()
        inquiry.closed_by = user
        inquiry.save(update_fields=["status", "closed_at", "closed_by"])
        audit.info("inquiry.closed inquiry=%s by=%s", inquiry.pk, user.pk)
    return inquiry


def mark_read(inquiry: Inquiry, user) -> None:
    field = f"{role_in(inquiry, user)}_read_at"
    setattr(inquiry, field, timezone.now())
    inquiry.save(update_fields=[field])


def is_unread(inquiry: Inquiry, user) -> bool:
    if inquiry.last_sender_id == user.pk:
        return False
    read_at = getattr(inquiry, f"{role_in(inquiry, user)}_read_at")
    return read_at is None or read_at < inquiry.last_message_at


def unread_counts(user) -> dict:
    unread = ~Q(last_sender=user)
    buying = Inquiry.objects.filter(unread, buyer=user).filter(
        Q(buyer_read_at__isnull=True) | Q(buyer_read_at__lt=F("last_message_at"))
    )
    selling = Inquiry.objects.filter(unread, seller__user=user).filter(
        Q(seller_read_at__isnull=True) | Q(seller_read_at__lt=F("last_message_at"))
    )
    counts = {"buying": buying.count(), "selling": selling.count()}
    counts["total"] = counts["buying"] + counts["selling"]
    return counts

"""Branded transactional email: one place that renders, rate-limits and sends.

Every email has a plain-text body and an HTML alternative rendered from
``<template>.txt`` / ``<template>.html`` (the HTML extends ``emails/base.html``).
Delivery goes through Django's configured ``EMAIL_BACKEND`` (console, SMTP or the HTTPS
backend in ``apps.core.email_backends``), so switching provider never changes this code.

Failures are logged with the user id and a short error class only: never the address,
the message, or any credential.
"""

import logging
import smtplib
import time
from enum import StrEnum

from django.conf import settings
from django.core.cache import cache
from django.core.mail import EmailMultiAlternatives
from django.template.loader import render_to_string
from django.utils.translation import override

logger = logging.getLogger(__name__)

APP_NAME = "AgriLink Rwanda"


class SendResult(StrEnum):
    SENT = "sent"  # accepted by the configured backend (not proof of inbox delivery)
    LIMITED = "limited"  # suppressed by the per-recipient limit
    FAILED = "failed"  # backend raised; details are in the server log


def describe_email_error(exc: BaseException) -> str:
    """A short, credential-free description of a delivery error, safe to log or print."""
    if isinstance(exc, smtplib.SMTPAuthenticationError):
        return f"SMTP authentication failed (code {exc.smtp_code})"
    if isinstance(exc, smtplib.SMTPResponseException):
        return f"SMTP server refused the message (code {exc.smtp_code})"
    if isinstance(exc, smtplib.SMTPRecipientsRefused):
        return "SMTP server refused the recipient"
    if isinstance(exc, smtplib.SMTPException):
        return f"SMTP error ({exc.__class__.__name__})"
    if isinstance(exc, TimeoutError):
        return "Timed out connecting to the email server"
    if isinstance(exc, OSError):
        return f"Could not connect to the email server ({exc.__class__.__name__})"
    # EmailDeliveryError messages are written to be safe (status code + provider reason).
    from apps.core.email_backends import EmailDeliveryError

    if isinstance(exc, EmailDeliveryError):
        return str(exc)
    return exc.__class__.__name__


def frontend_link(path: str, query: str = "") -> str:
    base = settings.FRONTEND_URL.rstrip("/")
    return f"{base}{path}{'?' + query if query else ''}"


def build_message(to: str, subject: str, template: str, context: dict) -> EmailMultiAlternatives:
    subject = str(subject)  # may be a lazy translation
    context = {
        "app_name": APP_NAME,
        "frontend_url": settings.FRONTEND_URL.rstrip("/"),
        "subject": subject,
        **context,
    }
    text = render_to_string(f"{template}.txt", context)
    html = render_to_string(f"{template}.html", context)
    message = EmailMultiAlternatives(subject, text, settings.DEFAULT_FROM_EMAIL, [to])
    message.attach_alternative(html, "text/html")
    return message


def _within_recipient_limit(kind: str, user_pk) -> bool:
    """At most one ``kind`` email per cooldown and N per hour for one account.

    Keyed by user id (no address in the cache). Protects inboxes from being flooded through
    endpoints such as password reset, which are anonymous and so only limited per IP.
    """
    cooldown = settings.EMAIL_RECIPIENT_COOLDOWN_SECONDS
    hourly = settings.EMAIL_RECIPIENT_HOURLY_LIMIT
    key = f"email-limit:{kind}:{user_pk}"
    now = time.time()
    history = [t for t in cache.get(key, []) if now - t < 3600]
    if (history and now - history[-1] < cooldown) or len(history) >= hourly:
        return False
    history.append(now)
    cache.set(key, history, 3600)
    return True


def send_to_user(
    user,
    *,
    kind: str,
    subject: str,
    template: str,
    context: dict | None = None,
    limit: bool = False,
) -> SendResult:
    """Render and send one email to ``user``, in the language that person chose.

    Never raises on delivery failure. Whoever caused the email may use another language, so
    ``subject`` and texts in ``context`` must be lazy translations.
    """
    if limit and not _within_recipient_limit(kind, user.pk):
        logger.info("Suppressed %s email to user %s (recipient limit)", kind, user.pk)
        return SendResult.LIMITED
    with override(user.preferred_language):
        message = build_message(user.email, subject, template, {"user": user, **(context or {})})
    try:
        message.send()
    except Exception as exc:
        logger.error(
            "Failed to send %s email to user %s: %s", kind, user.pk, describe_email_error(exc)
        )
        return SendResult.FAILED
    return SendResult.SENT

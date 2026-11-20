"""Transactional account emails.

Delivery uses Django's configured EMAIL_BACKEND. In development this is the console backend:
messages are printed to the runserver output and nothing is sent (no email gateway in Phase 1).
"""

import logging
from urllib.parse import urlencode

from django.conf import settings
from django.core.mail import send_mail
from django.template.loader import render_to_string

from apps.accounts.models import User
from apps.accounts.tokens import encode_uid, make_email_verification_token, password_reset_tokens

logger = logging.getLogger(__name__)


def _frontend_url(path: str, params: dict[str, str]) -> str:
    return f"{settings.FRONTEND_URL.rstrip('/')}{path}?{urlencode(params)}"


def _send(user: User, template: str, subject: str, link: str) -> None:
    body = render_to_string(
        f"accounts/email/{template}.txt",
        {"user": user, "link": link, "app_name": "AgriLink Rwanda"},
    )
    try:
        send_mail(subject, body, settings.DEFAULT_FROM_EMAIL, [user.email])
    except Exception:
        # Never reveal delivery failures to the client (account enumeration); log for operators.
        logger.exception("Failed to send %s email to user %s", template, user.pk)


def send_verification_email(user: User) -> None:
    link = _frontend_url("/verify-email", {"token": make_email_verification_token(user)})
    _send(user, "verify_email", "Confirm your email address — AgriLink Rwanda", link)


def send_password_reset_email(user: User) -> None:
    link = _frontend_url(
        "/reset-password",
        {"uid": encode_uid(user), "token": password_reset_tokens.make_token(user)},
    )
    _send(user, "password_reset", "Reset your password — AgriLink Rwanda", link)

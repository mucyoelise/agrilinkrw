"""Transactional account emails (verification and password reset).

Rendering, the per-account limit and delivery are in ``apps.core.emails``; the provider is
chosen by ``DJANGO_EMAIL_PROVIDER`` (console in development by default, see settings).
"""

from urllib.parse import urlencode

from django.conf import settings

from apps.accounts.models import ApprovalStatus, RoleRequest, User
from apps.accounts.tokens import (
    EMAIL_VERIFICATION_MAX_AGE,
    encode_uid,
    make_email_verification_token,
    password_reset_tokens,
)
from apps.core.emails import SendResult, frontend_link, send_to_user


def _duration(seconds: int) -> str:
    hours = seconds // 3600
    if hours >= 24 and hours % 24 == 0:
        days = hours // 24
        return f"{days} day{'s' if days != 1 else ''}"
    return f"{hours} hour{'s' if hours != 1 else ''}"


def send_verification_email(user: User) -> SendResult:
    link = frontend_link("/verify-email", urlencode({"token": make_email_verification_token(user)}))
    return send_to_user(
        user,
        kind="verify_email",
        subject="Confirm your email address — AgriLink Rwanda",
        template="accounts/email/verify_email",
        context={"link": link, "expires": _duration(EMAIL_VERIFICATION_MAX_AGE)},
        limit=True,
    )


def send_password_reset_email(user: User) -> SendResult:
    query = urlencode({"uid": encode_uid(user), "token": password_reset_tokens.make_token(user)})
    return send_to_user(
        user,
        kind="password_reset",
        subject="Reset your AgriLink Rwanda password",
        template="accounts/email/password_reset",
        context={
            "link": frontend_link("/reset-password", query),
            "expires": _duration(settings.PASSWORD_RESET_TIMEOUT),
        },
        limit=True,
    )


def send_approval_email(user: User) -> SendResult:
    return send_to_user(
        user,
        kind="registration_approved",
        subject="Your AgriLink Rwanda account is approved",
        template="accounts/email/registration_approved",
        context={"link": frontend_link("/login", urlencode({"next": "/welcome"}))},
    )


def send_rejection_email(user: User) -> SendResult:
    return send_to_user(
        user,
        kind="registration_rejected",
        subject="Your AgriLink Rwanda registration",
        template="accounts/email/registration_rejected",
        context={},
    )


def send_role_decision_email(request: RoleRequest) -> SendResult:
    return send_to_user(
        request.user,
        kind="role_decision",
        subject="Your role request on AgriLink Rwanda",
        template="accounts/email/role_decision",
        context={
            "approved": request.status == ApprovalStatus.APPROVED,
            "role": request.get_role_display(),
            "note": request.decision_note,
            "link": frontend_link("/account"),
        },
    )

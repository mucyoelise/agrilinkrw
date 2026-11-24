"""Send ONE test email to ONE address an operator types, and report what the server said.

    python manage.py send_test_email --to you@example.com [--provider smtp]

It never reads the user table and never sends to more than one address. Credentials are not
printed: only whether they are set. A successful result means the email server or provider
*accepted* the message; it does not prove the message reached the inbox (check Inbox and Spam).
"""

import contextlib
import secrets
import smtplib

from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.mail import get_connection
from django.core.management.base import BaseCommand, CommandError
from django.core.validators import validate_email
from django.utils import timezone

from apps.core.emails import build_message, describe_email_error

SUBJECT = "AgriLink Rwanda email delivery test"


def _mask(address: str) -> str:
    name, _, domain = address.partition("@")
    return f"{name[:1]}***@{domain}" if domain else ("(set)" if address else "(not set)")


class Command(BaseCommand):
    help = "Send one test email to the given address and report the server response."

    def add_arguments(self, parser) -> None:
        parser.add_argument("--to", required=True, help="The single recipient address.")
        parser.add_argument(
            "--provider",
            choices=sorted(settings.EMAIL_PROVIDERS),
            help="Use this provider for this one message only, instead of "
            "DJANGO_EMAIL_PROVIDER (e.g. test Gmail SMTP while the app stays on console).",
        )

    def handle(self, *args, **options) -> None:
        to = options["to"].strip()
        if "," in to or ";" in to:
            raise CommandError("Give exactly one recipient address.")
        try:
            validate_email(to)
        except ValidationError:
            raise CommandError("That is not a valid email address.") from None

        provider = options.get("provider")
        backend = settings.EMAIL_PROVIDERS[provider] if provider else settings.EMAIL_BACKEND
        self.stdout.write(f"Backend:  {backend}")
        if backend.endswith("smtp.EmailBackend"):
            tls = "STARTTLS" if settings.EMAIL_USE_TLS else "no TLS"
            self.stdout.write(f"Server:   {settings.EMAIL_HOST}:{settings.EMAIL_PORT} ({tls})")
            self.stdout.write(f"Username: {_mask(settings.EMAIL_HOST_USER)}")
            password = "set" if settings.EMAIL_HOST_PASSWORD else "NOT SET"
            self.stdout.write(f"Password: {password}")
            if not settings.EMAIL_HOST_PASSWORD:
                raise CommandError("DJANGO_EMAIL_HOST_PASSWORD is empty in backend/.env.")
        elif backend.endswith("ResendEmailBackend"):
            self.stdout.write(f"API key:  {'set' if settings.RESEND_API_KEY else 'NOT SET'}")
        elif backend.endswith("console.EmailBackend"):
            self.stdout.write(
                self.style.WARNING(
                    "The console backend prints the email below; nothing is sent. "
                    "Add --provider smtp to send a real email."
                )
            )
        self.stdout.write(f"From:     {settings.DEFAULT_FROM_EMAIL}")
        self.stdout.write(f"To:       {to}")

        reference = secrets.token_hex(4).upper()
        sent_at = timezone.localtime().strftime("%Y-%m-%d %H:%M %Z")
        message = build_message(
            to,
            f"{SUBJECT} ({reference})",
            "emails/test_email",
            {"provider": provider or _provider_label(), "reference": reference, "sent_at": sent_at},
        )

        connection = get_connection(backend)
        smtp_replies: list = []
        try:
            connection.open()
            smtp = getattr(connection, "connection", None)
            if smtp is not None and hasattr(smtp, "data"):
                original_data = smtp.data

                def recording_data(msg, _original=original_data):
                    reply = _original(msg)
                    smtp_replies.append(reply)
                    return reply

                smtp.data = recording_data
            sent = connection.send_messages([message])
        except Exception as exc:
            reason = describe_email_error(exc)
            raise CommandError(f"Sending failed: {reason}. {_hint(exc)}") from None
        finally:
            with contextlib.suppress(Exception):  # closing a failed connection is best effort
                connection.close()

        if not sent:
            raise CommandError("The backend reported that no message was sent.")
        if smtp_replies:
            code, reply = smtp_replies[-1]
            text = reply.decode(errors="replace") if isinstance(reply, bytes) else str(reply)
            accepted = f"SMTP server accepted the message: {code} {text}"
            self.stdout.write(self.style.SUCCESS(accepted))
        elif getattr(message, "provider_message_id", ""):
            self.stdout.write(
                self.style.SUCCESS(
                    "Provider accepted the message, id " + message.provider_message_id
                )
            )
        else:
            self.stdout.write(self.style.SUCCESS("The backend accepted the message."))
        self.stdout.write(
            f"Reference {reference}. Acceptance is not inbox delivery: look for the subject "
            f'"{SUBJECT} ({reference})" in Inbox and Spam.'
        )


def _provider_label() -> str:
    if settings.EMAIL_PROVIDERS.get(settings.EMAIL_PROVIDER) == settings.EMAIL_BACKEND:
        return settings.EMAIL_PROVIDER
    return settings.EMAIL_BACKEND.rsplit(".", 1)[-1]


def _hint(exc: BaseException) -> str:
    if isinstance(exc, smtplib.SMTPAuthenticationError):
        return (
            "Check DJANGO_EMAIL_HOST_USER (the full Gmail address) and that "
            "DJANGO_EMAIL_HOST_PASSWORD is a 16-character Google App Password, "
            "not the normal account password."
        )
    if isinstance(exc, OSError) and not isinstance(exc, smtplib.SMTPException):
        return "Check DJANGO_EMAIL_HOST / DJANGO_EMAIL_PORT and that this network allows the port."
    return ""

"""Transactional email: templates, links, tokens, limits, failures and delivery backends.

Everything here uses Django's in-memory backend or fakes; no real email is ever sent.
"""

import io
import json
import logging
import smtplib
import urllib.error
from datetime import datetime, timedelta
from unittest import mock
from urllib.parse import parse_qs, urlparse

import pytest
from django.conf import settings
from django.contrib.auth.tokens import PasswordResetTokenGenerator
from django.core import mail
from django.core.exceptions import ImproperlyConfigured
from django.core.mail import EmailMultiAlternatives
from django.core.management import CommandError, call_command
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.tokens import EMAIL_VERIFICATION_MAX_AGE, make_email_verification_token
from apps.core.email_backends import EmailDeliveryError, ResendEmailBackend
from apps.marketplace.services import notify

RESET = "v1:auth-password-reset"
RESET_CONFIRM = "v1:auth-password-reset-confirm"
VERIFY = "v1:auth-email-verify"
RESEND = "v1:auth-email-verify-resend"
FAKE_SECRET = "fake-app-password-for-tests"  # noqa: S105 - not a real credential


def html_of(message) -> str:
    [(content, mimetype)] = message.alternatives
    assert mimetype == "text/html"
    return content


def link_in(text: str, path: str) -> dict[str, str]:
    url = next(word for word in text.split() if path in word)
    parsed = urlparse(url.strip('"<>'))
    return {k: v[0] for k, v in parse_qs(parsed.query).items()}


def test_automated_tests_use_the_in_memory_backend() -> None:
    # Even when backend/.env selects SMTP, the test runner swaps in locmem: nothing leaves.
    assert settings.EMAIL_BACKEND == "django.core.mail.backends.locmem.EmailBackend"


# --- Templates and links ----------------------------------------------------------------------
@pytest.mark.django_db
def test_verification_email_is_branded_with_text_and_html(api, settings) -> None:
    settings.FRONTEND_URL = "https://agrilinkrw.teclk.com/"
    api.post(
        reverse("v1:auth-register"),
        {"email": "aline@example.com", "password": "Kigali-Harvest-2026!", "first_name": "Aline"},
        format="json",
    )

    [message] = mail.outbox
    html = html_of(message)
    assert message.subject == "Confirm your email address — AgriLink Rwanda"
    assert message.to == ["aline@example.com"]
    assert "Hello Aline" in message.body and "Hello Aline" in html
    assert "https://agrilinkrw.teclk.com/verify-email?token=" in message.body
    assert 'href="https://agrilinkrw.teclk.com/verify-email?token=' in html
    assert "3 days" in message.body and "3 days" in html
    assert "<!doctype html>" in html.lower() and 'name="viewport"' in html
    # The token in the text and HTML parts is the same and is accepted.
    token = link_in(message.body, "/verify-email")["token"]
    assert APIClient().post(reverse(VERIFY), {"token": token}).status_code == 200


@pytest.mark.django_db
def test_password_reset_email_link_works_once(api, make_user) -> None:
    make_user(email="jean@example.com", first_name="Jean")
    api.post(reverse(RESET), {"email": "jean@example.com"})

    [message] = mail.outbox
    assert message.subject == "Reset your AgriLink Rwanda password"
    assert "2 hours" in message.body and "can be used once" in html_of(message)
    params = link_in(message.body, "/reset-password")
    assert set(params) == {"uid", "token"}
    url = reverse(RESET_CONFIRM)
    assert api.post(url, {**params, "new_password": "Brand-New-Pass-77"}).status_code == 200
    assert api.post(url, {**params, "new_password": "Other-Pass-88"}).status_code == 400


@pytest.mark.django_db
def test_notification_html_has_no_private_details(make_user) -> None:
    user = make_user(email="seller@example.com", first_name="Eric")
    notify(user, "New inquiry", "A buyer sent an inquiry about your listing “Beans”.")

    [message] = mail.outbox
    assert message.subject == "New inquiry — AgriLink Rwanda"
    assert message.body.count("/market/inquiries") == 1
    html = html_of(message)
    assert "/market/inquiries" in html and "Beans" in html
    # Template-escaped: user-controlled titles cannot inject markup.
    notify(user, "New reply", "About “<b>x</b>”.")
    assert "<b>x</b>" not in html_of(mail.outbox[1])


# --- Token expiry -----------------------------------------------------------------------------
@pytest.mark.django_db
def test_expired_verification_token_is_rejected(make_user) -> None:
    user = make_user(verified=False)
    issued = timezone.now().timestamp() - EMAIL_VERIFICATION_MAX_AGE - 60
    with mock.patch("django.core.signing.time.time", return_value=issued):
        token = make_email_verification_token(user)

    response = APIClient().post(reverse(VERIFY), {"token": token})
    assert response.status_code == 400
    user.refresh_from_db()
    assert user.email_verified_at is None


@pytest.mark.django_db
def test_expired_reset_token_is_rejected(api, make_user) -> None:
    make_user(email="jean@example.com")
    api.post(reverse(RESET), {"email": "jean@example.com"})
    params = link_in(mail.outbox[0].body, "/reset-password")

    # The generator compares naive local times (datetime.now()), so build "later" the same way.
    later = datetime.now() + timedelta(seconds=settings.PASSWORD_RESET_TIMEOUT + 60)
    with mock.patch.object(PasswordResetTokenGenerator, "_now", return_value=later):
        response = api.post(reverse(RESET_CONFIRM), {**params, "new_password": "Brand-New-77!"})
    assert response.status_code == 400


# --- Abuse limits -----------------------------------------------------------------------------
@pytest.mark.django_db
def test_password_reset_emails_are_limited_per_account_silently(make_user) -> None:
    make_user(email="jean@example.com")
    responses = [
        APIClient(REMOTE_ADDR=f"197.243.0.{i}").post(reverse(RESET), {"email": "jean@example.com"})
        for i in range(3)
    ]
    # Different IPs bypass the per-IP throttle, but the inbox still gets one email.
    assert {r.status_code for r in responses} == {200}
    assert len({r.json()["detail"] for r in responses}) == 1
    assert len(mail.outbox) == 1


@pytest.mark.django_db
def test_resend_verification_cooldown_and_hourly_cap(make_user, client_for, settings) -> None:
    client = client_for(make_user(verified=False))
    url = reverse(RESEND)

    assert client.post(url).status_code == 200
    assert client.post(url).status_code == 429
    assert len(mail.outbox) == 1

    settings.EMAIL_RECIPIENT_COOLDOWN_SECONDS = 0
    statuses = [client.post(url).status_code for _ in range(6)]
    assert statuses.count(200) == settings.EMAIL_RECIPIENT_HOURLY_LIMIT - 1
    assert statuses[-1] == 429
    assert len(mail.outbox) == settings.EMAIL_RECIPIENT_HOURLY_LIMIT


# --- Delivery failures ------------------------------------------------------------------------
@pytest.mark.django_db
def test_delivery_failures_are_generic_and_logged_without_secrets(
    api, make_user, client_for, caplog, settings
) -> None:
    settings.EMAIL_HOST_PASSWORD = FAKE_SECRET
    make_user(email="jean@example.com")
    failure = smtplib.SMTPAuthenticationError(535, b"5.7.8 Username and Password not accepted")
    caplog.set_level(logging.INFO)

    with mock.patch.object(EmailMultiAlternatives, "send", side_effect=failure):
        known = api.post(reverse(RESET), {"email": "jean@example.com"})
        unknown = api.post(reverse(RESET), {"email": "nobody@example.com"})
        resend = client_for(make_user(email="new@example.com", verified=False)).post(
            reverse(RESEND)
        )
        registered = APIClient().post(
            reverse("v1:auth-register"),
            {"email": "late@example.com", "password": "Kigali-Harvest-2026!", "first_name": "Ana"},
            format="json",
        )

    assert known.status_code == unknown.status_code == 200
    assert known.json() == unknown.json()
    assert resend.status_code == 503 and "535" not in resend.json()["detail"]
    assert registered.status_code == 201  # the account exists; the banner offers a resend
    assert "SMTP authentication failed (code 535)" in caplog.text
    for secret in (FAKE_SECRET, "jean@example.com", "new@example.com"):
        assert secret not in caplog.text


# --- HTTPS backend (Resend) -------------------------------------------------------------------
class FakeResponse(io.BytesIO):
    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False


def _message() -> EmailMultiAlternatives:
    message = EmailMultiAlternatives(
        "Subject", "Plain body", "AgriLink Rwanda <no-reply@agrilinkrw.teclk.com>", ["a@b.rw"]
    )
    message.attach_alternative("<p>HTML body</p>", "text/html")
    return message


def test_resend_backend_posts_text_and_html_over_https() -> None:
    backend = ResendEmailBackend(api_key=FAKE_SECRET)
    message = _message()
    with mock.patch(
        "urllib.request.urlopen", return_value=FakeResponse(b'{"id": "re_123"}')
    ) as urlopen:
        assert backend.send_messages([message]) == 1

    request = urlopen.call_args.args[0]
    assert request.full_url == "https://api.resend.com/emails"
    assert request.get_header("Authorization") == f"Bearer {FAKE_SECRET}"
    body = json.loads(request.data)
    assert body == {
        "from": "AgriLink Rwanda <no-reply@agrilinkrw.teclk.com>",
        "to": ["a@b.rw"],
        "subject": "Subject",
        "text": "Plain body",
        "html": "<p>HTML body</p>",
    }
    assert message.provider_message_id == "re_123"


def test_resend_backend_errors_never_include_the_api_key() -> None:
    error = urllib.error.HTTPError(
        "https://api.resend.com/emails",
        403,
        "Forbidden",
        {},
        io.BytesIO(b'{"name": "validation_error", "message": "The domain is not verified."}'),
    )
    with (
        mock.patch("urllib.request.urlopen", side_effect=error),
        pytest.raises(EmailDeliveryError) as raised,
    ):
        ResendEmailBackend(api_key=FAKE_SECRET).send_messages([_message()])
    assert str(raised.value) == "Resend API returned HTTP 403: The domain is not verified."
    assert FAKE_SECRET not in str(raised.value)

    with mock.patch("urllib.request.urlopen", side_effect=error):
        assert ResendEmailBackend(api_key="x", fail_silently=True).send_messages([_message()]) == 0


def test_resend_backend_requires_an_api_key() -> None:
    with pytest.raises(ImproperlyConfigured):
        ResendEmailBackend(api_key="").send_messages([_message()])


# --- send_test_email command ------------------------------------------------------------------
class FakeSMTP:
    reject_login = False

    def __init__(self, host, port, **kwargs) -> None:
        self.host, self.port = host, port

    def starttls(self, **kwargs) -> None:
        pass

    def login(self, user, password) -> None:
        if self.reject_login:
            raise smtplib.SMTPAuthenticationError(535, b"5.7.8 Username and Password not accepted")

    def sendmail(self, from_addr, to_addrs, msg) -> dict:
        self.data(msg)
        return {}

    def data(self, msg):
        return 250, b"2.0.0 OK 1732400000 test - gsmtp"

    def quit(self) -> None:
        pass

    def close(self) -> None:
        pass


@pytest.fixture
def gmail_settings(settings):
    settings.EMAIL_BACKEND = "django.core.mail.backends.smtp.EmailBackend"
    settings.EMAIL_HOST = "smtp.gmail.com"
    settings.EMAIL_PORT = 587
    settings.EMAIL_USE_TLS = True
    settings.EMAIL_HOST_USER = "operator@gmail.com"
    settings.EMAIL_HOST_PASSWORD = FAKE_SECRET
    settings.DEFAULT_FROM_EMAIL = "AgriLink Rwanda <operator@gmail.com>"
    return settings


def test_send_test_email_reports_the_smtp_reply_without_secrets(gmail_settings) -> None:
    out = io.StringIO()
    with mock.patch("django.core.mail.backends.smtp.smtplib.SMTP", FakeSMTP):
        call_command("send_test_email", "--to", "operator@gmail.com", stdout=out)

    output = out.getvalue()
    assert "smtp.gmail.com:587 (STARTTLS)" in output
    assert "SMTP server accepted the message: 250 2.0.0 OK" in output
    assert "not inbox delivery" in output
    assert "Password: set" in output
    assert FAKE_SECRET not in output and "operator@gmail.com" in output  # recipient is shown


def test_send_test_email_auth_failure_is_explained_without_secrets(gmail_settings) -> None:
    with (
        mock.patch("django.core.mail.backends.smtp.smtplib.SMTP", FakeSMTP),
        mock.patch.object(FakeSMTP, "reject_login", True),
        pytest.raises(CommandError) as raised,
    ):
        call_command("send_test_email", "--to", "operator@gmail.com", stdout=io.StringIO())
    assert "SMTP authentication failed (code 535)" in str(raised.value)
    assert "App Password" in str(raised.value)
    assert FAKE_SECRET not in str(raised.value)


def test_send_test_email_sends_exactly_one_message_to_one_address() -> None:
    call_command("send_test_email", "--to", "operator@example.com", stdout=io.StringIO())
    [message] = mail.outbox
    assert message.to == ["operator@example.com"]
    assert message.subject.startswith("AgriLink Rwanda email delivery test (")
    assert html_of(message)

    for bad in ("a@example.com,b@example.com", "not-an-address"):
        with pytest.raises(CommandError):
            call_command("send_test_email", "--to", bad, stdout=io.StringIO())
    assert len(mail.outbox) == 1


def test_send_test_email_provider_option_overrides_only_this_message(gmail_settings) -> None:
    gmail_settings.EMAIL_BACKEND = "django.core.mail.backends.console.EmailBackend"
    out = io.StringIO()
    with mock.patch("django.core.mail.backends.smtp.smtplib.SMTP", FakeSMTP):
        call_command(
            "send_test_email", "--to", "operator@gmail.com", "--provider", "smtp", stdout=out
        )
    assert "SMTP server accepted the message" in out.getvalue()
    assert settings.EMAIL_BACKEND.endswith("console.EmailBackend")


def test_send_test_email_refuses_smtp_without_a_password(gmail_settings) -> None:
    gmail_settings.EMAIL_HOST_PASSWORD = ""
    with pytest.raises(CommandError, match="DJANGO_EMAIL_HOST_PASSWORD is empty"):
        call_command("send_test_email", "--to", "operator@gmail.com", stdout=io.StringIO())

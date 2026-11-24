"""Phase 7: production-only behaviour (proxy-aware throttling, JSON 500s, deploy checks)."""

import pytest
from django.core.checks import run_checks
from django.test import RequestFactory, override_settings
from rest_framework.throttling import AnonRateThrottle

from apps.core.views import server_error


def _ident(num_proxies, forwarded, remote="10.0.0.2"):
    from rest_framework.settings import api_settings

    throttle = AnonRateThrottle.__new__(AnonRateThrottle)
    request = RequestFactory().get("/", HTTP_X_FORWARDED_FOR=forwarded, REMOTE_ADDR=remote)
    original = api_settings.NUM_PROXIES
    try:
        api_settings.NUM_PROXIES = num_proxies
        return throttle.get_ident(request)
    finally:
        api_settings.NUM_PROXIES = original


def test_throttle_identity_cannot_be_forged() -> None:
    # DRF's default (None) trusted the raw header: every forged value was a new identity.
    assert _ident(None, "6.6.6.6") == "6.6.6.6"
    # Direct connections (default 0): the connection address, header ignored.
    assert _ident(0, "6.6.6.6") == "10.0.0.2"
    # Behind one proxy: the address the proxy appended.
    assert _ident(1, "197.243.1.5") == "197.243.1.5"
    # A spoofed header can't pick another identity: the proxy appends the real address last.
    assert _ident(1, "1.2.3.4, 197.243.1.5") == "197.243.1.5"


def test_api_500_is_json_without_details() -> None:
    response = server_error(RequestFactory().get("/api/v1/farms/"))
    assert response.status_code == 500
    assert response["Content-Type"] == "application/json"
    assert b"Traceback" not in response.content


@pytest.mark.parametrize(
    ("overrides", "expected"),
    [
        (
            {
                "EMAIL_BACKEND": "django.core.mail.backends.console.EmailBackend",
                "DEFAULT_FROM_EMAIL": "AgriLink Rwanda <no-reply@localhost>",
            },
            {"agrilink.W001", "agrilink.W002", "agrilink.W003", "agrilink.W005", "agrilink.W008"},
        ),
        (
            {
                "EMAIL_BACKEND": "django.core.mail.backends.smtp.EmailBackend",
                "EMAIL_HOST": "smtp.example.org",
                "EMAIL_HOST_PASSWORD": "placeholder-not-a-secret",
                "DEFAULT_FROM_EMAIL": "AgriLink Rwanda <no-reply@agrilinkrw.teclk.com>",
                "CACHES": {
                    "default": {
                        "BACKEND": "django.core.cache.backends.db.DatabaseCache",
                        "LOCATION": "agrilink_cache",
                    }
                },
                "FRONTEND_URL": "https://agrilink.example",
            },
            {"agrilink.W003"},
        ),
        (
            {
                "EMAIL_BACKEND": "django.core.mail.backends.smtp.EmailBackend",
                "EMAIL_HOST": "localhost",
                "EMAIL_HOST_PASSWORD": "",
                "DEFAULT_FROM_EMAIL": "AgriLink Rwanda <no-reply@localhost>",
                "FRONTEND_URL": "http://localhost:5173",
            },
            {"agrilink.W002", "agrilink.W003", "agrilink.W005", "agrilink.W006", "agrilink.W008"},
        ),
        (
            {
                "EMAIL_BACKEND": "apps.core.email_backends.ResendEmailBackend",
                "RESEND_API_KEY": "",
                "DEFAULT_FROM_EMAIL": "AgriLink Rwanda <no-reply@agrilinkrw.teclk.com>",
                "FRONTEND_URL": "http://localhost:5173",
            },
            {"agrilink.W002", "agrilink.W003", "agrilink.W005", "agrilink.W007"},
        ),
    ],
)
def test_deploy_checks(overrides, expected) -> None:
    with override_settings(DEBUG=False, API_DOCS_PUBLIC=False, **overrides):
        ids = {
            m.id for m in run_checks(include_deployment_checks=True) if m.id.startswith("agrilink")
        }
    assert ids == expected


def test_settings_default_to_connection_address() -> None:
    from django.conf import settings

    assert settings.REST_FRAMEWORK["NUM_PROXIES"] == 0


@pytest.mark.django_db
def test_forged_forwarded_for_cannot_bypass_login_limit(api, make_user) -> None:
    """Regression test for the Phase 7 finding: 10 logins per minute per client address."""
    make_user(email="target@example.com")
    codes = [
        api.post(
            "/api/v1/auth/login/",
            {"email": "target@example.com", "password": f"guess-{i}"},
            format="json",
            HTTP_X_FORWARDED_FOR=f"203.0.113.{i}",
        ).status_code
        for i in range(12)
    ]
    assert all(c in (400, 401) for c in codes[:10])
    assert codes[10:] == [429, 429]

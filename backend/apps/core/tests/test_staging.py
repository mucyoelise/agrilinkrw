"""Staging on Netlify + Render + Neon (DEC-59): proxy identity, CSRF/session through the
Netlify proxy, restricted registration and photo storage settings."""

import base64
import hashlib
import hmac
import json
import os
import subprocess
import sys
import time
from pathlib import Path

import pytest
from django.core import mail
from django.core.checks import run_checks
from django.test import Client, RequestFactory, override_settings
from django.urls import reverse
from rest_framework.test import APIClient
from rest_framework.throttling import AnonRateThrottle

from apps.accounts.models import User
from apps.core.proxy import SignedProxyClientIPMiddleware, verify_netlify_signature
from conftest import PASSWORD

SECRET = "test-only-proxy-secret"  # noqa: S105 - not a real credential
FRONTEND = "https://agrilinkrw.teclk.com"
API_HOST = "api.agrilinkrw.teclk.com"
BACKEND_DIR = Path(__file__).resolve().parents[3]


def _b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def sign(secret: str = SECRET, alg: str = "HS256", **claims) -> str:
    payload = {"iss": "netlify", "exp": int(time.time()) + 60, "deploy_context": "production"}
    payload.update(claims)
    head = _b64(json.dumps({"alg": alg, "typ": "JWT"}).encode())
    body = _b64(json.dumps(payload).encode())
    mac = hmac.new(secret.encode(), f"{head}.{body}".encode(), hashlib.sha256).digest()
    return f"{head}.{body}.{_b64(mac)}"


# --- Netlify signed proxy ---------------------------------------------------------------------
def test_signature_verification() -> None:
    assert verify_netlify_signature(sign(), SECRET)
    assert not verify_netlify_signature(sign(secret="other"), SECRET)
    assert not verify_netlify_signature(sign(exp=int(time.time()) - 1), SECRET)
    assert not verify_netlify_signature(sign(iss="someone-else"), SECRET)
    assert not verify_netlify_signature(sign(alg="none"), SECRET)
    assert not verify_netlify_signature(sign(exp="never"), SECRET)
    for garbage in ("", "a.b", "a.b.c", "!!.??.**", sign() + "x"):
        assert not verify_netlify_signature(garbage, SECRET)


def _identity(**meta) -> str:
    request = RequestFactory().get("/", REMOTE_ADDR="10.0.0.2", **meta)
    SignedProxyClientIPMiddleware(lambda r: None)(request)
    with override_settings(REST_FRAMEWORK={"NUM_PROXIES": 1}):
        from rest_framework.settings import api_settings

        original = api_settings.NUM_PROXIES
        api_settings.NUM_PROXIES = 1
        try:
            return AnonRateThrottle().get_ident(request)
        finally:
            api_settings.NUM_PROXIES = original


@override_settings(NETLIFY_PROXY_SECRET=SECRET)
def test_signed_proxy_requests_use_the_visitor_address() -> None:
    via_netlify = {
        "HTTP_X_NF_SIGN": sign(),
        "HTTP_X_NF_CLIENT_CONNECTION_IP": "197.243.1.5",
        "HTTP_X_FORWARDED_FOR": "6.6.6.6, 197.243.1.5, 3.3.3.3",
    }
    assert _identity(**via_netlify) == "197.243.1.5"


@override_settings(NETLIFY_PROXY_SECRET=SECRET)
@pytest.mark.parametrize(
    "meta",
    [
        # Straight to Render with a forged Netlify header and no signature.
        {"HTTP_X_NF_CLIENT_CONNECTION_IP": "6.6.6.6", "HTTP_X_FORWARDED_FOR": "197.243.1.5"},
        # A forged/expired signature.
        {
            "HTTP_X_NF_SIGN": sign(secret="guess"),
            "HTTP_X_NF_CLIENT_CONNECTION_IP": "6.6.6.6",
            "HTTP_X_FORWARDED_FOR": "197.243.1.5",
        },
        # Signed, but the reported address isn't an IP: fall back to the normal header.
        {
            "HTTP_X_NF_SIGN": sign(),
            "HTTP_X_NF_CLIENT_CONNECTION_IP": "not-an-ip",
            "HTTP_X_FORWARDED_FOR": "197.243.1.5",
        },
    ],
)
def test_unsigned_or_invalid_proxy_headers_are_ignored(meta) -> None:
    assert _identity(**meta) == "197.243.1.5"


@override_settings(NETLIFY_PROXY_SECRET="")
def test_proxy_headers_are_ignored_without_a_configured_secret() -> None:
    meta = {
        "HTTP_X_NF_SIGN": sign(),
        "HTTP_X_NF_CLIENT_CONNECTION_IP": "6.6.6.6",
        "HTTP_X_FORWARDED_FOR": "197.243.1.5",
    }
    assert _identity(**meta) == "197.243.1.5"


@pytest.mark.django_db
def test_client_address_endpoint_is_staff_only(make_user, client_for) -> None:
    url = reverse("v1:health-client")
    assert APIClient().get(url).status_code == 403
    assert client_for(make_user()).get(url).status_code == 403

    response = client_for(make_user(is_staff=True)).get(url, HTTP_X_FORWARDED_FOR="197.243.1.5")
    assert response.status_code == 200
    assert set(response.json()) == {
        "remote_addr",
        "x_forwarded_for",
        "x_nf_client_connection_ip",
        "signed_proxy",
        "throttle_identity",
    }
    assert response.json()["x_forwarded_for"] == "197.243.1.5"
    assert response.json()["signed_proxy"] is False


# --- Session + CSRF through the Netlify proxy -------------------------------------------------
PROXIED = {"HTTP_HOST": API_HOST, "HTTP_X_FORWARDED_PROTO": "https"}


@pytest.mark.django_db
@override_settings(
    ALLOWED_HOSTS=[API_HOST],
    CSRF_TRUSTED_ORIGINS=[FRONTEND, f"https://{API_HOST}"],
    SECURE_PROXY_SSL_HEADER=("HTTP_X_FORWARDED_PROTO", "https"),
    SESSION_COOKIE_SECURE=True,
    CSRF_COOKIE_SECURE=True,
)
def test_sign_in_through_the_frontend_proxy_with_csrf(make_user) -> None:
    make_user(email="tester@example.com")
    browser = Client(enforce_csrf_checks=True)

    browser.get(reverse("v1:auth-csrf"), **PROXIED)
    csrf_cookie = browser.cookies["csrftoken"]
    assert csrf_cookie["secure"] and csrf_cookie["samesite"] == "Lax"
    assert not csrf_cookie["domain"]  # host-only: stays on the frontend's own domain

    login = {"email": "tester@example.com", "password": PASSWORD}
    url = reverse("v1:auth-login")
    no_token = browser.post(url, login, content_type="application/json", **PROXIED)
    assert no_token.status_code == 403

    ok = browser.post(
        url,
        login,
        content_type="application/json",
        HTTP_ORIGIN=FRONTEND,
        HTTP_X_CSRFTOKEN=csrf_cookie.value,
        **PROXIED,
    )
    assert ok.status_code == 200
    session = browser.cookies["sessionid"]
    assert session["secure"] and session["httponly"] and session["samesite"] == "Lax"
    assert browser.get(reverse("v1:auth-me"), **PROXIED).status_code == 200

    token = browser.cookies["csrftoken"].value  # rotated on login
    evil = browser.post(
        reverse("v1:auth-logout"),
        HTTP_ORIGIN="https://evil.example",
        HTTP_X_CSRFTOKEN=token,
        **PROXIED,
    )
    assert evil.status_code == 403
    good = browser.post(
        reverse("v1:auth-logout"), HTTP_ORIGIN=FRONTEND, HTTP_X_CSRFTOKEN=token, **PROXIED
    )
    assert good.status_code == 204


@pytest.mark.django_db
@override_settings(ALLOWED_HOSTS=[API_HOST], SECURE_SSL_REDIRECT=True, SECURE_PROXY_SSL_HEADER=None)
def test_health_check_answers_plain_http_but_other_paths_redirect() -> None:
    client = Client()
    assert client.get(reverse("v1:health"), HTTP_HOST=API_HOST).status_code == 200
    assert client.get(reverse("v1:auth-csrf"), HTTP_HOST=API_HOST).status_code == 301


# --- Restricted registration ------------------------------------------------------------------
def _register(email: str):
    return APIClient().post(
        reverse("v1:auth-register"),
        {"email": email, "password": PASSWORD, "first_name": "Tester"},
        format="json",
    )


@pytest.mark.django_db
def test_registration_is_open_without_an_allowlist(settings) -> None:
    settings.REGISTRATION_RESTRICTED = False
    settings.REGISTRATION_ALLOWLIST = set()
    assert _register("anyone@example.com").status_code == 201


@pytest.mark.django_db
def test_restricted_registration_with_an_empty_allowlist_is_closed(settings) -> None:
    settings.REGISTRATION_RESTRICTED = True
    settings.REGISTRATION_ALLOWLIST = set()
    assert _register("anyone@example.com").status_code == 403
    assert not User.objects.filter(email="anyone@example.com").exists()
    with override_settings(DEBUG=False):
        ids = {m.id for m in run_checks(include_deployment_checks=True)}
    assert "agrilink.W011" in ids


@pytest.mark.django_db
def test_registration_allowlist(settings) -> None:
    settings.REGISTRATION_RESTRICTED = True
    settings.REGISTRATION_ALLOWLIST = {"invited@gmail.com", "@ur.ac.rw"}

    assert _register("Invited@Gmail.com").status_code == 201
    assert _register("student@ur.ac.rw").status_code == 201
    blocked = _register("stranger@example.com")
    assert blocked.status_code == 403
    assert "invited testers" in blocked.json()["detail"]
    assert not User.objects.filter(email="stranger@example.com").exists()
    assert [m.to for m in mail.outbox] == [["invited@gmail.com"], ["student@ur.ac.rw"]]


# --- Photo storage settings -------------------------------------------------------------------
def _settings_in_subprocess(extra_env: dict, code: str) -> subprocess.CompletedProcess:
    env = {**os.environ, "DJANGO_SETTINGS_MODULE": "config.settings", **extra_env}
    return subprocess.run(  # noqa: S603 - fixed interpreter and code
        [
            sys.executable,
            "-c",
            f"import django; django.setup(); from django.conf import settings; {code}",
        ],
        cwd=BACKEND_DIR,
        env=env,
        capture_output=True,
        text=True,
        timeout=60,
    )


def test_s3_media_storage_settings() -> None:
    result = _settings_in_subprocess(
        {
            "DJANGO_MEDIA_STORAGE": "s3",
            "MEDIA_S3_BUCKET": "agrilink-photos",
            "MEDIA_S3_ENDPOINT_URL": "https://example.r2.cloudflarestorage.com",
            "MEDIA_S3_ACCESS_KEY_ID": "test-id",
            "MEDIA_S3_SECRET_ACCESS_KEY": "test-secret",
        },
        "import json; print(json.dumps(settings.STORAGES))",
    )
    assert result.returncode == 0, result.stderr
    storages = json.loads(result.stdout)
    default = storages["default"]
    assert default["BACKEND"] == "storages.backends.s3.S3Storage"
    assert default["OPTIONS"]["bucket_name"] == "agrilink-photos"
    assert default["OPTIONS"]["querystring_auth"] is True  # private bucket, signed links
    assert default["OPTIONS"]["default_acl"] is None
    assert storages["staticfiles"]["BACKEND"].endswith("StaticFilesStorage")


def test_unknown_media_storage_fails_fast() -> None:
    result = _settings_in_subprocess({"DJANGO_MEDIA_STORAGE": "ftp"}, "pass")
    assert result.returncode != 0
    assert "DJANGO_MEDIA_STORAGE must be local or s3" in result.stderr


def test_photo_storage_deploy_checks(monkeypatch) -> None:
    def ids(**overrides):
        with override_settings(DEBUG=False, **overrides):
            return {m.id for m in run_checks(include_deployment_checks=True)}

    monkeypatch.setenv("RENDER_EXTERNAL_HOSTNAME", "agrilinkrw-api.onrender.com")
    assert "agrilink.W009" in ids(MEDIA_STORAGE="local")
    s3 = {
        "BACKEND": "storages.backends.s3.S3Storage",
        "OPTIONS": {"bucket_name": "", "access_key": "", "secret_key": ""},
    }
    found = ids(MEDIA_STORAGE="s3", STORAGES={"default": s3, "staticfiles": {}})
    assert "agrilink.W010" in found and "agrilink.W009" not in found
    monkeypatch.delenv("RENDER_EXTERNAL_HOSTNAME")
    assert "agrilink.W009" not in ids(MEDIA_STORAGE="local")

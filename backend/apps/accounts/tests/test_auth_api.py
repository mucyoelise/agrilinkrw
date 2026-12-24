import re
from urllib.parse import parse_qs, urlparse

import pytest
from django.core import mail
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import User
from conftest import PASSWORD

REGISTER = reverse("v1:auth-register")
LOGIN = reverse("v1:auth-login")
LOGOUT = reverse("v1:auth-logout")
ME = reverse("v1:auth-me")


def link_params(message) -> dict[str, str]:
    url = re.search(r"https?://\S+", message.body).group(0)
    return {k: v[0] for k, v in parse_qs(urlparse(url).query).items()}


def register(api: APIClient, **overrides):
    payload = {
        "email": "Farmer@Example.com",
        "password": PASSWORD,
        "first_name": "Aline",
        "last_name": "Uwase",
        "roles": ["farmer", "buyer"],
    }
    payload.update(overrides)
    return api.post(REGISTER, payload, format="json")


# --- Registration -----------------------------------------------------------------------------
@pytest.mark.django_db
def test_register_creates_pending_account_and_sends_verification(api: APIClient) -> None:
    response = register(api, phone_number="0788 123 456")

    assert response.status_code == 201
    assert set(response.json()) == {"detail"}
    user = User.objects.get(email="farmer@example.com")
    assert user.approval_status == "pending" and user.is_active is False
    assert user.email_verified_at is None
    assert user.phone_number == "+250788123456"
    assert sorted(user.platform_roles.values_list("role", flat=True)) == ["buyer", "farmer"]
    # No session until an administrator approves
    assert api.get(ME).status_code == 403
    # Verification email with a frontend link
    assert len(mail.outbox) == 1
    assert "/verify-email?token=" in mail.outbox[0].body


@pytest.mark.django_db
def test_register_rejects_duplicate_email_case_insensitively(api, make_user) -> None:
    make_user(email="farmer@example.com")
    response = register(api)
    assert response.status_code == 400
    assert "email" in response.json()


@pytest.mark.django_db
@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("password", "password"),
        ("password", "short"),
        ("email", "not-an-email"),
        ("first_name", "   "),
        ("phone_number", "12345"),
        ("roles", ["admin"]),
        ("preferred_language", "fr"),
    ],
)
def test_register_validates_input(api, field, value) -> None:
    response = register(api, **{field: value})
    assert response.status_code == 400
    assert field in response.json()
    assert not User.objects.exists()


@pytest.mark.django_db
def test_register_password_must_not_resemble_email(api) -> None:
    response = register(api, email="kamanzi.jean@example.com", password="kamanzi.jean")
    assert response.status_code == 400
    assert "password" in response.json()


@pytest.mark.django_db
def test_registration_cannot_approve_itself(api) -> None:
    register(api, approval_status="approved", is_active=True, is_superuser=True)
    user = User.objects.get()
    assert (user.approval_status, user.is_active, user.is_superuser) == ("pending", False, False)


@pytest.mark.django_db
def test_pending_login_is_explained_only_with_the_right_password(api) -> None:
    register(api)
    creds = {"email": "farmer@example.com", "password": PASSWORD}

    waiting = api.post(LOGIN, creds, format="json")
    assert waiting.status_code == 403 and "waiting for approval" in waiting.json()["detail"]
    wrong = api.post(LOGIN, {**creds, "password": "wrong-password"}, format="json")
    assert wrong.status_code == 400
    assert wrong.json() == {"detail": "Invalid email or password."}
    assert api.get(ME).status_code == 403


# --- Login / logout ---------------------------------------------------------------------------
@pytest.mark.django_db
def test_login_is_case_insensitive_and_returns_profile(api, make_user) -> None:
    make_user(email="jean@example.com")
    response = api.post(LOGIN, {"email": "JEAN@example.com", "password": PASSWORD}, format="json")

    assert response.status_code == 200
    assert response.json()["email"] == "jean@example.com"
    assert api.get(ME).status_code == 200


@pytest.mark.django_db
@pytest.mark.parametrize("email", ["jean@example.com", "nobody@example.com"])
def test_login_failure_is_generic(api, make_user, email) -> None:
    make_user(email="jean@example.com")
    response = api.post(LOGIN, {"email": email, "password": "wrong-password"}, format="json")

    assert response.status_code == 400
    assert response.json() == {"detail": "Invalid email or password."}


@pytest.mark.django_db
def test_inactive_user_cannot_login(api, make_user) -> None:
    make_user(email="gone@example.com", is_active=False)
    response = api.post(LOGIN, {"email": "gone@example.com", "password": PASSWORD}, format="json")
    assert response.status_code == 400


@pytest.mark.django_db
def test_logout_ends_session(api, make_user) -> None:
    make_user(email="jean@example.com")
    api.post(LOGIN, {"email": "jean@example.com", "password": PASSWORD}, format="json")

    assert api.post(LOGOUT).status_code == 204
    assert api.get(ME).status_code == 403


@pytest.mark.django_db
def test_login_is_rate_limited(api, make_user) -> None:
    make_user(email="jean@example.com")
    codes = [
        api.post(LOGIN, {"email": "jean@example.com", "password": "bad"}, format="json").status_code
        for _ in range(11)
    ]
    assert codes[:10] == [400] * 10
    assert codes[10] == 429


# --- CSRF -------------------------------------------------------------------------------------
@pytest.mark.django_db
def test_login_requires_csrf_token(make_user) -> None:
    make_user(email="jean@example.com")
    client = APIClient(enforce_csrf_checks=True)
    creds = {"email": "jean@example.com", "password": PASSWORD}

    assert client.post(LOGIN, creds, format="json").status_code == 403

    client.get(reverse("v1:auth-csrf"))
    token = client.cookies["csrftoken"].value
    assert client.post(LOGIN, creds, format="json", HTTP_X_CSRFTOKEN=token).status_code == 200


@pytest.mark.django_db
def test_authenticated_writes_require_csrf_token(make_user) -> None:
    make_user(email="jean@example.com")
    client = APIClient(enforce_csrf_checks=True)
    client.get(reverse("v1:auth-csrf"))
    token = client.cookies["csrftoken"].value
    client.post(
        LOGIN,
        {"email": "jean@example.com", "password": PASSWORD},
        format="json",
        HTTP_X_CSRFTOKEN=token,
    )

    assert client.patch(ME, {"first_name": "X"}, format="json").status_code == 403
    rotated = client.cookies["csrftoken"].value  # Django rotates the token on login
    response = client.patch(ME, {"first_name": "X"}, format="json", HTTP_X_CSRFTOKEN=rotated)
    assert response.status_code == 200


# --- Profile ----------------------------------------------------------------------------------
@pytest.mark.django_db
def test_me_requires_authentication(api) -> None:
    assert api.get(ME).status_code == 403


@pytest.mark.django_db
def test_profile_update(make_user, client_for) -> None:
    user = make_user(email="jean@example.com", phone_number="+250788000000")
    user.phone_verified_at = timezone.now()
    user.save()
    client = client_for(user)

    response = client.patch(
        ME,
        {
            "first_name": " Jean ",
            "phone_number": "0722 111 222",
            "preferred_language": "rw",
            "roles": ["transporter", "transporter"],
            "email": "attacker@example.com",  # read-only, ignored
        },
        format="json",
    )

    assert response.status_code == 200
    body = response.json()
    assert body["first_name"] == "Jean"
    assert body["phone_number"] == "+250722111222"
    assert body["phone_verified"] is False  # changed number must be re-verified
    assert body["preferred_language"] == "rw"
    assert body["roles"] == ["transporter"]
    assert body["email"] == "jean@example.com"


@pytest.mark.django_db
def test_profile_phone_can_be_cleared_and_is_validated(make_user, client_for) -> None:
    client = client_for(make_user(phone_number="+250788000000"))

    assert client.patch(ME, {"phone_number": "abc"}, format="json").status_code == 400
    response = client.patch(ME, {"phone_number": ""}, format="json")
    assert response.status_code == 200
    assert response.json()["phone_number"] == ""


@pytest.mark.django_db
def test_roles_can_be_removed(make_user, client_for) -> None:
    client = client_for(make_user())
    client.patch(ME, {"roles": ["farmer", "buyer"]}, format="json")
    response = client.patch(ME, {"roles": []}, format="json")
    assert response.json()["roles"] == []


# --- Password change --------------------------------------------------------------------------
@pytest.mark.django_db
def test_password_change(api, make_user) -> None:
    make_user(email="jean@example.com")
    api.post(LOGIN, {"email": "jean@example.com", "password": PASSWORD}, format="json")
    url = reverse("v1:auth-password-change")

    bad = api.post(url, {"current_password": "nope", "new_password": "N3w-Pass!word"})
    assert bad.status_code == 400 and "current_password" in bad.json()
    weak = api.post(url, {"current_password": PASSWORD, "new_password": "123"})
    assert weak.status_code == 400 and "new_password" in weak.json()

    ok = api.post(url, {"current_password": PASSWORD, "new_password": "N3w-Pass!word"})
    assert ok.status_code == 200
    assert api.get(ME).status_code == 200  # current session kept
    fresh = APIClient()
    old = fresh.post(LOGIN, {"email": "jean@example.com", "password": PASSWORD}, format="json")
    assert old.status_code == 400


# --- Email verification -----------------------------------------------------------------------
@pytest.mark.django_db
def test_email_verification_flow(api) -> None:
    register(api)
    token = link_params(mail.outbox[0])["token"]
    url = reverse("v1:auth-email-verify")

    assert APIClient().post(url, {"token": token}).status_code == 200
    assert User.objects.get().is_email_verified is True
    assert User.objects.get().is_active is False  # still waiting for approval
    # Idempotent
    assert APIClient().post(url, {"token": token}).status_code == 200


@pytest.mark.django_db
def test_email_verification_rejects_tampered_and_stale_tokens(api) -> None:
    register(api)
    token = link_params(mail.outbox[0])["token"]
    url = reverse("v1:auth-email-verify")

    assert APIClient().post(url, {"token": token + "x"}).status_code == 400
    # Token is bound to the address it was sent to.
    User.objects.filter(email="farmer@example.com").update(email="changed@example.com")
    assert APIClient().post(url, {"token": token}).status_code == 400
    assert User.objects.get(email="changed@example.com").email_verified_at is None


@pytest.mark.django_db
def test_resend_verification(make_user, client_for) -> None:
    url = reverse("v1:auth-email-verify-resend")
    assert APIClient().post(url).status_code == 403

    unverified = client_for(make_user(verified=False))
    assert unverified.post(url).status_code == 200
    assert len(mail.outbox) == 1

    verified = client_for(make_user(verified=True))
    assert verified.post(url).json()["detail"].startswith("Your email address is already")
    assert len(mail.outbox) == 1


# --- Password reset ---------------------------------------------------------------------------
@pytest.mark.django_db
def test_password_reset_does_not_reveal_accounts(api, make_user) -> None:
    make_user(email="jean@example.com")
    url = reverse("v1:auth-password-reset")

    known = api.post(url, {"email": "jean@example.com"})
    unknown = api.post(url, {"email": "nobody@example.com"})

    assert known.status_code == unknown.status_code == 200
    assert known.json() == unknown.json()
    assert len(mail.outbox) == 1
    assert mail.outbox[0].to == ["jean@example.com"]


@pytest.mark.django_db
def test_password_reset_confirm_flow(api, make_user) -> None:
    user = make_user(email="jean@example.com", verified=False)
    api.post(reverse("v1:auth-password-reset"), {"email": "jean@example.com"})
    params = link_params(mail.outbox[0])
    url = reverse("v1:auth-password-reset-confirm")

    weak = api.post(url, {**params, "new_password": "1234"})
    assert weak.status_code == 400 and "new_password" in weak.json()

    ok = api.post(url, {**params, "new_password": "Brand-New-Pass-77"})
    assert ok.status_code == 200
    user.refresh_from_db()
    assert user.check_password("Brand-New-Pass-77")
    assert user.email_verified_at is not None

    # Single use: the password hash changed, so the token no longer validates.
    again = api.post(url, {**params, "new_password": "Another-Pass-88"})
    assert again.status_code == 400


@pytest.mark.django_db
@pytest.mark.parametrize(
    "params",
    [{"uid": "bad", "token": "bad"}, {"uid": "MQ", "token": "abc-123"}, {"uid": "", "token": ""}],
)
def test_password_reset_confirm_rejects_invalid_links(api, make_user, params) -> None:
    make_user()
    response = api.post(
        reverse("v1:auth-password-reset-confirm"), {**params, "new_password": "Brand-New-Pass-77"}
    )
    assert response.status_code == 400

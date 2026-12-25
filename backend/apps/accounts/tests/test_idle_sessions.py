"""Automatic sign-out after inactivity (DEC-69)."""

import time
from unittest import mock

import pytest
from django.contrib.sessions.models import Session
from django.urls import reverse

from conftest import PASSWORD

LOGIN = reverse("v1:auth-login")
ME = reverse("v1:auth-me")
MINUTE = 60


@pytest.fixture(autouse=True)
def _limit(settings):
    settings.SESSION_IDLE_TIMEOUT = 30 * MINUTE


@pytest.fixture
def clock():
    """Moves the time seen by the idle check only."""
    start = time.time()
    with mock.patch("apps.accounts.sessions.time.time", return_value=start) as fake:
        yield lambda minutes: setattr(fake, "return_value", start + minutes * MINUTE)


@pytest.fixture
def signed_in(api, make_user, clock):
    make_user(email="jean@example.com")
    sign_in(api)
    return api


def sign_in(api):
    response = api.post(LOGIN, {"email": "jean@example.com", "password": PASSWORD}, format="json")
    assert response.status_code == 200
    return response


def test_inactive_user_is_signed_out_and_the_session_deleted(signed_in, clock) -> None:
    clock(29)
    assert signed_in.get(ME, headers={"X-Idle-Seconds": "1740"}).status_code == 200
    clock(30)
    assert signed_in.get(ME).status_code == 403
    assert not Session.objects.exists()


def test_returning_after_two_days_needs_a_new_sign_in(signed_in, clock) -> None:
    clock(2 * 24 * 60)
    # The page has just been opened, so the app reports activity: too late.
    assert signed_in.get(ME, headers={"X-Idle-Seconds": "0"}).status_code == 403
    sign_in(signed_in)
    assert signed_in.get(ME).status_code == 200


def test_activity_keeps_the_user_signed_in(signed_in, clock) -> None:
    for minutes in (20, 40, 60, 80):
        clock(minutes)
        assert signed_in.get(ME, headers={"X-Idle-Seconds": "5"}).status_code == 200


def test_background_requests_do_not_count_as_activity(signed_in, clock) -> None:
    for minutes in range(1, 30):
        clock(minutes)
        headers = {"X-Idle-Seconds": str(minutes * MINUTE)}
        assert signed_in.get(ME, headers=headers).status_code == 200
    clock(30)
    assert signed_in.get(ME, headers={"X-Idle-Seconds": "1800"}).status_code == 403


@pytest.mark.parametrize("value", ["-99999", "abc", "", "1e9", "²", "9" * 40])
def test_a_bad_header_never_extends_the_session(signed_in, clock, value) -> None:
    clock(20)
    assert signed_in.get(ME, headers={"X-Idle-Seconds": value}).status_code == 200
    clock(31)
    assert signed_in.get(ME).status_code == 403


def test_sessions_from_before_the_feature_end(signed_in) -> None:
    session = signed_in.session
    del session["last_active"]
    session.save()
    assert signed_in.get(ME).status_code == 403


def test_cookie_ends_with_the_browser(signed_in) -> None:
    cookie = signed_in.cookies["sessionid"]
    assert cookie["max-age"] == "" and cookie["expires"] == ""


def test_the_app_is_told_the_limit(signed_in) -> None:
    assert signed_in.get(ME).json()["idle_timeout_seconds"] == 1800

import pytest
from django.core.cache import cache
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.locations.models import AdministrativeArea

PASSWORD = "Kigali-Harvest-2026!"


@pytest.fixture(autouse=True)
def _fast_password_hashing(settings):
    # Test-only: production keeps Django's default PBKDF2 hasher.
    settings.PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]


@pytest.fixture(autouse=True)
def _clear_cache():
    # Throttle counters live in the cache; isolate tests from each other.
    cache.clear()
    yield
    cache.clear()


@pytest.fixture
def api() -> APIClient:
    return APIClient()


@pytest.fixture
def make_user(db):
    counter = {"n": 0}

    def _make(email: str | None = None, verified: bool = True, **extra) -> User:
        counter["n"] += 1
        email = email or f"user{counter['n']}@example.com"
        return User.objects.create_user(
            email=email,
            password=PASSWORD,
            first_name=extra.pop("first_name", f"User{counter['n']}"),
            email_verified_at=timezone.now() if verified else None,
            **extra,
        )

    return _make


@pytest.fixture
def client_for():
    def _client(user: User) -> APIClient:
        client = APIClient()
        client.force_authenticate(user)
        return client

    return _client


@pytest.fixture
def district(db) -> AdministrativeArea:
    return AdministrativeArea.objects.get(level="district", name="Musanze")


@pytest.fixture
def other_district(db) -> AdministrativeArea:
    return AdministrativeArea.objects.get(level="district", name="Huye")

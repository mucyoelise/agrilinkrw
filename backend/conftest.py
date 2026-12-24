import pytest
from django.core.cache import cache
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import User, UserRole
from apps.farms.models import Farm, FarmMembership, FarmRole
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

    def _make(email: str | None = None, verified: bool = True, roles=(), **extra) -> User:
        counter["n"] += 1
        email = email or f"user{counter['n']}@example.com"
        user = User.objects.create_user(
            email=email,
            password=PASSWORD,
            first_name=extra.pop("first_name", f"User{counter['n']}"),
            email_verified_at=timezone.now() if verified else None,
            **extra,
        )
        UserRole.objects.bulk_create(UserRole(user=user, role=role) for role in roles)
        return user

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


@pytest.fixture
def make_farm(district):
    def _make(owner, name="Ubumwe Farm", farm_type="mixed", **extra) -> Farm:
        farm = Farm.objects.create(
            name=name,
            farm_type=farm_type,
            district=extra.pop("district", district),
            created_by=owner,
            **extra,
        )
        FarmMembership.objects.create(farm=farm, user=owner, role=FarmRole.OWNER, added_by=owner)
        return farm

    return _make


@pytest.fixture
def add_member():
    def _add(farm, user, role) -> FarmMembership:
        return FarmMembership.objects.create(farm=farm, user=user, role=role)

    return _add

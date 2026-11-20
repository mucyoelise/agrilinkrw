import pytest
from django.contrib.auth import get_user_model
from django.db import IntegrityError, transaction
from django.utils import timezone

User = get_user_model()


@pytest.mark.django_db
def test_user_password_is_hashed() -> None:
    user = User.objects.create_user(email="tester@example.com", password="a-Strong-pass-123")

    assert user.password != "a-Strong-pass-123"
    assert user.check_password("a-Strong-pass-123")


@pytest.mark.django_db
def test_email_is_login_field_and_normalised_to_lowercase() -> None:
    user = User.objects.create_user(email="Mixed.Case@Example.COM", password="x-Strong-pass-1")

    assert User.USERNAME_FIELD == "email"
    assert user.email == "mixed.case@example.com"
    assert User.objects.get_by_natural_key("MIXED.case@example.com") == user


@pytest.mark.django_db
def test_email_is_unique_case_insensitively_at_database_level() -> None:
    User.objects.create_user(email="dup@example.com", password="x-Strong-pass-1")
    with pytest.raises(IntegrityError), transaction.atomic():
        # Bypass save() normalisation to prove the DB constraint itself holds.
        User.objects.bulk_create([User(email="DUP@example.com")])


@pytest.mark.django_db
def test_unverified_phone_numbers_may_repeat_but_verified_ones_are_unique() -> None:
    a = User.objects.create_user(email="a@example.com", phone_number="+250788123456")
    User.objects.create_user(email="b@example.com", phone_number="+250788123456")

    a.phone_verified_at = timezone.now()
    a.save()
    c = User.objects.create_user(email="c@example.com", phone_number="+250788123456")
    c.phone_verified_at = timezone.now()
    with pytest.raises(IntegrityError), transaction.atomic():
        c.save()


@pytest.mark.django_db
def test_superuser_creation_uses_email() -> None:
    admin = User.objects.create_superuser(email="admin@example.com", password="x-Strong-pass-1")
    assert admin.is_staff and admin.is_superuser

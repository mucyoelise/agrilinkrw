import pytest
from django.contrib.auth import get_user_model


@pytest.mark.django_db
def test_user_password_is_hashed() -> None:
    user = get_user_model().objects.create_user(username="tester", password="a-Strong-pass-123")

    assert user.password != "a-Strong-pass-123"
    assert user.check_password("a-Strong-pass-123")

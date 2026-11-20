from django.conf import settings
from rest_framework.permissions import IsAuthenticated
from rest_framework.settings import api_settings


def test_platform_locale_defaults() -> None:
    assert settings.TIME_ZONE == "Africa/Kigali"
    assert settings.USE_TZ is True
    assert settings.DEFAULT_CURRENCY == "RWF"
    assert {code for code, _ in settings.LANGUAGES} == {"en", "rw"}


def test_database_is_postgresql() -> None:
    assert settings.DATABASES["default"]["ENGINE"] == "django.db.backends.postgresql"


def test_api_is_authenticated_by_default() -> None:
    assert IsAuthenticated in api_settings.DEFAULT_PERMISSION_CLASSES


def test_custom_user_model_is_configured() -> None:
    assert settings.AUTH_USER_MODEL == "accounts.User"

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


def test_dev_server_does_not_keep_database_connections_open() -> None:
    """runserver opens a thread per request; persistent connections would exhaust PostgreSQL."""
    import importlib
    import os
    from unittest import mock

    import config.settings as module

    with mock.patch.dict(os.environ, {"DJANGO_DEBUG": "true"}):
        dev = importlib.reload(module)
        assert dev.DATABASES["default"]["CONN_MAX_AGE"] == 0
    with mock.patch.dict(
        os.environ, {"DJANGO_DEBUG": "false", "DJANGO_SECRET_KEY": "test-only-" + "x" * 50}
    ):
        prod = importlib.reload(module)
        assert prod.DATABASES["default"]["CONN_MAX_AGE"] == 60
    importlib.reload(module)

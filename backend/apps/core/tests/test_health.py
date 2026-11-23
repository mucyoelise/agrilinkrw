from unittest import mock

import pytest
from django.conf import settings
from django.db import DatabaseError
from django.urls import reverse
from rest_framework.test import APIClient


@pytest.fixture
def client() -> APIClient:
    return APIClient()


@pytest.mark.django_db
def test_health_reports_ok_with_database(client: APIClient) -> None:
    response = client.get(reverse("v1:health"))

    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["database"] == "ok"
    assert body["version"]
    # Displayed in Africa/Kigali (UTC+02:00).
    assert body["time"].endswith("+02:00")


@pytest.mark.django_db
def test_health_reports_degraded_when_database_fails(client: APIClient) -> None:
    with mock.patch("apps.core.views.connection.cursor", side_effect=DatabaseError("down")):
        response = client.get(reverse("v1:health"))

    assert response.status_code == 503
    body = response.json()
    assert body["status"] == "degraded"
    assert body["database"] == "unavailable"


@pytest.mark.django_db
def test_health_does_not_require_authentication_or_set_session(client: APIClient) -> None:
    response = client.get(reverse("v1:health"))

    assert response.status_code == 200
    assert "sessionid" not in response.cookies


@pytest.mark.django_db
def test_openapi_schema_only_when_docs_are_public(client: APIClient) -> None:
    """Served in development (or with DJANGO_API_DOCS_PUBLIC); 404 in production (S4)."""
    response = client.get("/api/v1/schema/", HTTP_ACCEPT="application/vnd.oai.openapi+json")
    if not settings.API_DOCS_PUBLIC:
        assert response.status_code == 404
        return

    assert response.status_code == 200
    schema = response.json()
    assert schema["info"]["title"] == "AgriLink Rwanda API"
    assert "/api/v1/health/" in schema["paths"]

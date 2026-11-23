"""Phase 7: authorization sweep over every API route.

Instead of trusting each phase's hand-written tests, this walks the URL configuration and calls
every route with every method it implements:

1. Anonymous visitors may only reach the routes in ``PUBLIC`` (anything else must answer 401 or
   403). A new endpoint that is accidentally public fails here.
2. A signed-in user who is not a member of a farm gets 404 on every farm-scoped route and
   method (no existence leak, DEC-15).
3. No route answers 500 to junk ids or empty bodies.
"""

import re

import pytest
from django.conf import settings
from django.urls import URLResolver, get_resolver
from rest_framework.test import APIClient
from rest_framework.throttling import SimpleRateThrottle

pytestmark = pytest.mark.django_db

METHODS = ["get", "post", "put", "patch", "delete"]
JUNK_ID = 999999

# Every (route, method) a visitor without an account may reach. Keep in sync with
# docs/permissions.md; adding a public endpoint means adding it here on purpose.
PUBLIC = {
    ("api/v1/health/", "get"),
    ("api/v1/locations/", "get"),
    # Accounts
    ("api/v1/auth/csrf/", "get"),
    ("api/v1/auth/register/", "post"),
    ("api/v1/auth/login/", "post"),
    ("api/v1/auth/logout/", "post"),
    ("api/v1/auth/password/reset/", "post"),
    ("api/v1/auth/password/reset/confirm/", "post"),
    ("api/v1/auth/email/verify/", "post"),
    # Public projections (DEC-34, DEC-44, DEC-48)
    ("api/v1/marketplace/listings/", "get"),
    ("api/v1/marketplace/listings/<int:listing_id>/", "get"),
    ("api/v1/marketplace/sellers/<int:seller_id>/", "get"),
    ("api/v1/transport/providers/", "get"),
    ("api/v1/transport/providers/<int:provider_id>/", "get"),
    ("api/v1/community/articles/", "get"),
    ("api/v1/community/articles/<int:article_id>/", "get"),
    ("api/v1/community/questions/", "get"),
    ("api/v1/community/questions/<int:question_id>/", "get"),
}
DOCS = {("api/v1/schema/", "get"), ("api/v1/docs/", "get")}


def _routes():
    def walk(patterns, prefix=""):
        for p in patterns:
            if isinstance(p, URLResolver):
                yield from walk(p.url_patterns, prefix + str(p.pattern))
            else:
                yield prefix + str(p.pattern), p

    for path, pattern in walk(get_resolver().url_patterns):
        if not path.startswith("api/v1/"):
            continue
        view_class = getattr(pattern.callback, "view_class", None) or getattr(
            pattern.callback, "cls", None
        )
        methods = [m for m in METHODS if view_class is not None and hasattr(view_class, m)]
        yield path, methods


ROUTES = list(_routes())


def _fill(path: str, farm_id=JUNK_ID) -> str:
    def repl(match):
        kind, name = match.groups()
        if name == "farm_id":
            return str(farm_id)
        if kind == "str":
            return "question"
        return str(JUNK_ID)

    return "/" + re.sub(r"<(\w+):(\w+)>", repl, path)


@pytest.fixture(autouse=True)
def _no_throttling(monkeypatch):
    monkeypatch.setattr(SimpleRateThrottle, "allow_request", lambda self, request, view: True)


def test_routes_were_found() -> None:
    assert len(ROUTES) > 100
    assert all(methods for _, methods in ROUTES), [p for p, m in ROUTES if not m]


def test_anonymous_access_matches_public_allowlist() -> None:
    client = APIClient()
    reachable, errors = set(), []
    for path, methods in ROUTES:
        for method in methods:
            response = getattr(client, method)(_fill(path), {}, format="json")
            if response.status_code >= 500:
                errors.append((path, method, response.status_code))
            if response.status_code not in (401, 403):
                reachable.add((path, method))
    assert errors == []
    expected = PUBLIC | (DOCS if settings.API_DOCS_PUBLIC else set())
    assert reachable == expected, sorted(reachable ^ expected)


def test_api_docs_off_by_default_in_production(monkeypatch) -> None:
    import importlib

    import config.settings as settings_module

    monkeypatch.setenv("DJANGO_DEBUG", "false")
    monkeypatch.setenv("DJANGO_SECRET_KEY", "test-only-not-a-secret-0123456789")
    monkeypatch.delenv("DJANGO_API_DOCS_PUBLIC", raising=False)
    try:
        assert importlib.reload(settings_module).API_DOCS_PUBLIC is False
    finally:
        monkeypatch.undo()
        importlib.reload(settings_module)


def test_non_members_get_404_on_every_farm_route(make_user, make_farm, client_for) -> None:
    owner, outsider = make_user(), make_user()
    farm = make_farm(owner)
    make_farm(outsider, name="Outsider Farm")  # has farms of their own
    client = client_for(outsider)
    checked, wrong = 0, []
    for path, methods in ROUTES:
        if "<int:farm_id>" not in path:
            continue
        for method in methods:
            response = getattr(client, method)(_fill(path, farm.pk), {}, format="json")
            checked += 1
            if response.status_code not in (404, 405):
                wrong.append((path, method, response.status_code))
    assert checked > 60
    assert wrong == []

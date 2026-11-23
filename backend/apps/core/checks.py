"""Deployment checks for AgriLink (run with ``manage.py check --deploy``).

Django's own deploy checks cover cookies, HSTS and SSL redirects. These add the settings that
only matter for this app's production setup (docs/runbook.md).
"""

from django.conf import settings
from django.core.checks import Tags, Warning, register


@register(Tags.security, deploy=True)
def agrilink_deploy_checks(app_configs, **kwargs):
    if settings.DEBUG:
        return []
    found = []
    if settings.EMAIL_BACKEND.endswith("console.EmailBackend"):
        found.append(
            Warning(
                "Emails are printed to the console, so users never receive verification or "
                "password reset emails.",
                hint="Set DJANGO_EMAIL_BACKEND=django.core.mail.backends.smtp.EmailBackend "
                "and the DJANGO_EMAIL_* variables.",
                id="agrilink.W001",
            )
        )
    if settings.CACHES["default"]["BACKEND"].endswith("LocMemCache"):
        found.append(
            Warning(
                "Rate-limit counters use per-process memory; each Gunicorn worker counts "
                "separately.",
                hint="Set DJANGO_CACHE_BACKEND=database and run manage.py createcachetable.",
                id="agrilink.W002",
            )
        )
    if not settings.REST_FRAMEWORK.get("NUM_PROXIES"):
        found.append(
            Warning(
                "DJANGO_NUM_PROXIES is not set. Behind a reverse proxy, all visitors share "
                "one anonymous rate limit.",
                hint="Set DJANGO_NUM_PROXIES=1 when running behind Caddy (docs/runbook.md).",
                id="agrilink.W003",
            )
        )
    if settings.API_DOCS_PUBLIC:
        found.append(
            Warning(
                "The OpenAPI schema and Swagger UI are public.",
                hint="Unset DJANGO_API_DOCS_PUBLIC unless the API documentation must be public.",
                id="agrilink.W004",
            )
        )
    if not settings.FRONTEND_URL.startswith("https://"):
        found.append(
            Warning(
                "FRONTEND_URL is not https://, so links in emails are not secure.",
                id="agrilink.W005",
            )
        )
    return found

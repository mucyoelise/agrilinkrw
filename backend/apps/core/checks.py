"""Deployment checks for AgriLink (run with ``manage.py check --deploy``).

Django's own deploy checks cover cookies, HSTS and SSL redirects. These add the settings that
only matter for this app's production setup (docs/runbook.md).
"""

import os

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
                hint="Set DJANGO_EMAIL_PROVIDER=resend (HTTPS) or smtp and its variables "
                "(docs/runbook.md, Email delivery).",
                id="agrilink.W001",
            )
        )
    if settings.EMAIL_BACKEND.endswith("smtp.EmailBackend") and (
        settings.EMAIL_HOST in {"", "localhost"} or not settings.EMAIL_HOST_PASSWORD
    ):
        found.append(
            Warning(
                "SMTP email is selected but DJANGO_EMAIL_HOST or DJANGO_EMAIL_HOST_PASSWORD "
                "is not set.",
                hint="Render's free tier blocks SMTP ports; use DJANGO_EMAIL_PROVIDER=resend.",
                id="agrilink.W006",
            )
        )
    if settings.EMAIL_BACKEND.endswith("ResendEmailBackend") and not settings.RESEND_API_KEY:
        found.append(
            Warning(
                "The Resend email provider is selected but RESEND_API_KEY is not set.",
                id="agrilink.W007",
            )
        )
    if "@localhost" in settings.DEFAULT_FROM_EMAIL or "example." in settings.DEFAULT_FROM_EMAIL:
        found.append(
            Warning(
                "DJANGO_DEFAULT_FROM_EMAIL is a placeholder address; providers reject or "
                "spam-filter it.",
                hint="Use an address on a domain verified with the email provider.",
                id="agrilink.W008",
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
    if settings.MEDIA_STORAGE == "local" and os.environ.get("RENDER_EXTERNAL_HOSTNAME"):
        found.append(
            Warning(
                "Listing photos are stored on Render's disk, which is wiped on every deploy "
                "and restart.",
                hint="Set DJANGO_MEDIA_STORAGE=s3 and the MEDIA_S3_* variables (runbook §11).",
                id="agrilink.W009",
            )
        )
    if settings.MEDIA_STORAGE == "s3":
        options = settings.STORAGES["default"]["OPTIONS"]
        if not (options["bucket_name"] and options["access_key"] and options["secret_key"]):
            found.append(
                Warning(
                    "S3 photo storage is selected but MEDIA_S3_BUCKET or its access keys are "
                    "not set.",
                    id="agrilink.W010",
                )
            )
    if settings.REGISTRATION_RESTRICTED and not settings.REGISTRATION_ALLOWLIST:
        found.append(
            Warning(
                "Registration is restricted but DJANGO_REGISTRATION_ALLOWLIST is empty, so "
                "nobody can register.",
                hint="Add tester emails or @domains (comma-separated).",
                id="agrilink.W011",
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

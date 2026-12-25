"""Django settings for the AgriLink Rwanda API (modular monolith).

All environment-specific values come from environment variables, optionally loaded from
``backend/.env`` (see ``backend/.env.example``). No secrets are stored in this file.
"""

from pathlib import Path

from django.core.exceptions import ImproperlyConfigured
from dotenv import load_dotenv

from config.env import env, env_bool, env_list

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")

# --- Core ---------------------------------------------------------------------------------
DEBUG = env_bool("DJANGO_DEBUG", default=False)

SECRET_KEY = env("DJANGO_SECRET_KEY", default="")
if not SECRET_KEY:
    if not DEBUG:
        raise ImproperlyConfigured("DJANGO_SECRET_KEY must be set when DJANGO_DEBUG is false.")
    # Development-only fallback; never used when DEBUG is off.
    SECRET_KEY = "insecure-dev-only-key-do-not-use-in-production"  # noqa: S105

ALLOWED_HOSTS = env_list("DJANGO_ALLOWED_HOSTS", default=["localhost", "127.0.0.1"])
# Render sets this to the service's own <name>.onrender.com address.
if env("RENDER_EXTERNAL_HOSTNAME"):
    ALLOWED_HOSTS.append(env("RENDER_EXTERNAL_HOSTNAME"))
CSRF_TRUSTED_ORIGINS = env_list("DJANGO_CSRF_TRUSTED_ORIGINS", default=[])

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    # Third party
    "rest_framework",
    "drf_spectacular",
    # Project domain apps (add new business modules here, one per bounded context)
    "apps.core",
    "apps.accounts",
    "apps.locations",
    "apps.farms",
    "apps.crops",
    "apps.livestock",
    "apps.marketplace",
    "apps.commerce",
    "apps.transport",
    "apps.community",
    "apps.cooperatives",
    "apps.monitoring",
]

MIDDLEWARE = [
    # Must run first: fixes the visitor address for signed Netlify proxy requests (DEC-59).
    "apps.core.proxy.SignedProxyClientIPMiddleware",
    "django.middleware.security.SecurityMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.locale.LocaleMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    # Signs out inactive users (DEC-69); needs the session and request.user from above.
    "apps.accounts.sessions.IdleSessionMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

# Hosts without a reverse proxy for /static/ (Render, DEC-58) let WhiteNoise serve the collected
# admin files. Off by default: Caddy serves them in the Docker setup, runserver in development.
if env_bool("DJANGO_SERVE_STATIC", default=False):
    MIDDLEWARE.insert(2, "whitenoise.middleware.WhiteNoiseMiddleware")

ROOT_URLCONF = "config.urls"
WSGI_APPLICATION = "config.wsgi.application"
ASGI_APPLICATION = "config.asgi.application"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

# --- Database (PostgreSQL only) -----------------------------------------------------------
DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.postgresql",
        "NAME": env("POSTGRES_DB", default="agrilink"),
        "USER": env("POSTGRES_USER", default="agrilink"),
        "PASSWORD": env("POSTGRES_PASSWORD", default=""),
        "HOST": env("POSTGRES_HOST", default="localhost"),
        "PORT": env("POSTGRES_PORT", default="5432"),
        # Persistent connections only outside development: runserver handles each request in a
        # new thread, so kept-alive connections pile up until PostgreSQL refuses new clients.
        "CONN_MAX_AGE": int(env("DJANGO_DB_CONN_MAX_AGE", default="0" if DEBUG else "60")),
        "CONN_HEALTH_CHECKS": True,
        "OPTIONS": {
            # Neon's free tier pauses idle databases; waking one takes a few seconds.
            "connect_timeout": int(env("DJANGO_DB_CONNECT_TIMEOUT", default="5")),
            # "require" for hosted PostgreSQL such as Neon; libpq's default ("prefer") locally.
            "sslmode": env("POSTGRES_SSLMODE", default="prefer"),
        },
    }
}
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# --- Authentication -----------------------------------------------------------------------
# Custom user model from day one (DEC-09); account features arrive in Phase 1.
AUTH_USER_MODEL = "accounts.User"

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

# Password reset links expire after 2 hours (email verification uses its own 3-day signer).
PASSWORD_RESET_TIMEOUT = 60 * 60 * 2

# --- Email ---------------------------------------------------------------------------------
# DJANGO_EMAIL_PROVIDER picks the delivery method without code changes (docs/runbook.md):
#   console - print emails in the runserver output (development default, nothing is sent)
#   smtp    - any SMTP server, e.g. Gmail on port 587 with STARTTLS for local testing
#   resend  - Resend's HTTPS API on port 443, for hosts that block SMTP (Render free tier)
# A full dotted path in DJANGO_EMAIL_BACKEND still overrides the provider (older .env files).
# Automated tests always use Django's in-memory backend: the test runner replaces this value.
EMAIL_PROVIDERS = {
    "console": "django.core.mail.backends.console.EmailBackend",
    "smtp": "django.core.mail.backends.smtp.EmailBackend",
    "resend": "apps.core.email_backends.ResendEmailBackend",
}
EMAIL_PROVIDER = env("DJANGO_EMAIL_PROVIDER", default="console").strip().lower()
if EMAIL_PROVIDER not in EMAIL_PROVIDERS:
    raise ImproperlyConfigured(
        f"DJANGO_EMAIL_PROVIDER must be one of: {', '.join(EMAIL_PROVIDERS)}."
    )
EMAIL_BACKEND = env("DJANGO_EMAIL_BACKEND", default="") or EMAIL_PROVIDERS[EMAIL_PROVIDER]
# SMTP (provider "smtp"). Credentials only ever come from the environment / backend/.env.
EMAIL_HOST = env("DJANGO_EMAIL_HOST", default="localhost")
EMAIL_PORT = int(env("DJANGO_EMAIL_PORT", default="25"))
EMAIL_HOST_USER = env("DJANGO_EMAIL_HOST_USER", default="")
EMAIL_HOST_PASSWORD = env("DJANGO_EMAIL_HOST_PASSWORD", default="")
if EMAIL_HOST.lower() == "smtp.gmail.com":
    # Google shows App Passwords in groups ("abcd efgh ijkl mnop"); the spaces aren't part of it.
    EMAIL_HOST_PASSWORD = EMAIL_HOST_PASSWORD.replace(" ", "")
EMAIL_USE_TLS = env_bool("DJANGO_EMAIL_USE_TLS", default=False)  # STARTTLS (port 587)
# Seconds before an unreachable email server gives up, so requests cannot hang on it.
EMAIL_TIMEOUT = int(env("DJANGO_EMAIL_TIMEOUT", default="15"))
# HTTPS API (provider "resend").
RESEND_API_KEY = env("RESEND_API_KEY", default="")
DEFAULT_FROM_EMAIL = env(
    "DJANGO_DEFAULT_FROM_EMAIL", default="AgriLink Rwanda <no-reply@localhost>"
)
SERVER_EMAIL = DEFAULT_FROM_EMAIL
# Per-account limit for verification and password reset emails (apps.core.emails): one per
# cooldown and at most this many per hour, on top of the per-IP "auth" throttle.
EMAIL_RECIPIENT_COOLDOWN_SECONDS = int(env("DJANGO_EMAIL_RECIPIENT_COOLDOWN", default="60"))
EMAIL_RECIPIENT_HOURLY_LIMIT = int(env("DJANGO_EMAIL_RECIPIENT_HOURLY_LIMIT", default="5"))
# Base URL of the web app, used to build links in emails.
FRONTEND_URL = env("FRONTEND_URL", default="http://localhost:5173")

# --- Internationalisation -----------------------------------------------------------------
LANGUAGE_CODE = "en"
LANGUAGES = [
    ("en", "English"),
    ("rw", "Kinyarwanda"),
]
LOCALE_PATHS = [BASE_DIR / "locale"]
USE_I18N = True
# Store timestamps as timezone-aware UTC; display in Africa/Kigali.
USE_TZ = True
TIME_ZONE = "Africa/Kigali"

# Platform-wide currency (DEC-07). Money fields must use Decimal, never float.
DEFAULT_CURRENCY = "RWF"

# --- Static files -------------------------------------------------------------------------
STATIC_URL = "static/"
STATIC_ROOT = Path(env("DJANGO_STATIC_ROOT", default=str(BASE_DIR / "staticfiles")))

# --- Uploaded files (listing photos, Phase 4) ---------------------------------------------
# DJANGO_MEDIA_STORAGE: "local" (default; development and the Docker server, DEC-52) or "s3"
# (any S3-compatible object storage such as Cloudflare R2, Backblaze B2 or AWS S3), needed on
# hosts whose disk is wiped on every deploy (Render, DEC-59). Requires requirements-storage.txt.
MEDIA_URL = "/media/"
MEDIA_ROOT = Path(env("DJANGO_MEDIA_ROOT", default=str(BASE_DIR / "media")))
MEDIA_STORAGE = env("DJANGO_MEDIA_STORAGE", default="local").strip().lower()
if MEDIA_STORAGE not in {"local", "s3"}:
    raise ImproperlyConfigured("DJANGO_MEDIA_STORAGE must be local or s3.")
if MEDIA_STORAGE == "s3":
    STORAGES = {
        "default": {
            "BACKEND": "storages.backends.s3.S3Storage",
            "OPTIONS": {
                "bucket_name": env("MEDIA_S3_BUCKET"),
                "endpoint_url": env("MEDIA_S3_ENDPOINT_URL") or None,
                "region_name": env("MEDIA_S3_REGION") or None,
                "access_key": env("MEDIA_S3_ACCESS_KEY_ID"),
                "secret_key": env("MEDIA_S3_SECRET_ACCESS_KEY"),
                "location": "media",
                # Private bucket: photo links are signed and expire, so drafts stay private.
                "default_acl": None,
                "querystring_auth": True,
                "querystring_expire": int(env("MEDIA_S3_URL_EXPIRE", default="3600")),
                "file_overwrite": False,
                "signature_version": "s3v4",
                "object_parameters": {"CacheControl": "private, max-age=3600"},
            },
        },
        "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"},
    }
# Request bodies above this are rejected before reaching views (photos are limited to 5 MB).
DATA_UPLOAD_MAX_MEMORY_SIZE = 6 * 1024 * 1024
FILE_UPLOAD_MAX_MEMORY_SIZE = 6 * 1024 * 1024

# --- Security -----------------------------------------------------------------------------
# Sign out after this long without activity (DEC-69, apps/accounts/sessions.py). The cookie also
# ends when the browser closes; the time limit covers browsers that restore their last session.
SESSION_IDLE_TIMEOUT = 60 * int(env("DJANGO_SESSION_IDLE_MINUTES", default="30"))
if SESSION_IDLE_TIMEOUT < 5 * 60:
    raise ImproperlyConfigured("DJANGO_SESSION_IDLE_MINUTES must be at least 5.")
SESSION_EXPIRE_AT_BROWSER_CLOSE = True
SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = "Lax"
CSRF_COOKIE_SAMESITE = "Lax"
SESSION_COOKIE_SECURE = not DEBUG
CSRF_COOKIE_SECURE = not DEBUG
SECURE_CONTENT_TYPE_NOSNIFF = True
X_FRAME_OPTIONS = "DENY"
# HTTPS hardening depends on the hosting/proxy setup (Phase 7); configurable, off by default.
SECURE_SSL_REDIRECT = env_bool("DJANGO_SECURE_SSL_REDIRECT", default=False)
SECURE_HSTS_SECONDS = int(env("DJANGO_SECURE_HSTS_SECONDS", default="0"))
# Only once every subdomain is HTTPS-only (domain decision, docs/runbook.md).
SECURE_HSTS_INCLUDE_SUBDOMAINS = env_bool("DJANGO_SECURE_HSTS_INCLUDE_SUBDOMAINS", default=False)
SECURE_HSTS_PRELOAD = env_bool("DJANGO_SECURE_HSTS_PRELOAD", default=False)
# The platform health check calls the app over plain HTTP inside the host's network.
SECURE_REDIRECT_EXEMPT = [r"^api/v1/health/$"]
if env_bool("DJANGO_BEHIND_TLS_PROXY", default=False):
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")

# Shared secret for Netlify's signed proxy (netlify.toml `signed`); see apps/core/proxy.py.
NETLIFY_PROXY_SECRET = env("NETLIFY_PROXY_SECRET", default="")
# Restricted staging: comma-separated emails and/or @domains allowed to register. With
# DJANGO_REGISTRATION_RESTRICTED=true an empty list means nobody may register (fail safe).
REGISTRATION_ALLOWLIST = {
    item.lower() for item in env_list("DJANGO_REGISTRATION_ALLOWLIST", default=[])
}
REGISTRATION_RESTRICTED = env_bool("DJANGO_REGISTRATION_RESTRICTED", default=False)

# Serve /api/v1/schema/ and /api/v1/docs/ (development default; off in production).
API_DOCS_PUBLIC = env_bool("DJANGO_API_DOCS_PUBLIC", default=DEBUG)

# --- Django REST Framework ----------------------------------------------------------------
REST_FRAMEWORK = {
    # Same-origin session cookies + CSRF (see docs/architecture.md §4).
    "DEFAULT_AUTHENTICATION_CLASSES": [
        "rest_framework.authentication.SessionAuthentication",
    ],
    # Secure by default: every endpoint requires authentication unless it opts out explicitly.
    "DEFAULT_PERMISSION_CLASSES": [
        "rest_framework.permissions.IsAuthenticated",
    ],
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"]
    + (["rest_framework.renderers.BrowsableAPIRenderer"] if DEBUG else []),
    "DEFAULT_PAGINATION_CLASS": "apps.core.pagination.DefaultPagination",
    "PAGE_SIZE": 20,
    "DEFAULT_SCHEMA_CLASS": "drf_spectacular.openapi.AutoSchema",
    "DEFAULT_VERSIONING_CLASS": "rest_framework.versioning.NamespaceVersioning",
    "ALLOWED_VERSIONS": ["v1"],
    "DEFAULT_VERSION": "v1",
    # How many trusted proxies sit in front of Django (Phase 7 security fix). DRF's default
    # (None) identifies anonymous clients by the raw X-Forwarded-For header, which a client
    # can set to anything, so changing it per request bypassed every anonymous rate limit,
    # including login. 0 = use the connection address; 1 behind Caddy = the address Caddy
    # appended (the last entry), which clients cannot forge.
    "NUM_PROXIES": int(env("DJANGO_NUM_PROXIES", default="0")),
    "DEFAULT_THROTTLE_CLASSES": [
        "rest_framework.throttling.AnonRateThrottle",
        "rest_framework.throttling.UserRateThrottle",
    ],
    "DEFAULT_THROTTLE_RATES": {
        "anon": "60/min",
        "user": "600/min",
        "auth": "10/min",
        # Marketplace abuse limits (DEC-36, DEC-67): new conversations, chat messages and
        # listing writes per user.
        "inquiries": "30/hour",
        "messages": "300/hour",
        "listing_writes": "120/hour",
        "uploads": "60/hour",
        # Offers and order actions per user (Phase 5).
        "orders": "60/hour",
        # Community posts, answers and reports per user (Phase 6b).
        "community": "30/hour",
        # Applying to register a cooperative and asking to join one, per user (DEC-65).
        "cooperative_requests": "30/hour",
        # Asking for another role, per user (DEC-66).
        "role_requests": "20/hour",
    },
}

SPECTACULAR_SETTINGS = {
    "TITLE": "AgriLink Rwanda API",
    "DESCRIPTION": (
        "Agriculture & Livestock Management System for Rwanda. "
        "Phases 1-4: accounts, farms and memberships, plots, activities and RWF finance, "
        "crop and livestock records with care reminders, the marketplace (listings, "
        "seller profiles, private inquiries), offers, orders and listing stock (Phase 5), "
        "transport providers and requests (Phase 6a), and community knowledge with "
        "moderation (Phase 6b). No payments, GPS tracking or AI advice."
    ),
    "VERSION": "0.1.0",
    "SERVE_INCLUDE_SCHEMA": False,
    "SCHEMA_PATH_PREFIX": r"/api/v[0-9]+",
    "ENUM_NAME_OVERRIDES": {
        "FarmRoleEnum": "apps.farms.models.FarmRole",
        "PlatformRoleEnum": "apps.accounts.models.PlatformRole",
        "ApprovalStatusEnum": "apps.accounts.models.ApprovalStatus",
        "CooperativeRoleEnum": "apps.cooperatives.models.MemberRole",
        "CooperativeMembershipStatusEnum": "apps.cooperatives.models.MembershipStatus",
        "CooperativeOpenMembershipEnum": "apps.cooperatives.models.OPEN_MEMBERSHIPS",
        "ApprovalDecisionEnum": ["approve", "reject"],
        "ActivityCategoryEnum": "apps.farms.models.ActivityCategory",
        "TransactionKindEnum": "apps.farms.models.TransactionKind",
        "TransactionCategoryEnum": "apps.farms.models.TransactionCategory",
        "ListingCategoryEnum": "apps.marketplace.models.ListingCategory",
        "ListingStatusEnum": "apps.marketplace.models.ListingStatus",
        "ListingUnitEnum": "apps.marketplace.models.ListingUnit",
        "InquiryStatusEnum": "apps.marketplace.models.InquiryStatus",
        "OfferStatusEnum": "apps.commerce.models.OfferStatus",
        "OrderStatusEnum": "apps.commerce.models.OrderStatus",
        "OrderEventTypeEnum": "apps.commerce.models.OrderEventType",
        "StockKindEnum": "apps.commerce.models.StockKind",
        "RequestStatusEnum": "apps.transport.models.RequestStatus",
        "VehicleTypeEnum": "apps.transport.models.VehicleType",
        "TransportEventTypeEnum": "apps.transport.models.TransportEventType",
        "TopicEnum": "apps.community.models.Topic",
        "ArticleStatusEnum": "apps.community.models.ArticleStatus",
        "ContentLanguageEnum": "apps.community.models.ContentLanguage",
        "ExpertFieldEnum": "apps.community.models.ExpertField",
        "ReportReasonEnum": "apps.community.models.ReportReason",
        "ReportStatusEnum": "apps.community.models.ReportStatus",
        "ModerationActionTypeEnum": "apps.community.models.ModerationActionType",
    },
}

# --- Cache (rate-limit counters) -----------------------------------------------------------
# Local memory is per process: fine for development, but with several Gunicorn workers each
# keeps its own counters. Production uses the database cache (shared, no extra service);
# create its table with ``manage.py createcachetable`` (the container entrypoint does).
if env("DJANGO_CACHE_BACKEND", default="locmem") == "database":
    CACHES = {
        "default": {
            "BACKEND": "django.core.cache.backends.db.DatabaseCache",
            "LOCATION": "agrilink_cache",
        }
    }
else:
    CACHES = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}

# --- Logging ------------------------------------------------------------------------------
# One line per event to stdout (collected by Docker). Audit lines carry ids only, never
# message text, emails or phone numbers.
LOG_LEVEL = env("DJANGO_LOG_LEVEL", default="INFO").upper()
LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "formatters": {
        "line": {"format": "%(asctime)s %(levelname)s %(name)s %(message)s"},
    },
    "handlers": {"console": {"class": "logging.StreamHandler", "formatter": "line"}},
    "root": {"handlers": ["console"], "level": LOG_LEVEL},
    "loggers": {
        # Membership, finance, orders, transport and moderation events (DEC-16 and later).
        "agrilink.audit": {"handlers": ["console"], "level": "INFO", "propagate": False},
        # Rejected hosts, CSRF failures and other security events.
        "django.security": {"handlers": ["console"], "level": "INFO", "propagate": False},
    },
}

# Django admin path; change it in production to reduce automated login attempts.
ADMIN_URL = env("DJANGO_ADMIN_URL", default="admin/").strip("/") + "/"

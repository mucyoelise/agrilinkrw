"""Gunicorn settings for the production container (values overridable via environment)."""

import os

# Render (and similar hosts) tell the app which port to listen on through $PORT.
bind = f"0.0.0.0:{os.environ.get('PORT', '8000')}"
workers = int(os.environ.get("GUNICORN_WORKERS", "3"))
threads = int(os.environ.get("GUNICORN_THREADS", "2"))
timeout = int(os.environ.get("GUNICORN_TIMEOUT", "30"))
graceful_timeout = 30
max_requests = 1000  # recycle workers to cap memory growth
max_requests_jitter = 100
accesslog = "-"
errorlog = "-"
# Access log without query strings (they may contain search words): time, method, path,
# status, size, duration.
access_log_format = '%(t)s "%(m)s %(U)s" %(s)s %(B)s %(M)sms'

#!/bin/sh
# Container start: apply migrations, prepare the cache table and static files, refuse to start
# on deployment errors, then run the command (Gunicorn by default).
set -eu

if [ "${DJANGO_SKIP_MIGRATE:-false}" != "true" ]; then
    python manage.py migrate --noinput
    python manage.py createcachetable
fi
python manage.py collectstatic --noinput --verbosity 0
python manage.py check --deploy --fail-level ERROR

exec "$@"

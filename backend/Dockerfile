# AgriLink API image (Django + Gunicorn). Used by deploy/docker-compose.prod.yml.
# Build:  docker build -t agrilink-api backend
# .dockerignore keeps .env, the virtualenv, uploads and collected static files out of the image.
FROM python:3.13-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

WORKDIR /app

# Debian security fixes released after the base image was built (rebuild the image regularly).
# --error-on=any: a failed index download must fail the build, not silently skip the upgrades.
RUN apt-get update --error-on=any \
    && apt-get upgrade -y --no-install-recommends \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt requirements-deploy.txt ./
# The pip cache lives in a BuildKit cache mount (not in the image), so rebuilds on a slow
# connection don't download every wheel again.
RUN --mount=type=cache,target=/root/.cache/pip \
    pip install -r requirements.txt -r requirements-deploy.txt \
    && python -m pip uninstall -y pip
# pip is removed once the dependencies are installed: nothing needs it at runtime, and its
# bundled copies of urllib3, msgpack and setuptools carried known CVEs.

COPY . .
RUN useradd --create-home --uid 10001 agrilink \
    && mkdir -p /data/media /data/static \
    && chown -R agrilink:agrilink /data

USER agrilink
EXPOSE 8000
ENTRYPOINT ["/app/docker-entrypoint.sh"]
CMD ["gunicorn", "config.wsgi:application", "--config", "/app/gunicorn.conf.py"]

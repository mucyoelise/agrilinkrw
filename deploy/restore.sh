#!/bin/sh
# shellcheck disable=SC2086,SC2016  # $COMPOSE is split into words on purpose; single-quoted $POSTGRES_* expand inside the db container
# Restore an AgriLink backup made by deploy/backup.sh. This REPLACES the current database
# content and uploaded photos. Read docs/runbook.md ("Restore") and take a fresh backup first.
#   deploy/restore.sh /var/backups/agrilink/20261123T023000Z
set -eu

SOURCE="${1:?usage: deploy/restore.sh <backup folder>}"
COMPOSE="${COMPOSE:-docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env.production}"

(cd "$SOURCE" && sha256sum -c SHA256SUMS)

printf 'This replaces the database and photos with the backup in %s.\nType RESTORE to continue: ' \
    "$SOURCE"
read -r answer
[ "$answer" = "RESTORE" ] || { echo "Cancelled."; exit 1; }

# Stop the app so nothing writes during the restore; the database keeps running.
$COMPOSE stop web backend

$COMPOSE exec -T db sh -c \
    'pg_restore --clean --if-exists --no-owner -U "$POSTGRES_USER" -d "$POSTGRES_DB"' \
    < "$SOURCE/agrilink.dump"

# Photos: unpack over the media volume (start backend without its entrypoint to do it).
$COMPOSE run --rm --no-deps --entrypoint sh -T backend \
    -c 'find /data/media -mindepth 1 -delete && tar -C /data -xzf -' < "$SOURCE/media.tar.gz"

$COMPOSE up -d backend web
echo "Restore finished. Check /api/v1/health/ and sign in to verify."

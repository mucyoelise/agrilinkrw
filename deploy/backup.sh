#!/bin/sh
# shellcheck disable=SC2086,SC2016  # $COMPOSE is split into words on purpose; single-quoted $POSTGRES_* expand inside the db container
# Nightly AgriLink backup: PostgreSQL dump + uploaded photos, kept for BACKUP_KEEP_DAYS days.
# Run on the server from the repository root, e.g. from root's crontab (docs/runbook.md):
#   30 2 * * * cd /opt/agrilinkrw && deploy/backup.sh >> /var/log/agrilink-backup.log 2>&1
# Copy BACKUP_DIR off the server as well (another machine or storage); a backup that only
# lives on the same disk does not survive losing that disk.
set -eu

COMPOSE="${COMPOSE:-docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env.production}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/agrilink}"
BACKUP_KEEP_DAYS="${BACKUP_KEEP_DAYS:-14}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
TARGET="$BACKUP_DIR/$STAMP"

umask 077
mkdir -p "$TARGET"

# 1. Database: custom-format dump (compressed, restorable table by table).
$COMPOSE exec -T db sh -c 'pg_dump --format=custom --no-owner -U "$POSTGRES_USER" "$POSTGRES_DB"' \
    > "$TARGET/agrilink.dump"

# 2. Uploaded photos: tar of the media volume, read through the backend container.
$COMPOSE exec -T backend tar -C /data -czf - media > "$TARGET/media.tar.gz"

# 3. Check what was written before trusting it.
test -s "$TARGET/agrilink.dump"
test -s "$TARGET/media.tar.gz"
$COMPOSE exec -T db pg_restore --list < "$TARGET/agrilink.dump" > /dev/null
(cd "$TARGET" && sha256sum agrilink.dump media.tar.gz > SHA256SUMS)

echo "$(date -u +%FT%TZ) backup ok: $TARGET ($(du -sh "$TARGET" | cut -f1))"

# 4. Keep the last BACKUP_KEEP_DAYS days of backups in BACKUP_DIR (only dated folders).
find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 -type d -name '20*Z' -mtime +"$BACKUP_KEEP_DAYS" \
    -exec rm -r {} +

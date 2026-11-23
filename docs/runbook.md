# AgriLink operations runbook (single server)

**Status:** written and tried locally on 2026-11-23 (see "Local trial" in `docs/progress.md`), **not yet used on a real server**. Nothing has been deployed. Read it together with `docs/production-readiness.md` (launch checklist and remaining risks).

## 1. What runs where (DEC-51 to DEC-54)
One Linux server with Docker, started by `deploy/docker-compose.prod.yml`:

| Container | What it does | Data |
|---|---|---|
| `web` (Caddy) | HTTPS with an automatic Let's Encrypt certificate; serves the React app, `/static/` (admin files) and `/media/` (listing photos); forwards `/api/` and the admin path to `backend` | `caddy_data` (certificates) |
| `backend` (Django + Gunicorn) | The API. At start it runs migrations, creates the cache table, collects static files and refuses to start on deploy errors | writes `media`, `static` volumes |
| `db` (PostgreSQL 17) | All data; no port published outside the server | `pgdata` volume |

Rate-limit counters use the database cache (shared by all Gunicorn workers). Throttles identify clients by the address Caddy appends to `X-Forwarded-For` (`DJANGO_NUM_PROXIES=1`), which clients cannot forge.

## 2. Server requirements
- Ubuntu 24.04 LTS (or similar) with Docker Engine and the Compose plugin; at least 2 vCPU, 4 GB RAM, 40 GB disk to start.
- A DNS name pointing at the server; ports 80 and 443 open (80 is needed for the certificate challenge and redirects). SSH restricted to keys; everything else closed (`ufw allow OpenSSH; ufw allow 80,443/tcp; ufw enable`).
- Automatic security updates (`unattended-upgrades`). Server clock in UTC.
- **Hosting location and data protection:** the hosting country and provider must be confirmed with the legal review in `docs/privacy-checklist.md` before real users' data is stored.

## 3. First installation
```sh
# as an admin user on the server
sudo mkdir -p /opt && cd /opt
sudo git clone https://github.com/mucyoelise/agrilinkrw.git && cd agrilinkrw
sudo cp deploy/.env.production.example deploy/.env.production
sudo chmod 600 deploy/.env.production
sudo nano deploy/.env.production          # fill in EVERY value (secret key, DB password, SMTP, domain)
sudo docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env.production up -d --build
sudo docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env.production ps
curl -fsS https://<domain>/api/v1/health/ # {"status":"ok","database":"ok",...}
```
Then:
1. Create the first admin: `sudo docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env.production exec backend python manage.py createsuperuser`.
2. Import the Rwanda sector/cell/village dataset once it is approved (DEC-14): copy the CSV into the container and run `python manage.py import_rwanda_locations <file> --dry-run`, then without `--dry-run`.
3. Check `docker compose ... logs backend | grep -i warning`: the start-up `check --deploy` lists any setting still unsafe (`agrilink.W00x`, `security.W0xx`).
4. Install the backup cron job (section 6) and run it once by hand.

Shortcut used below: `dc="docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env.production"`.

## 4. Updating to a new version
1. Read the release's PR and `docs/progress.md` for new migrations or settings.
2. Run a backup (`deploy/backup.sh`) and confirm it printed `backup ok`.
3. `git fetch && git checkout <tag or commit>`.
4. `$dc up -d --build`. The backend applies migrations on start; Caddy keeps serving until the new backend is healthy.
5. Check `$dc ps`, `/api/v1/health/`, sign in, open a farm.

**Security updates:** rebuild the images at least monthly, even without a new release, so the OS and Caddy fixes are picked up (`$dc build --pull && $dc up -d`), then scan them, e.g. `docker run --rm -v /var/run/docker.sock:/var/run/docker.sock aquasec/trivy image --severity HIGH,CRITICAL agrilink-web:local` (and the same for `agrilink-api:local`). Bump the pinned `caddy:<version>-alpine` in `deploy/web.Dockerfile` when Caddy releases a fix.

**Migrations are forward-only in production.** Every migration in this project was checked forward → backward → forward on a scratch database, but rolling back a schema in production can lose data written since the update. To undo a bad release, restore the backup from step 2 (section 7) and check out the previous version.

## 5. Monitoring and logs
- Health: `GET /api/v1/health/` returns 200 `{"status":"ok"}` or 503 when the database is unreachable. Point an external uptime monitor at it (every 1–5 minutes).
- Logs: `$dc logs -f backend` (Gunicorn access lines without query strings, errors with tracebacks, `agrilink.audit` lines with ids only, `django.security` events), `$dc logs -f web` (Caddy). Docker keeps them; configure log rotation in `/etc/docker/daemon.json` (`"log-opts": {"max-size": "20m", "max-file": "5"}`).
- Disk: watch `df -h` and the `pgdata`/`media` volumes; alert at 80 %.
- Not yet in place: error alerting (e.g. an error tracker), metrics dashboards (see `docs/production-readiness.md`).

## 6. Backups
`deploy/backup.sh` writes `/var/backups/agrilink/<UTC time>/` with `agrilink.dump` (PostgreSQL custom format), `media.tar.gz` (photos) and `SHA256SUMS`; it checks the dump is readable and deletes folders older than 14 days (`BACKUP_KEEP_DAYS`).
```
# root crontab (crontab -e): every night at 02:30 UTC (04:30 in Kigali)
30 2 * * * cd /opt/agrilinkrw && deploy/backup.sh >> /var/log/agrilink-backup.log 2>&1
```
**Copy backups off the server** (another machine or storage provider, encrypted). This is not automated yet: choose where with the legal review (personal data leaves the server).

Targets to agree with stakeholders: recovery point ≤ 24 h (nightly backup), recovery time ≤ 4 h.

## 7. Restore (tested locally, see progress.md)
1. Take a backup of the current state first (even if broken).
2. `deploy/restore.sh /var/backups/agrilink/<folder>`: checks the checksums, asks you to type `RESTORE`, stops `web` and `backend`, restores the database (`pg_restore --clean`), replaces the photos, starts the app again.
3. Check health, sign in, open a farm and a listing with photos.
4. Restore test: **once a month**, restore the latest backup on a separate machine or a scratch project (`COMPOSE="docker compose -p agrilink-restore-test ..."`) and record the result.

## 8. Common tasks
| Task | Command |
|---|---|
| Django shell | `$dc exec backend python manage.py shell` |
| Stock ledger check | `$dc exec backend python manage.py reconcile_listing_stock` (exit 1 on mismatch) |
| Mark a shop / provider reviewed, grant experts, suspend | Django admin at `https://<domain>/<DJANGO_ADMIN_URL>/` |
| Moderate community content | In the app: Community → Moderation (staff users) |
| Rotate the Django secret key | Change `DJANGO_SECRET_KEY`, `$dc up -d backend`; signs everyone out and invalidates open reset/verification links |
| Rotate the database password | `$dc exec db psql -U agrilink -c "ALTER USER agrilink PASSWORD '...'"`, update `.env.production`, `$dc up -d backend` |

## 9. Incidents
- **Site down:** `$dc ps`; `$dc logs --tail 200 backend web db`; `df -h`; restart one service with `$dc restart backend`.
- **Suspected account or data breach:** keep logs (copy them off the server), rotate the secret key and passwords, list affected users, and follow the notification duties identified by the legal review (`docs/privacy-checklist.md`); Rwanda's data protection law sets deadlines for notifying the regulator.
- **Abuse/spam:** suspend shops or providers in the admin; hide community content in Moderation; lower rate limits in `config/settings.py` if needed.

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

## 10. Email delivery
All email goes through Django's email backend, selected by **`DJANGO_EMAIL_PROVIDER`** without code changes (DEC-54, DEC-57):

| Provider | What it does | Port | Use |
|---|---|---|---|
| `console` (default) | Prints each email in the runserver output; nothing is sent | none | Development |
| `smtp` | Any SMTP server, e.g. Gmail with STARTTLS | 587 | Local testing; servers that allow SMTP |
| `resend` | Resend's HTTPS API (`apps/core/email_backends.py`, standard library only) | 443 | Render free tier, which blocks ports 25, 465 and 587 |

Automated tests always use Django's in-memory backend, whatever `backend/.env` says (`apps/core/tests/test_emails.py` checks this), so they never send email.

### Which emails exist
| Email | Trigger | Link | Expiry |
|---|---|---|---|
| Confirm your email address | Registration; "Resend" in the banner | `FRONTEND_URL/verify-email?token=…` | 3 days; bound to the address (changing the email invalidates it). Reusing it is harmless (it just says "confirmed") |
| Reset your password | "Forgot password" | `FRONTEND_URL/reset-password?uid=…&token=…` | 2 hours; **single use** (it stops working once the password changes) |
| Notifications | Inquiries, offers/orders, transport requests, community answers | `FRONTEND_URL/market/…`, `/transport/…`, `/community/…` | none; they contain no message text, prices or addresses (DEC-37) |

Every email has a plain-text part and a branded HTML part (`apps/core/templates/emails/base.html`). **Farm membership has no invitation email:** members are added directly (DEC-16).

### Abuse protection
- The per-IP `auth` throttle (10/min) on register, password reset and resend.
- **Per-account limit** for verification and reset emails: one per 60 s and at most 5 per hour (`DJANGO_EMAIL_RECIPIENT_COOLDOWN`, `DJANGO_EMAIL_RECIPIENT_HOURLY_LIMIT`). This stops one inbox from being flooded from many IPs. Password reset answers the same way whether the account exists, was limited, or the send failed. "Resend verification" (for the signed-in user's own address) answers 429 when limited and 503 when sending failed.
- The counters live in the cache. Use `DJANGO_CACHE_BACKEND=database` in production so all workers share them.
- Failures are logged as `Failed to send <kind> email to user <id>: <short reason>`, with no address, message or credential. A send that fails is not retried, so it can't be delivered twice.

### Local: Gmail SMTP (port 587, STARTTLS)
1. Create an App Password at https://myaccount.google.com/apppasswords (2-Step Verification must be on).
2. In **`backend/.env`** (git-ignored, never committed), paste it after `DJANGO_EMAIL_HOST_PASSWORD=`, with no quotes. The spaces Google shows may be kept; they're removed for `smtp.gmail.com`. The other values are already in `backend/.env.example`: `DJANGO_EMAIL_HOST=smtp.gmail.com`, `DJANGO_EMAIL_PORT=587`, `DJANGO_EMAIL_USE_TLS=true`, `DJANGO_EMAIL_HOST_USER=<your Gmail address>`, `DJANGO_DEFAULT_FROM_EMAIL=AgriLink Rwanda <your Gmail address>`.
3. Send **one** test email to yourself. `--provider smtp` uses SMTP for this message only, while the app stays on `console`:
   ```bash
   cd backend
   .venv/bin/python manage.py send_test_email --to you@gmail.com --provider smtp
   ```
   It prints the server, the masked username and whether the password is set (never the password itself), then Gmail's reply, e.g. `SMTP server accepted the message: 250 2.0.0 OK … gsmtp`. **That is acceptance by Gmail's SMTP server, not proof of inbox delivery:** look for the subject `AgriLink Rwanda email delivery test (<reference>)` in Inbox and Spam. A `535` error means a wrong username or App Password.
4. Optional: to have the running app send real emails too, set `DJANGO_EMAIL_PROVIDER=smtp` and restart runserver. Real messages then go to every address you register or reset locally, so use only addresses you control. Gmail limits a personal account to about 500 recipients a day.

### Deployment on Render (HTTPS, port 443)
Render's free tier blocks outbound SMTP, so **don't use `smtp` there**. Gmail SMTP over port 443 isn't possible either. Once a provider is approved (B4):
1. Create a Resend account and verify the sending domain (e.g. `agrilinkrw.teclk.com`): add the SPF/DKIM records Resend shows in **Netlify DNS**, and a DMARC record (`_dmarc`, start with `v=DMARC1; p=none; rua=mailto:<you>`).
2. In the Render service's **Environment** settings (never in the repository):

   | Variable | Value |
   |---|---|
   | `DJANGO_EMAIL_PROVIDER` | `resend` |
   | `RESEND_API_KEY` | the key from Resend (secret) |
   | `DJANGO_DEFAULT_FROM_EMAIL` | `AgriLink Rwanda <no-reply@agrilinkrw.teclk.com>` (verified domain; **not** a `@gmail.com` address, which fails DMARC through another provider) |
   | `FRONTEND_URL` | `https://agrilinkrw.teclk.com` |
   | `DJANGO_CACHE_BACKEND` | `database` (shared rate-limit counters; run `createcachetable`) |
   | `DJANGO_EMAIL_TIMEOUT` | optional, default `15` seconds |

3. Check the deploy log for W001 (console backend), W006 (incomplete SMTP), W007 (missing API key), W008 (placeholder sender) and W005 (non-HTTPS links). Render's free tier has no shell, so run `send_test_email --to <your address> --provider resend` from your own computer with `RESEND_API_KEY` set in your local `backend/.env`.

A **Gmail API (OAuth 2.0)** backend isn't implemented. If chosen later, add a backend class in `apps/core/email_backends.py` and an entry in `EMAIL_PROVIDERS` in `config/settings.py`; the app code doesn't change.

## 11. Render (API) + Neon (PostgreSQL)
The planned hosting (DEC-58): API on Render's free tier at `api.agrilinkrw.teclk.com`, database on Neon, frontend on Netlify at `agrilinkrw.teclk.com`, DNS in Netlify. The service is defined in `render.yaml` at the repository root. `deploy/` (DEC-51, single Docker server) still works and is unchanged.

**Use test data only until the legal review (B1).** Neon and Render keep data outside Rwanda (pick Frankfurt for both). Rwanda's data protection law restricts storing personal data abroad, so don't invite real users yet.

### 1. Neon database
1. In Neon, create a project in region **AWS Europe Central 1 (Frankfurt)**, with the latest PostgreSQL. It comes with a database `neondb` and an owner role.
2. Under **Connect**, turn **Connection pooling off** and copy the parts of the connection string. They give the values for step 2:
   `postgresql://<POSTGRES_USER>:<POSTGRES_PASSWORD>@<POSTGRES_HOST>/<POSTGRES_DB>?sslmode=require`
   The host looks like `ep-…​.eu-central-1.aws.neon.tech`, **without** `-pooler`. Django keeps its own connections, and migrations need a direct one.
3. Keep the password in a password manager. Don't put it in Git or in chat.

### 2. Render web service
1. In Render: **New → Blueprint**, connect the GitHub repository `mucyoelise/agrilinkrw` and pick `main`. Render reads `render.yaml` and creates `agrilinkrw-api` (Python, free plan, Frankfurt).
2. Render asks for the `sync: false` values: `POSTGRES_HOST`, `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD` (from Neon), and `DJANGO_ADMIN_URL` (a hard-to-guess path without slashes, e.g. from `python3 -c "import secrets; print('admin-' + secrets.token_urlsafe(9))"`). `DJANGO_SECRET_KEY` is generated by Render.
3. Each deploy installs dependencies. On start, `docker-entrypoint.sh` runs `migrate`, `createcachetable`, `collectstatic` and `check --deploy`, then Gunicorn listens on Render's `$PORT`. Render waits for `/api/v1/health/` to return 200.
4. Check: `https://agrilinkrw-api.onrender.com/api/v1/health/` (Render shows the exact address) returns `{"status":"ok","database":"ok",…}`.
5. New commits on `main` deploy automatically (`autoDeployTrigger: commit`).

### 3. Custom domain `api.agrilinkrw.teclk.com`
1. In Render, open the service, then **Settings → Custom Domains → Add** `api.agrilinkrw.teclk.com`.
2. In Netlify, open **Domains → teclk.com → DNS settings → Add record**: type `CNAME`, name `api.agrilinkrw`, value `agrilinkrw-api.onrender.com` (the address Render shows).
3. Wait for Render to verify the domain and issue the certificate, then open `https://api.agrilinkrw.teclk.com/api/v1/health/`.

### 4. First admin account
Render's free tier has no shell. Create the admin from your own computer against Neon, typing the values only in your terminal:
```bash
cd backend
POSTGRES_HOST=<neon host> POSTGRES_DB=neondb POSTGRES_USER=<user> POSTGRES_SSLMODE=require \
  POSTGRES_PASSWORD='<password>' .venv/bin/python manage.py createsuperuser
```
Start the line with a space if your shell is set up to keep such lines out of its history. The admin is then at `https://api.agrilinkrw.teclk.com/<DJANGO_ADMIN_URL>/`.

### Free tier limits
- **Cold starts:** the service sleeps after 15 minutes without traffic, so the next request takes about a minute. Neon also pauses after 5 minutes idle (`DJANGO_DB_CONNECT_TIMEOUT=15` covers its wake-up).
- **Listing photos are not kept:** Render's disk is wiped on every deploy and restart. Django also doesn't serve `/media/` in production, so uploads fail to display. Persistent photo storage (e.g. S3-compatible object storage) needs a decision before real use.
- **No SMTP:** email stays on `console` until an HTTPS provider is approved (§10, B4).
- **Backups:** Neon's free plan keeps a short restore window only. `deploy/backup.sh` targets the Docker setup, so an off-site `pg_dump` schedule is still to be set up (B6).
- **Rate-limit identity:** `DJANGO_NUM_PROXIES=1` assumes only Render's proxy in front of Django. Check it again once the Netlify frontend forwards `/api` (next step).

### Next: frontend on Netlify
The frontend calls the API on its own origin (`/api/v1`) with session cookies and CSRF. The simplest setup keeps that: Netlify proxies `/api/*` to `https://api.agrilinkrw.teclk.com/api/:splat` (a `200` rewrite), so cookies stay first-party and no CORS is needed. This will be set up with the frontend deployment.

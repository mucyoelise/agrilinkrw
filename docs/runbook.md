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
| Mark a shop / transport company reviewed | In the app: System administration → Reviews (`/system/reviews`); the Django admin actions also work |
| Approve a request for another role | In the app: System administration → Registrations → Role requests |
| Take a role away from someone | Django admin → Users → the person's roles |
| Approve a cooperative | In the app: System administration → Registrations → Cooperatives |
| Suspend a cooperative or lift it | In the app: System administration → Cooperatives |
| Grant experts, suspend a shop / provider | Django admin at `https://<domain>/<DJANGO_ADMIN_URL>/` |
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
| Cooperative decision | A system admin approves or rejects an application | `FRONTEND_URL/coop` or `/cooperatives` | none; includes the admin's note |
| Notifications | Inquiries, offers/orders, transport requests, community answers | `FRONTEND_URL/messages/…`, `/market/…`, `/transport/…`, `/community/…` | none; they contain no message text, prices or addresses (DEC-37) |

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

## 11. Restricted staging: Netlify (frontend) + Render (API) + Neon (PostgreSQL)
Hosting plan (DEC-58, DEC-59): the frontend at `https://agrilinkrw.teclk.com` on Netlify, the API at `https://api.agrilinkrw.teclk.com` on Render's free tier, PostgreSQL on Neon, DNS in Netlify. Everything is in the repository: `render.yaml` (API) and `netlify.toml` (frontend). `deploy/` (DEC-51, single Docker server) is unchanged and still works.

**Use test data and invited testers only until the legal review (B1).** Neon and Render keep data outside Rwanda (Frankfurt), and Rwanda's data protection law restricts that. `DJANGO_REGISTRATION_ALLOWLIST` limits who can register, and Netlify sends `X-Robots-Tag: noindex`.

```
browser ──https──▶ Netlify (agrilinkrw.teclk.com)
                     ├─ /assets, pages: static React build
                     └─ /api/* ──signed proxy (x-nf-sign)──▶ Render (api.agrilinkrw.teclk.com)
                                                               ├─ Django + Gunicorn ──TLS──▶ Neon
                                                               └─ photos ──S3 API──▶ object storage (signed links)
```
Session cookies and CSRF stay first-party on `agrilinkrw.teclk.com`, so no CORS is needed. The Django admin is used directly at `https://api.agrilinkrw.teclk.com/<DJANGO_ADMIN_URL>/`.

### Render service settings (from `render.yaml`)
| Setting | Value |
|---|---|
| Root directory | `backend` |
| Runtime | Python, `PYTHON_VERSION=3.13.7` (same 3.13 line as CI and the Docker image) |
| Build command | `pip install -r requirements.txt -r requirements-deploy.txt -r requirements-storage.txt` |
| Start command | `./docker-entrypoint.sh gunicorn config.wsgi:application --config gunicorn.conf.py` |
| Health check path | `/api/v1/health/` (200 with `"database":"ok"`; exempt from the HTTPS redirect) |
| Plan / region | Free / Frankfurt; deploys on every commit to `main` |

The start script runs `migrate`, `createcachetable`, `collectstatic` and `check --deploy` (it stops on errors), then Gunicorn listens on Render's `$PORT`. Render's pre-deploy command is paid-only, so migrations run at start. If a migration fails, the new version never starts and Render keeps the previous one running.

### Environment variables
Values marked **ask** are secrets or account-specific. Render asks for them when the Blueprint is created; change them later under the service's **Environment** settings. Never put them in Git or chat.

| Variable | Value |
|---|---|
| `DJANGO_SECRET_KEY` | generated by Render |
| `DJANGO_DEBUG`, `DJANGO_ALLOWED_HOSTS`, `DJANGO_CSRF_TRUSTED_ORIGINS`, `FRONTEND_URL`, `DJANGO_BEHIND_TLS_PROXY`, `DJANGO_SECURE_SSL_REDIRECT`, `DJANGO_SECURE_HSTS_SECONDS`, `DJANGO_NUM_PROXIES`, `DJANGO_SERVE_STATIC`, `DJANGO_REGISTRATION_RESTRICTED`, `DJANGO_CACHE_BACKEND`, `DJANGO_LOG_LEVEL`, `POSTGRES_SSLMODE`, `DJANGO_DB_CONNECT_TIMEOUT`, `DJANGO_MEDIA_STORAGE`, `GUNICORN_WORKERS`, `GUNICORN_THREADS`, `GUNICORN_TIMEOUT` | set in `render.yaml` |
| `DJANGO_ADMIN_URL` | **ask**: a hard-to-guess path without slashes |
| `POSTGRES_HOST`, `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD` | **ask**: from Neon (step 1) |
| `NETLIFY_PROXY_SECRET` | **ask**: a long random string, **the same value in Netlify** (step 4) |
| `DJANGO_REGISTRATION_ALLOWLIST` | **ask**: tester emails and/or `@domain`s, comma-separated. If left empty, nobody can register (`DJANGO_REGISTRATION_RESTRICTED=true`, warning W011) |
| `DJANGO_EMAIL_PROVIDER` | **ask**: `console` until Resend is set up, then `resend` (§10) |
| `RESEND_API_KEY`, `DJANGO_DEFAULT_FROM_EMAIL` | **ask**: from Resend; the sender must be on a verified domain (§10). Leave the key empty while on `console` |
| `MEDIA_S3_BUCKET`, `MEDIA_S3_ENDPOINT_URL`, `MEDIA_S3_REGION`, `MEDIA_S3_ACCESS_KEY_ID`, `MEDIA_S3_SECRET_ACCESS_KEY` | **ask**: from the object storage provider (step 3) |

Generate random values locally, e.g. `python3 -c "import secrets; print(secrets.token_urlsafe(48))"`.

### 1. Neon database
1. Create a Neon project in **AWS Europe Central 1 (Frankfurt)** with the latest PostgreSQL. It comes with a database `neondb` and an owner role.
2. Under **Connect**, turn **connection pooling off** and read the parts of `postgresql://USER:PASSWORD@HOST/DB?sslmode=require`. The host is `ep-….eu-central-1.aws.neon.tech`, **without** `-pooler`. Migrations need a direct connection, and Django keeps its own connections.
3. TLS: `POSTGRES_SSLMODE=require` (set in `render.yaml`).

**Safe migrations.** Before merging a change with migrations, create a Neon **branch** (an instant copy) of the main branch as a restore point. Each migration in this project is reversible and checked forward → backward → forward (production-readiness §5). Check locally with `manage.py makemigrations --check`. If a migration damages data, restore from the branch in Neon.

### 2. Render web service
1. **New → Blueprint**, repository `mucyoelise/agrilinkrw`, branch `main`. Enter the **ask** values.
2. Wait for the deploy, then open `https://agrilinkrw-api.onrender.com/api/v1/health/` (Render shows the exact address). The deploy log's `Checking out commit … in branch main` line must name `main`; if the service was created from another branch, change it under **Settings → Build & Deploy → Branch**. Django's `security.W005`/`W021` (HSTS subdomains/preload, off on purpose) are expected; `security.W009` appears while `DJANGO_SECRET_KEY` is the value Render generated (shorter than Django's 50 characters) and goes away if it is replaced with a longer random value.
3. **Custom domain:** in Render, open **Settings → Custom Domains → Add** `api.agrilinkrw.teclk.com`. In Netlify, open **Domains → teclk.com → DNS settings** and add a `CNAME` record named `api.agrilinkrw` pointing to the `onrender.com` address. Once the certificate is issued, open `https://api.agrilinkrw.teclk.com/api/v1/health/`.
4. **First admin:** the free tier has no shell. Run it from your own computer against Neon (values typed only in your terminal):
   ```bash
   cd backend
   POSTGRES_HOST=<host> POSTGRES_DB=neondb POSTGRES_USER=<user> POSTGRES_SSLMODE=require \
     POSTGRES_PASSWORD='<password>' .venv/bin/python manage.py createsuperuser
   ```

### 3. Photo storage (S3-compatible, private bucket)
Render's disk is wiped on every deploy and restart, so `DJANGO_MEDIA_STORAGE=s3` stores listing photos in object storage. Any S3-compatible provider works, for example Cloudflare R2 or Backblaze B2 (both have free allowances; choosing one is a product decision).
1. Create a **private** bucket (no public access) and an access key limited to that bucket (read, write, delete).
2. Set `MEDIA_S3_BUCKET`, `MEDIA_S3_ENDPOINT_URL` (e.g. `https://<account>.r2.cloudflarestorage.com` or `https://s3.<region>.backblazeb2.com`), `MEDIA_S3_REGION` (`auto` for R2, the bucket's region for B2), and the key pair.
3. Photos are saved under `media/listings/<id>/` with random names. The API returns signed links that expire after an hour (`MEDIA_S3_URL_EXPIRE`), so draft photos stay private.
4. Afterwards, narrow `img-src` in `netlify.toml` from `https:` to the bucket host.

**Staging uses Backblaze B2** (chosen 2026-12-08: free 10 GB, no payment method asked at sign-up; Cloudflare R2 was not used). Account region **EU Central** (fixed at sign-up). Bucket `agrilink-staging-media`: private, lifecycle "Keep only the last version of the file" (otherwise deleted photos stay as hidden versions). Application key `agrilink-staging-render`: that bucket only, Read and Write (the master key doesn't work with the S3 API). On Render: `MEDIA_S3_ENDPOINT_URL=https://s3.eu-central-003.backblazeb2.com`, `MEDIA_S3_REGION=eu-central-003`, `MEDIA_S3_ACCESS_KEY_ID` = the `keyID`, `MEDIA_S3_SECRET_ACCESS_KEY` = the `applicationKey` (shown once; if lost, delete the key and create a new one).

### 4. Netlify frontend
1. **Add new site → Import from Git →** `mucyoelise/agrilinkrw`. `netlify.toml` sets base `frontend`, command `npm run build`, publish `dist`, and Node 22.
2. **Site configuration → Environment variables:** add `NETLIFY_PROXY_SECRET` with **the same value as on Render**, scope including **Runtime**. Netlify signs each proxied request with it (`x-nf-sign`, HS256). The API trusts the visitor address Netlify reports only when that signature is valid (`apps/core/proxy.py`), so each visitor gets their own rate limit and nobody can forge one.
3. **Domain management:** add `agrilinkrw.teclk.com` (Netlify DNS creates the record) and wait for HTTPS.
4. `https://agrilinkrw.netlify.app/*` redirects (301) to the same path on `https://agrilinkrw.teclk.com`, so the app is used on one address only (the first rules in `netlify.toml`; check with `curl -I https://agrilinkrw.netlify.app/market`). Netlify proxies `/api/*` to `https://api.agrilinkrw.teclk.com/api/:splat`; everything else falls back to the React app. Security headers match `deploy/Caddyfile`.

### 5. Checks after deployment
- `https://agrilinkrw.teclk.com/api/v1/health/` returns `ok` (through the proxy).
- Register with an allowlisted address; another address gets "Registration is limited to invited testers during staging". Sign in, sign out, and confirm a form (CSRF) works.
- Marketplace search with words (query strings pass through the proxy) and a photo upload that still shows after a redeploy.
- **Rate-limit identity:** sign in as staff and open `https://agrilinkrw.teclk.com/api/v1/health/client/` (through Netlify) and `https://api.agrilinkrw.teclk.com/api/v1/health/client/` (direct, after signing in to the admin there). Through Netlify, `signed_proxy` must be `true` and `throttle_identity` your own public IP. Direct, `throttle_identity` must also be your IP. If either shows a Netlify/Render address instead, adjust `DJANGO_NUM_PROXIES` and record it here.
- The deploy log shows no `agrilink.W00x` warnings except W001 while email is on `console`.

### Free tier limits
- **Cold start:** Render sleeps after 15 idle minutes and takes about a minute to wake, but Netlify gives up on proxied requests after 26 seconds. The first request after a quiet period can fail with a 502/504; retry after a minute. An external uptime check every 10 minutes keeps it awake, but uses free hours.
- **Neon** pauses after 5 idle minutes; waking is covered by `DJANGO_DB_CONNECT_TIMEOUT=15`. Its free plan keeps only a short history for restores. Regular `pg_dump` backups to a separate location are still to do (B6).
- **Email:** no SMTP on Render; `console` (emails only in the Render log) until Resend is set up (§10).
- No shell: run one-off commands (`createsuperuser`, `send_test_email`) from your computer with the Neon values.

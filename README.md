# Agriculture & Livestock Management System — Rwanda

A unified web platform for crop farmers, livestock farmers, agricultural buyers, and suppliers in Rwanda. Expansion modules include transport/logistics and agricultural community/knowledge, with agricultural experts as a future audience. Cooperatives can register, accept members and post announcements.

## Status
**Phase 7 (production readiness) is implemented, pending review.** Phase 7 adds a security review with fixes (including a rate-limit bypass), automated authorization and performance checks across every API route, Docker images and a single-server production setup (Caddy + Gunicorn + PostgreSQL), backup and restore scripts, CI for deployment files, an operations runbook and a privacy checklist for legal review. **Nothing is deployed**, and launch still needs the blocking items in `docs/production-readiness.md`.

Phase 6b (community knowledge) is merged. AgriLink experts (approved by admins) publish articles in English or Kinyarwanda. Anyone can read them and the questions and answers; signed-in users ask, answer and report posts. Moderators (staff) review reported posts, hide or restore them with a logged reason, and mark Kinyarwanda articles as language-reviewed. There's no AI and no automated advice.

Phase 6a (transport) is merged. Transport providers publish a profile (districts served, vehicles); farmers and buyers send them requests (pickup, drop-off, date, load, optionally for a marketplace order). The provider quotes, the requester accepts, and the provider records pickup and delivery. Each side can record a delivered job in farm finance. Statuses are what the provider records: there's no GPS or live tracking. Community and knowledge (6b) come next.

Phase 5 (offers, orders and listing stock) is merged. In an inquiry, the buyer or the seller proposes a quantity and price; the other side accepts, declines or counters. Accepting creates an order and reserves the quantity from the listing's stock. The seller marks the order handed over (and, if they want, "paid offline"), the buyer confirms receipt, and either side can cancel before hand-over, which releases the stock. Once an order is completed, each side can record it as income or expense in one of their farms. AgriLink still processes no payments and arranges no delivery.

Phase 4 (marketplace) is merged and completes the MVP. Anyone can browse and search listings of farm produce, livestock and agricultural inputs by category, region and price. Farmers and suppliers with a confirmed email open a shop and publish listings with photos (location data is removed from photos). Buyers contact sellers through private inquiries.

Phase 3c (animal care and reminders) is merged and completes Phase 3. Each animal or batch has health records (including vaccinations with a next-due date), feeding (with costs added to Finance), production (milk, eggs…) and, for females, breeding with an expected birth date. Upcoming vaccinations and births appear as reminders on the Livestock page and on the dashboard calendar.

Phase 3b (livestock register) is merged: individual animals (tag, breed, sex, birth date, mother) and batches such as flocks, whose count is always the sum of recorded arrivals and departures. Purchase and sale prices go to Finance automatically.

Phase 3a (crop production) is merged: farms can start planting cycles (crop, variety, plot, Rwandan season A/B/C), record inputs and harvests, and see a recorded profit per cycle and per season. Input costs are added to Finance automatically as linked entries, so nothing is entered twice.

Phase 2 (farm dashboard, plots, activities and basic finance) is merged. On top of Phase 1 (email accounts, profiles and roles, farms with Rwanda locations, owner/manager/worker memberships), each farm now has a workspace with:
- an overview dashboard: getting-started checklist, figures computed by the API from saved records, overdue tasks, a 7-day calendar and quick actions
- plots with their area in hectares, ares or m²
- activities: work done and planned tasks, which members can tick off
- income and expenses in RWF with period totals and category breakdowns

Crop cycles, livestock, the marketplace and payments come in later phases (see `docs/implementation-plan.md`). The technology choices and phase schedule are still recommendations pending stakeholder confirmation (`docs/decisions.md`).

## Directory layout
```text
.
├── backend/                  Django + DRF API (modular monolith)
│   ├── config/               settings (env-driven), root URLs, WSGI/ASGI
│   ├── apps/core/            platform plumbing: health endpoint, pagination, JSON 404
│   ├── apps/accounts/        email login, profile, roles, verification, password reset
│   ├── apps/locations/       Rwanda administrative areas + CSV import command
│   ├── apps/crops/           crop catalog, planting cycles, inputs (cost → Finance), harvests
│   ├── apps/marketplace/     shops, listings, photos (photos.py), private inquiries
│   ├── apps/livestock/       species, animals, batches, movement ledger (prices → Finance),
│   │                         care records and reminders (care*.py)
│   ├── apps/farms/           farms, memberships, access rules (access.py), plots, activities,
│   │                         finance entries (record_*.py) and derived figures (summaries.py)
│   ├── requirements.txt      pinned runtime deps
│   ├── requirements-dev.txt  + pytest, pytest-django, ruff
│   ├── pyproject.toml        ruff + pytest configuration
│   └── .env.example          environment variables (copy to .env)
├── frontend/                 React + TypeScript + Vite
│   ├── src/components/ui/    shadcn/ui-compatible primitives (Button, Card, Badge)
│   ├── src/components/layout app shell, brand mark, language switcher
│   ├── src/features/         feature modules: auth/, account/, farms/ (incl. farm workspace
│   │                         layout), dashboard/, plots/, crops/, livestock/, activities/, finance/,
│   │                         marketplace/,
│   │                         system/
│   ├── src/i18n/             i18next setup, en.json, rw.json (pending native review)
│   ├── src/lib/              API client (session + CSRF), RWF/Kigali formatters, cn()
│   ├── src/pages/            route pages
│   └── src/index.css         Tailwind v4 + design tokens (CSS variables)
├── docker-compose.yml        local PostgreSQL 17 only (no app containers, no deployment)
├── .github/workflows/ci.yml  CI definition (runs only if the repo is pushed to GitHub)
├── docs/                     requirements, architecture, decisions, progress
└── tasks/                    one brief per implementation phase
```

## Prerequisites
- Python ≥ 3.12 (tested with 3.14.4)
- Node.js ≥ 22 (tested with 22.23.5, npm 10.9.9)
- Docker with Compose v2, for the local PostgreSQL. You can use a native PostgreSQL 15+ instead; point the `POSTGRES_*` variables at it.

## First-time setup
```bash
# 1. Backend environment (one file is used by both Django and docker compose)
cp backend/.env.example backend/.env
#    then edit backend/.env and set POSTGRES_PASSWORD to any local-only value

# 2. Start PostgreSQL (binds to 127.0.0.1:5432)
docker compose up -d db
docker compose ps db            # wait for "healthy"

# 3. Backend dependencies and database
cd backend
python3 -m venv .venv
.venv/bin/pip install -r requirements-dev.txt
.venv/bin/python manage.py migrate
cd ..

# 4. Frontend dependencies
cd frontend
npm ci
cd ..
```

## Run locally
Use two terminals:
```bash
# Terminal 1: API on http://127.0.0.1:8000
cd backend && .venv/bin/python manage.py runserver

# Terminal 2: web app on http://localhost:5173 (proxies /api to :8000)
cd frontend && npm run dev
```
- App: http://localhost:5173
- Health: http://localhost:5173/api/v1/health/ (or directly at :8000)
- OpenAPI schema: http://127.0.0.1:8000/api/v1/schema/
- Swagger UI: http://127.0.0.1:8000/api/v1/docs/ (loads Swagger UI assets from a CDN)
- Django admin: http://127.0.0.1:8000/admin/ (create an admin with `.venv/bin/python manage.py createsuperuser`; it asks for an email address)

### Email
By default (`DJANGO_EMAIL_PROVIDER=console`) verification, password-reset and notification emails are **printed in the Django runserver terminal**. Copy the `http://localhost:5173/verify-email?token=…` or `/reset-password?uid=…&token=…` link from there into the browser. Automated tests always use an in-memory backend and never send email.

To test real delivery with Gmail SMTP, put your Google App Password after `DJANGO_EMAIL_HOST_PASSWORD=` in **`backend/.env`** (git-ignored; see `backend/.env.example`). Then send one test message to yourself:
```bash
cd backend
.venv/bin/python manage.py send_test_email --to you@gmail.com --provider smtp
```
"Accepted" in the output means Gmail's SMTP server took the message; check your Inbox and Spam to confirm it arrived. For all settings, the per-account limits, and how to switch to an HTTPS provider (Resend) on Render, where SMTP is blocked, see `docs/runbook.md` §10.

### Deployment
Two documented options: one Linux server with Docker Compose (`deploy/`, `docs/runbook.md` §1–9), or restricted staging with the API on Render, PostgreSQL on Neon and the frontend on Netlify (`render.yaml`, `netlify.toml`, `docs/runbook.md` §11).

### Rwanda locations
Migrations seed the 5 provinces and 30 districts. Sectors, cells and villages must be imported from an authoritative CSV (one row per village):
```bash
# header: province,district,sector,cell,village[,sector_code,cell_code,village_code]
.venv/bin/python manage.py import_rwanda_locations path/to/villages.csv --dry-run
.venv/bin/python manage.py import_rwanda_locations path/to/villages.csv
```
Province and district names must match the seeded names. The import is idempotent and rolls back completely on any error.

Stop the database with `docker compose stop db`. Data lives in the `agrilink_pgdata` Docker volume. `docker compose down -v` **deletes** that volume.

## Quality checks
Backend (run from `backend/`, with PostgreSQL running):
| Purpose | Command |
|---|---|
| Format (write / check) | `.venv/bin/ruff format .` / `.venv/bin/ruff format --check .` |
| Lint | `.venv/bin/ruff check .` |
| Django system checks | `.venv/bin/python manage.py check` |
| Deployment checks | `DJANGO_DEBUG=false DJANGO_SECRET_KEY=<key> .venv/bin/python manage.py check --deploy` |
| Missing migrations | `.venv/bin/python manage.py makemigrations --check --dry-run` |
| Tests (PostgreSQL test DB) | `.venv/bin/pytest` |
| OpenAPI schema | `DJANGO_API_DOCS_PUBLIC=true .venv/bin/python manage.py spectacular --validate --fail-on-warn --file /tmp/schema.yml` |
| Build production images (from repo root) | `docker build -t agrilink-api backend` and `docker build -f deploy/web.Dockerfile -t agrilink-web .` |

Frontend (run from `frontend/`):
| Purpose | Command |
|---|---|
| Format (write / check) | `npm run format` / `npm run format:check` |
| Lint (oxlint, warnings fail) | `npm run lint` |
| Type check | `npm run typecheck` |
| Tests (Vitest + Testing Library) | `npm run test` (watch: `npm run test:watch`) |
| Production build | `npm run build` (preview: `npm run preview`) |
| Everything above | `npm run check` |

### Marketplace
- Browse at http://localhost:5173/market (no account needed). To sell, confirm your email, then open **Marketplace → Sell on AgriLink** to create your shop and listings. To buy, open a product and choose **Contact seller**. Chats are under **Messages**.
- Listing photos are stored in `backend/media/` in development (git-ignored) and served by Django only while `DJANGO_DEBUG=true`. The Vite dev server proxies `/media` like `/api`. `DJANGO_MEDIA_ROOT` changes the folder.
- **"Reviewed by AgriLink" badge:** a system admin gives or removes it at `/system/reviews`. As a fallback, select shops in Django admin (**Marketplace → Seller profiles**) and run "Mark as reviewed by AgriLink". That Django admin page can also suspend a shop, which hides its listings. Inquiries are private and deliberately not shown in the admin.
- Inquiry notification emails print in the runserver terminal, like account emails.
- **Offers and orders** (Phase 5): open a chat in **Messages** and use **Make an offer**. Accepted offers appear under **Orders**, with the next step for each side. A listing's stock history is on its edit page (**Selling → listing**), where sellers record restocks and adjustments.
- **Stock check:** `cd backend && .venv/bin/python manage.py reconcile_listing_stock` compares each listing's quantity with its stock ledger. It only reads data, and exits with code 1 if anything differs.

### Production deployment (not done yet)
- Read `docs/production-readiness.md` (launch checklist), then `docs/runbook.md` (install, update, backups, restore, incidents).
- Files: `backend/Dockerfile`, `deploy/web.Dockerfile`, `deploy/Caddyfile`, `deploy/docker-compose.prod.yml`, `deploy/.env.production.example`, `deploy/backup.sh`, `deploy/restore.sh`.
- `DJANGO_DEBUG=false ... manage.py check --deploy` lists unsafe production settings (`agrilink.W001`–`W005` plus Django's own checks).

### Transport
- Browse providers at http://localhost:5173/transport (no account needed). To offer transport, confirm your email and open **Transport → Offer transport**. Requests and jobs are under **Transport → Transport requests**.
- **Review badge and suspension:** the badge is given at `/system/reviews`. Suspension, and the badge as a fallback: Django admin → **Transport → Transport providers**, same actions as shops. Requests are read-only in the admin.
- Notification emails (new request, quote, accepted, picked up, delivered, declined/cancelled) print in the runserver terminal and contain no prices, addresses or load details.

### Community
- Read at http://localhost:5173/community (no account needed). Signed-in users with a confirmed email use **Ask a question**, answer, and **Report**.
- **Experts:** Django admin → **Community → Expert profiles → Add**, then choose the user and field. Revoke there too. Experts get **My articles** on the Community page.
- **Moderators** are staff users (`is_staff`, e.g. created with `createsuperuser`). They see **Moderation** on the Community page, with the reported-content queue, hide/dismiss, restore from the log, and "Mark Kinyarwanda reviewed" on Kinyarwanda articles.

### Using the farm workspace
Open a farm from **My farms** (or the farm switcher). The sections are Overview, Plots, Crops (crop and mixed farms), Livestock (livestock and mixed farms), Activities, Finance (owners and managers only) and Farm & team (profile, members, archive). Workers can record activities and tick off tasks but cannot see finances (`docs/permissions.md`).

## Key conventions (Phase 0)
- API base path `/api/v1/`. DRF requires authentication by default; public endpoints opt out explicitly (health, schema/docs, and the sign-in/registration/reset/verification endpoints). Endpoint list: `docs/api-contract.md`.
- Farm-private endpoints resolve access only through `apps/farms/access.py`. Non-members get 404 and members without the required role get 403 (`docs/permissions.md`).
- Session-cookie authentication with CSRF. In development the Vite proxy keeps the browser on one origin, so no CORS is configured.
- PostgreSQL only, including tests. Timestamps are stored timezone-aware and displayed in `Africa/Kigali`. Currency is RWF, held as exact decimals and sent as decimal strings.
- English UI with Kinyarwanda (`rw`) scaffolding. Kinyarwanda strings must be written or reviewed by native speakers; untranslated keys fall back to English.
- Secrets come only from environment variables. `.env` files are git-ignored, and `DJANGO_SECRET_KEY` is required whenever `DJANGO_DEBUG=false`.

## Working with Claude Code
Claude Code reads the root `CLAUDE.md`. Work one phase at a time using `tasks/phase-XX-*.md`. Phase 3 (`tasks/phase-03-crops-livestock.md`) was delivered in three reviewed steps (3a crops, 3b livestock register, 3c animal care and reminders). Phase 4 (`tasks/phase-04-marketplace.md`) completes the MVP. The next phase is `tasks/phase-05-commerce.md`, after review. After each phase, review the diffs, run the checks above, record results in `docs/progress.md`, and commit before you start the next phase.

## Sources and design references
- Original stakeholder scope: `docs/source/Livestock_and_Agriculture_Management_System.docx`.
- Dashboard reference screenshots: `docs/references/`. They are for UX inspiration only; do not copy their assets or branding.
- `docs/requirements.md` labels additions beyond the source as **proposed**, not approved stakeholder requirements.

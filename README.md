# Agriculture & Livestock Management System — Rwanda

A unified web platform for crop farmers, livestock farmers, agricultural buyers, and suppliers in Rwanda. Expansion modules include transport/logistics and agricultural community/knowledge, with cooperatives and agricultural experts as future audiences.

## Status
**Phase 0 (foundation) is complete.** A runnable React/TypeScript frontend, a Django REST Framework backend, and a PostgreSQL development database are in place, along with a health endpoint, OpenAPI docs, design tokens, and an app shell. **No business features exist yet**: accounts, farms, crops, livestock, finance, and marketplace come in later phases (see `docs/implementation-plan.md`). The technology choices and phase schedule are still recommendations pending stakeholder confirmation (`docs/decisions.md`).

## Directory layout
```text
.
├── backend/                  Django + DRF API (modular monolith)
│   ├── config/               settings (env-driven), root URLs, WSGI/ASGI
│   ├── apps/core/            platform plumbing: health endpoint
│   ├── apps/accounts/        custom User model only (features arrive in Phase 1)
│   ├── requirements.txt      pinned runtime deps
│   ├── requirements-dev.txt  + pytest, pytest-django, ruff
│   ├── pyproject.toml        ruff + pytest configuration
│   └── .env.example          environment variables (copy to .env)
├── frontend/                 React + TypeScript + Vite
│   ├── src/components/ui/    shadcn/ui-compatible primitives (Button, Card, Badge)
│   ├── src/components/layout app shell, brand mark, language switcher
│   ├── src/features/         feature modules (mirror backend domains); system/ health card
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
- Django admin: http://127.0.0.1:8000/admin/ (create a user with `.venv/bin/python manage.py createsuperuser`)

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

Frontend (run from `frontend/`):
| Purpose | Command |
|---|---|
| Format (write / check) | `npm run format` / `npm run format:check` |
| Lint (oxlint, warnings fail) | `npm run lint` |
| Type check | `npm run typecheck` |
| Tests (Vitest + Testing Library) | `npm run test` (watch: `npm run test:watch`) |
| Production build | `npm run build` (preview: `npm run preview`) |
| Everything above | `npm run check` |

## Key conventions (Phase 0)
- API base path `/api/v1/`. DRF requires authentication by default; public endpoints opt out explicitly (only `/health/` today).
- Session-cookie authentication with CSRF. In development the Vite proxy keeps the browser on one origin, so no CORS is configured.
- PostgreSQL only, including tests. Timestamps are stored timezone-aware and displayed in `Africa/Kigali`. Currency is RWF, held as exact decimals and sent as decimal strings.
- English UI with Kinyarwanda (`rw`) scaffolding. Kinyarwanda strings must be written or reviewed by native speakers; untranslated keys fall back to English.
- Secrets come only from environment variables. `.env` files are git-ignored, and `DJANGO_SECRET_KEY` is required whenever `DJANGO_DEBUG=false`.

## Working with Claude Code
Claude Code reads the root `CLAUDE.md`. Work one phase at a time using `tasks/phase-XX-*.md`. The next phase is `tasks/phase-01-auth-farms.md`. After each phase, review the diffs, run the checks above, record results in `docs/progress.md`, and commit before you start the next phase.

## Sources and design references
- Original stakeholder scope: `docs/source/Livestock_and_Agriculture_Management_System.docx`.
- Dashboard reference screenshots: `docs/references/`. They are for UX inspiration only; do not copy their assets or branding.
- `docs/requirements.md` labels additions beyond the source as **proposed**, not approved stakeholder requirements.

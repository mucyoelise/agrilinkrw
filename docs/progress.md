# Implementation progress

> Update this file at the end of each completed phase. Do not mark a phase complete until its acceptance checks pass.

| Phase | Task file | Status | Notes |
|---|---|---|---|
| 0 — Foundation | `tasks/phase-00-foundation.md` | Complete (pending review) | Runnable frontend/backend/PostgreSQL foundation; no business features |
| 1 — Authentication and farms | `tasks/phase-01-auth-farms.md` | Not started | |
| 2 — Dashboard and basic farm activity | `tasks/phase-02-dashboard.md` | Not started | |
| 3 — Crops and livestock | `tasks/phase-03-crops-livestock.md` | Not started | |
| 4 — Basic marketplace | `tasks/phase-04-marketplace.md` | Not started | |
| 5 — Commerce and inventory | `tasks/phase-05-commerce.md` | Not started | |
| 6 — Logistics and community | `tasks/phase-06-expansion.md` | Not started | |
| 7 — Hardening and readiness | `tasks/phase-07-quality.md` | Not started | |

## Phase completion log
For each phase add: date, Git commit, work completed, migrations, tests executed and results, known limitations, approved deviations and next steps.

### Phase 0 — Foundation (2026-11-20)
**Git commit:** the repository's initial commit on `main` ("Phase 0: project foundation"), pushed to a private GitHub repository with the user's approval.

**Work completed**
- `backend/`: Django 5.2 LTS + DRF 3.18 + drf-spectacular 0.30 + psycopg 3, with env-driven settings in `config/settings.py`. PostgreSQL only. `TIME_ZONE=Africa/Kigali`, `USE_TZ=True`, `LANGUAGES` en/rw, `DEFAULT_CURRENCY=RWF`. Session auth + CSRF, `IsAuthenticated` by default, page-number pagination (20), namespace versioning (`v1`), anon/user throttles. Secure cookies when DEBUG is off, `DJANGO_SECRET_KEY` mandatory when DEBUG is off, and env-configurable HTTPS hardening.
- `apps.core`: `GET /api/v1/health/` (public, unthrottled, no session). Returns `status`, `database`, `version`, and Kigali `time`; responds 503 with a `degraded` body when the DB is unreachable. OpenAPI at `/api/v1/schema/` and Swagger UI at `/api/v1/docs/`.
- `apps.accounts`: custom `User(AbstractUser)` with no added fields, plus admin registration (DEC-09).
- `docker-compose.yml`: PostgreSQL 17 (alpine) bound to `127.0.0.1`, reading credentials from `backend/.env`.
- `frontend/`: from the official `create-vite` react-ts template (Vite 8, React 19, TypeScript 7). Adds Tailwind v4 (`@tailwindcss/vite`), shadcn/ui-compatible `components.json`, `@/` alias, `cn()`, cva-based Button/Badge, and Card. React Router 8 and i18next/react-i18next.
- Original design tokens in `src/index.css` (tea-green / sorghum-gold / volcanic-soil palette, light + dark variables) and an original SVG brand mark.
- App shell: skip link, header with brand and language switcher, Kinyarwanda review notice, footer stating that this is a development build with no live payments/SMS/real data. Home page has an honest "foundation only" notice, a live API health card (loading / ok / degraded / unreachable + retry), platform conventions (RWF, Africa/Kigali), and "Planned" module labels with no links. Also a 404 page and a route error page.
- `src/lib/api.ts`: same-origin fetch client that sends `X-CSRFToken` on unsafe methods. `src/lib/format.ts`: RWF and Kigali date-time formatters.
- `.env.example` files for backend and frontend, plus a CI workflow (`.github/workflows/ci.yml`; not run, since nothing is pushed).
- README: layout, setup, run and check commands.

**Migrations**
- `accounts/0001_initial` (custom user) plus Django's built-in apps. Applied to the local Docker PostgreSQL. `makemigrations --check` reports no changes.

**Checks executed (actual results, 2026-11-20, Python 3.14.4, Node 22.23.5)**
| Check | Result |
|---|---|
| `ruff format --check .` / `ruff check .` | Pass (21 files) / All checks passed |
| `manage.py check` | No issues |
| `manage.py check --deploy` (DEBUG off) | Initially 2 warnings (HSTS, SSL redirect). Now env-configurable via `DJANGO_SECURE_HSTS_SECONDS` / `DJANGO_SECURE_SSL_REDIRECT`; left off by default for local HTTP and to be set at deployment (Phase 7) |
| `manage.py makemigrations --check --dry-run` | No changes detected |
| `pytest` (PostgreSQL test DB) | 9 passed, with DEBUG on and with DEBUG off + explicit secret |
| `manage.py check` with DEBUG off and no secret | Refuses to start (`ImproperlyConfigured`), as intended |
| `npm run check` (prettier, oxlint `--deny-warnings`, `tsc -b`, vitest, build) | All pass; 10 tests passed; build 411 kB JS (130 kB gzip), 20 kB CSS |
| `npm audit` | 0 vulnerabilities |
| Manual smoke test | `runserver` + `vite`: `/api/v1/health/` through the Vite proxy returned `{"status":"ok","database":"ok",...}`; schema and docs returned 200. Headless Chrome screenshots at 1280 px and 390 px rendered correctly with live health data |

**Known limitations / caveats**
- The CI workflow is written but has never run (no remote, nothing pushed). It pins Python 3.13 in CI; local development was tested only on 3.14.
- Swagger UI loads its JS/CSS from a CDN (drf-spectacular default). Use `drf-spectacular[sidecar]` if offline docs are needed.
- `rw.json` contains only the language names. No Kinyarwanda UI translations were machine-generated; they need native-speaker authoring/review (requirements §6).
- The single 411 kB JS bundle has no code splitting yet. Add route-level lazy loading once real feature routes exist, given the low-bandwidth target.
- The frontend template's linter is **oxlint** (current `create-vite` default), not ESLint.
- No production server (gunicorn/uvicorn), static file serving, object storage or deployment configuration. These are deliberately deferred.
- The Django 404 for unknown `/api/` paths is the HTML debug page when DEBUG is on. Stable JSON error shapes belong with the first real endpoints (Phase 1).

**Deviations / decisions recorded:** DEC-09, DEC-10 and DEC-11 in `docs/decisions.md`. API conventions were added to `docs/api-contract.md`.

**Next phase:** `tasks/phase-01-auth-farms.md`. Resolve the login identifier first (decisions.md question 1: email, phone or both), since it shapes the `User` model's fields.

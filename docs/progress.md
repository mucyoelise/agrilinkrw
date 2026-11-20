# Implementation progress

> Update this file at the end of each completed phase. Do not mark a phase complete until its acceptance checks pass.

| Phase | Task file | Status | Notes |
|---|---|---|---|
| 0 — Foundation | `tasks/phase-00-foundation.md` | Complete (pending review) | Runnable frontend/backend/PostgreSQL foundation; no business features |
| 1 — Authentication and farms | `tasks/phase-01-auth-farms.md` | Complete (pending review in PR) | Email auth, profiles, roles, farms, memberships, Rwanda locations |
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
- ~~The CI workflow is written but has never run.~~ Update: it ran on the Phase 0 push (GitHub Actions run 44711923305) and both jobs passed. CI uses Python 3.13; local development uses 3.14.
- Swagger UI loads its JS/CSS from a CDN (drf-spectacular default). Use `drf-spectacular[sidecar]` if offline docs are needed.
- `rw.json` contains only the language names. No Kinyarwanda UI translations were machine-generated; they need native-speaker authoring/review (requirements §6).
- The single 411 kB JS bundle has no code splitting yet. Add route-level lazy loading once real feature routes exist, given the low-bandwidth target.
- The frontend template's linter is **oxlint** (current `create-vite` default), not ESLint.
- No production server (gunicorn/uvicorn), static file serving, object storage or deployment configuration. These are deliberately deferred.
- The Django 404 for unknown `/api/` paths is the HTML debug page when DEBUG is on. Stable JSON error shapes belong with the first real endpoints (Phase 1).

**Deviations / decisions recorded:** DEC-09, DEC-10 and DEC-11 in `docs/decisions.md`. API conventions were added to `docs/api-contract.md`.

**Next phase:** `tasks/phase-01-auth-farms.md`. Resolve the login identifier first (decisions.md question 1: email, phone or both), since it shapes the `User` model's fields.

### Phase 1 — Authentication and farm registration (2026-11-20)
**Git commit:** "Phase 1: authentication and farm registration" on branch `phase-1-auth-farms`, pushed with the user's approval and opened as a pull request against `main` for review (not merged).

**Registration decision applied:** email registration now; optional, unverified phone number on the profile; data model ready for SMS OTP (`phone_verified_at`, uniqueness only for verified numbers). No phone verification is implemented or simulated (DEC-12).

**Work completed (backend)**
- `accounts`: email login (`USERNAME_FIELD=email`, case-insensitive unique, `username` removed), `email_verified_at`, `phone_number` (Rwandan mobile normalized to E.164), `phone_verified_at`, `preferred_language`, `UserRole` (farmer/buyer/supplier), and an admin for email users.
  - Endpoints: csrf, register, login, logout, me (GET/PATCH), password change, password reset request/confirm, email verify/resend.
  - Login, registration and password reset are CSRF-protected even for anonymous users (prevents login-CSRF). Auth endpoints are throttled at 10/min. Password reset never reveals whether an account exists.
- `locations`: `AdministrativeArea` hierarchy with DB constraints, seed migration (5 provinces, 30 districts), list API (`level=province` or `parent=`), and the idempotent, transactional `import_rwanda_locations` CSV command.
- `farms`: `Farm` (crop/livestock/mixed, optional area in hectares > 0, district required plus an optional validated sector/cell/village chain, landmark, soft archive) and `FarmMembership` (owner/manager/worker, unique per farm/user).
  - All access goes through `apps/farms/access.py` (404 for non-members, 403 for insufficient role).
  - Last-owner safeguards use `select_for_update` inside a transaction. Membership and farm lifecycle events go to the `agrilink.audit` logger.
- `core`: configurable pagination (`page_size` ≤ 100) and JSON 404s for `/api/` paths when DEBUG is off.
- Settings: email backend (console default), `FRONTEND_URL`, 2-hour password reset expiry, `auth` throttle scope. `.env.example` updated.

**Work completed (frontend)**
- TanStack Query for server state. The API client fetches the CSRF cookie automatically and sends `X-CSRFToken`. DRF errors map to field and form messages, including network, 429 and 5xx cases.
- Pages: sign in, register (with role selection and password confirmation), forgot/reset password, verify email, and an onboarding checklist (`/welcome`) built from real data.
- Account page: profile, phone, language and roles, plus a password change form.
- Farms: list with empty and error states; create/edit form with farm-type cards and cascading Rwanda location selects (lower levels appear only when data exists); farm detail with member management limited to the actions the user's role allows (hides last-owner leave); archive with confirmation; 404 view for inaccessible farms.
- Shell: farm switcher, navigation only to built pages, sign out, email-verification banner with resend, and the signed-in user's language preference applied and saved.
- Route guards: `?next=` redirects are restricted to same-site paths (open-redirect safe). Signing in or out drops all cached data from the previous session.
- New UI primitives: Input/Select/Textarea, Field (label, hint, error, ARIA), Alert, Spinner/LoadingState, SubmitButton. English strings added; Kinyarwanda still falls back to English.

**Migrations**
- `accounts.0002_email_login_profile_roles`: removes `username`, adds profile/verification fields, `UserRole` and constraints. Applied to a database with zero users.
- `locations.0001_initial`, `locations.0002_seed_provinces_districts` (data migration with frozen seed data).
- `farms.0001_initial`.
- All applied to the local Docker PostgreSQL. `makemigrations --check`: no changes.

**Checks executed (actual results, 2026-11-20)**
| Check | Result |
|---|---|
| `ruff format --check .` / `ruff check .` | 56 files formatted / All checks passed |
| `manage.py check`, `makemigrations --check --dry-run` | No issues / No changes detected |
| `manage.py spectacular --validate --fail-on-warn` | Passed; 16 API paths documented |
| `manage.py check --deploy` (DEBUG off) | Same 2 HTTPS warnings as Phase 0 (W004 HSTS, W008 SSL redirect), env-configurable, intentionally off locally |
| `pytest` (PostgreSQL) | **108 passed** (2.9 s), with DEBUG on and with DEBUG off. Covers registration/login/logout, CSRF enforcement, throttling, profile/roles/phone, password change/reset, email verification, the location API and import, farm CRUD validation, cross-farm read/write/archive denial (404), role matrix, last-owner safeguards and membership id scoping |
| `npm run check` (prettier, oxlint `--deny-warnings`, `tsc -b`, vitest, build) | All pass; **45 tests passed**; build 494 kB JS (152 kB gzip), 26 kB CSS |
| End-to-end API script through the Vite proxy against real PostgreSQL | 21/21 passed. Covers register → email link from console output → verify; second user denied (404) on read/edit/members; owner adds them as worker → read 200, edit 403; last owner cannot leave (400); logout; login without CSRF rejected (403); password reset via emailed link; login with new password; farm reopened |
| Headless Chrome UI run (scratchpad puppeteer script, desktop 1280 px and mobile 390 px) | Register → welcome checklist → create farm with cascading location → farm detail → farms list → account → inaccessible farm → sign out all rendered correctly. Console showed only the expected 403 (signed-out `/auth/me/`) and 404 (foreign farm) responses. A mobile member-row truncation issue and a "Leave" button offered to the sole owner were found this way and fixed |

**Known limitations / caveats**
- **Locations:** only provinces and districts exist. Sector/cell/village selects stay hidden until an authoritative dataset is imported (source needs approval, question 9). `official_code` is empty for the seeded records.
- **Email delivery:** console backend only; no provider configured. Links point to `FRONTEND_URL`.
- **Phone:** stored and validated (Rwandan mobile format only) but never verified. No SMS gateway and no phone login.
- **Membership:** direct add of already-registered users with a confirmed email. No invitation emails or acceptance step, and no unarchive UI.
- **Audit:** role, membership and farm lifecycle events are logged (`agrilink.audit`), not stored in an audit table.
- **Email change** is not supported yet (read-only on the profile).
- **Account enumeration:** registration reveals that an email is already taken (throttled). Password reset does not reveal it.
- **Local dev data:** the end-to-end and UI runs left test accounts (`e2e-*` / `ui-*@example.com`) and farms in the local Docker database. They are local only and can be removed with `docker compose down -v` (which deletes the volume) or through the admin.
- Server-side validation messages are English only.
- The migration rollback of `accounts.0002` (re-adding `username`) was not exercised.
- The JS bundle (494 kB) is close to Vite's 500 kB warning. Route-level code splitting is advisable in Phase 2.

**Next phase:** `tasks/phase-02-dashboard.md`, after review and approval of Phase 1. Before Phase 2, please confirm DEC-15 (role permissions) and DEC-16 (direct add vs invitations), and identify the official source for sector/cell/village data.

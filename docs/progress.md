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

### Phase 2 — Farm dashboard, plots, activities and basic finance (2026-11-21)
**Git commit:** "Phase 2: farm dashboard, plots, activities and basic finance" on branch `phase-2-dashboard`, pushed with the user's approval and opened as a pull request against `main` for review (not merged).

**Decision applied:** worker rights chosen by the product owner: workers log work but have no finance access (DEC-21). Record model in DEC-22, derived figures in DEC-23.

**Work completed (backend)**
- `farms` migration `0002_plots_activities_transactions`:
  - `Plot`: area > 0 in hectares, ares or m², exact hectare conversion, case-insensitive unique active name, archived instead of deleted.
  - `FarmActivity`: fixed categories, date, planned/done status with `completed_at`, optional same-farm plot.
  - `FinancialTransaction`: income/expense, category must match the kind (DB constraint), `amount_rwf` Decimal(14,2) > 0, optional plot, voided instead of deleted.
  - Farm foreign keys use `PROTECT`.
- Endpoints under `/farms/{id}/`: `plots/`, `activities/`, `transactions/` (list/create/detail/patch/delete), `financial-summary/` and `dashboard/`.
  - Filters are validated (400 on bad input).
  - Every view resolves membership first (404 for non-members). Record ids and body plot ids are looked up only inside that farm.
  - Transaction create, correct and void events go to the `agrilink.audit` log.
- `summaries.py`: dashboard and summary totals computed from saved records per request, in Kigali calendar dates.
- Admin: plots and activities editable. Transactions are read-only in the admin.
- **Fix (Phase 0 setting):** `CONN_MAX_AGE` was 60 seconds in development. The threaded dev server then left a database connection open per request and exhausted PostgreSQL ("too many clients already") during the UI run. It now defaults to 0 when `DJANGO_DEBUG=true` and 60 otherwise, and can be set with `DJANGO_DB_CONN_MAX_AGE`.

**Work completed (frontend)**
- Farm workspace (`/farms/:id/*`):
  - original farm header illustration
  - section navigation: sidebar on desktop, a strip that scrolls sideways on mobile
  - lazily loaded sections
  - the farm is loaded once in `FarmLayout` and shared with the sections
- **Overview:** today's Kigali date, a getting-started checklist built from real records (role-aware), stat cards, an overdue list, a 7-day calendar with tick-off, and quick actions. Workers see no finance figures or actions.
- **Plots:** list (area plus hectare equivalent), create/edit with validation, archive with confirmation.
- **Activities:** To do / Done / All tabs, plot filter, paging, record done or plan, edit/delete only where allowed, overdue badge.
- **Finance (owners/managers):**
  - period selector, income/expense/net totals and category breakdown, all from the API
  - list with kind tabs, paging, and edit/void
  - entry form whose categories change with the kind and whose amount is validated
- Members, profile and archive moved to **Farm & team** (`/farms/:id/settings`).
- Helpers: `kigaliToday`, `addDays` and `formatCalendarDate` (no timezone day shift). `formatRWF` keeps recorded decimals.
- English strings added. Kinyarwanda falls back to English.

**Checks executed (actual results, 2026-11-21)**
| Check | Result |
|---|---|
| `ruff format --check .` / `ruff check .` | 60 files formatted / All checks passed |
| `manage.py check`, `makemigrations --check --dry-run` | No issues / No changes detected |
| `manage.py spectacular --validate --fail-on-warn` | Passed; 24 API paths |
| `manage.py check --deploy` (DEBUG off) | Same 2 HTTPS warnings as before (W004, W008), env-configurable |
| `pytest` (PostgreSQL) | **177 passed**, with DEBUG on and off. 69 new tests: plot/activity/transaction validation, role matrix, worker activity rules, finance denial, voiding, exact totals, date windows, the Kigali midnight edge, 404 for non-members on every method of every new endpoint, foreign record ids, archived farm, removed member, dev connection setting |
| `npm run check` | All pass; **66 tests** (21 new). Build: largest chunk 282 kB (was a single 494 kB bundle); sections split into 2–9 kB chunks |
| End-to-end API script through the Vite proxy against real PostgreSQL | **44/44 passed.** Owner creates a plot, an activity and an expense, then sees exact dashboard totals. An outsider gets 404 on all 15 record operations and on foreign ids via their own farm. The worker gets 403 on finance and plot writes, can record and tick off work, and cannot rename others' activities. A void recomputes the totals. CSRF is enforced |
| Headless Chrome UI run (scratchpad puppeteer script; 1280 px and 390 px) | **15/15 passed.** Acceptance flow through the forms (plot → task → expense → dashboard → tick off), mobile without horizontal overflow, outsider not-found, worker without finance. Found and fixed: mobile page overflow caused by the section strip, a cramped week view, and the DB connection exhaustion above |

**Known limitations / caveats**
- **Dependencies:** no new runtime or dev dependencies were added.
- **Phase 3 overlap:** tasks are planned activities only (no assignment to a person, no recurrence, no reminders or notifications). FM-09 "assign workers" is not done. Activity inputs (seed/fertilizer quantities) belong to Phase 3 crop records.
- **Categories:** activity and finance categories are fixed code lists. They are not editable by admins and not translated yet.
- **Finance:** no link between finance entries and activities, harvests or sales yet (no automatic postings). Voided entries are visible only in the Django admin, and voiding cannot be undone in the app.
- **Archived plots:** stay attached to existing records (shown as "(archived)") but cannot be selected for new ones. There is no unarchive UI.
- **Dashboard scope:** shows no animal, harvest or egg figures, because those features don't exist yet.
- **Date range:** the financial summary is limited to 5 years per request, and there is no "all time" view.
- **Bundle size:** the initial load still includes the two vendor/app chunks (~157 kB gzip in total).
- **Local dev data:** the E2E and UI runs left local accounts `e2e-p2-{owner,worker,outsider}@example.com` (created with the Django shell, password in the scratchpad script only) and farms "E2E Phase 2 Farm …", "E2E Outsider Farm …" and "Ubumwe UI Farm". They exist only in the local Docker database.

**Next phase:** `tasks/phase-03-crops-livestock.md`, after review and approval of Phase 2. Before it, confirm DEC-21 with stakeholders, and answer question 5 (which crop categories and livestock species are needed at launch).

### Phase 3a — Crop production (2026-11-21)
**Git commit:** "Phase 3a: crop production" on branch `phase-3a-crops`, pushed with the user's approval and opened as a pull request against `main` for review (not merged). Phase 3 is delivered as three PRs (3a crops, 3b livestock register, 3c animal care and reminders), as chosen by the product owner.

**Decisions applied:** crop permissions (DEC-24), automatic linked Finance entries for costs (DEC-25), and a starter crop catalog that farms can add to (DEC-26). All three were chosen by the product owner on 2026-11-21.

**Work completed (backend)**
- New `crops` app:
  - `CropType`: 33 seeded catalog crops plus farm-private additions.
  - `PlantingCycle`: plot, crop, variety, season A/B/C + year, dates, status.
  - `CropInput`: quantity and unit; its cost goes to Finance.
  - `Harvest`: repeated harvests, units never summed together.
- **Finance link** (`crops/finance.py`): an input with a cost owns exactly one linked expense. Editing the input updates it; removing the cost or deleting the input voids it. All changes are audit-logged.
- **`FinancialTransaction`** gained `planting_cycle` and `source`:
  - Sales and other costs can be linked to a cycle; the plot is filled in from the cycle.
  - Entries posted from an input can't be edited or voided in Finance (400).
- **Endpoints** under `/farms/{id}/`:
  - `crop-types/`
  - `planting-cycles/`, plus nested `inputs/` and `harvests/`
  - `crop-summary/`
  - filters on planting cycles, and a `planting_cycle` filter on transactions
- **Figures** (`crops/summaries.py`): per-cycle recorded cost, income and profit, computed with subqueries so joins can't multiply rows. Harvest totals per unit. A season summary with harvest by crop.
- **Dashboard:** new `crops` block (total cycles, growing cycles, harvests in the last 30 days).
- **Refactor (no behavior change):** the farm-scoped view base and query-parameter helpers moved to `farms/scoped.py`. The farm test fixtures moved to the root `conftest.py`.

**Work completed (frontend)**
- **Crops section** (crop and mixed farms):
  - cycle list with status tabs, harvest totals and recorded money
  - start/edit cycle form: crops grouped by category, season and year, a "needs a plot first" state
  - cycle detail: status change, recorded money with an explanation of what it covers, and "Record a sale / another cost" links prefilled for Finance
  - harvests and inputs, each with its own list and form; workers see no cost field
  - farm crop list management
  - season summary with a per-cycle table
- **Finance:**
  - optional planting cycle on entries (preselected when opened from a cycle; the plot is then taken from the cycle)
  - linked entries show "From a crop input" and are locked, with a link to the cycle
- **Dashboard:** growing crops on the Plots card, a "Start a planting cycle" checklist step and quick action.

**Checks executed (actual results, 2026-11-21)**
| Check | Result |
|---|---|
| `ruff format --check .` / `ruff check .` | 73 files formatted / All checks passed |
| `manage.py check`, `makemigrations --check --dry-run`, OpenAPI `--validate --fail-on-warn` | No issues / No changes / Valid |
| Migration check on a scratch database | Forward, back to `farms.0002` / `crops zero`, and forward again: OK; catalog re-seeded (33). Scratch database dropped |
| `pytest` (PostgreSQL, DEBUG on and off) | **224 passed** (47 new). Covers catalog/farm crop types, cycle validation, cross-farm plot/crop/cycle ids, plot lock, delete rules, the input→Finance posting lifecycle (create, update, keep, void, re-add, delete), locked linked entries, the worker matrix, repeated harvests in separate units, exact recorded profit (voided and unlinked entries excluded), season summary, 404 for non-members on every crop endpoint and method, and dashboard counts |
| `npm run check` | All pass; **76 tests** (10 new); build OK (largest chunk 289 kB) |
| End-to-end API script through the Vite proxy against real PostgreSQL | **35/35 passed.** Acceptance: field + cycle, costs, harvest and sale give a transparent recorded profit (352,499.50, then 382,500.00 after an input was deleted). No duplicate entries on edit. Farm finance totals are consistent. Records persist across a new session. Outsider 404s, the worker matrix, and dashboard counts |
| Headless Chrome (desktop 1280 px, mobile 390 px) | **10/10 passed.** Start a cycle and record a harvest through the forms; cycle money, season summary, linked entries in Finance; no mobile page overflow (the summary table scrolls inside its box); worker sees no money. The first run's 2 failures were script issues (non-breaking space in "RWF 37,500", year field not cleared), fixed in the script |

**Known limitations / caveats**
- **Crop and unit lists:** the catalog and units are code/seed lists and need agronomist review. "Bag" sizes vary and are not converted. Units are never converted (kg and tonne are shown separately).
- **Linking to cycles:** labour or other farm activities are not linked to cycles (record such costs in Finance with the cycle). Harvests are not linked to sales or stock (marketplace/stock is Phase 4/5).
- **Profit is an estimate:** it covers recorded, cycle-linked entries only, and the UI says so.
- **Cycles:** no per-cycle planted area (the plot's area applies) and no multi-plot cycles.
- **Workers** see harvest quantities but no money, by design.
- **Local dev data:** the E2E/UI runs left "E2E Crops Farm …" (with extra Beans cycles from repeated UI runs) and "E2E Outsider Crops …" in the local database.

**Next step:** after review/merge of 3a, **Phase 3b — livestock register** (species catalog, individual animals such as Cow #015, batches with a movement ledger so counts are never double-counted, purchase/sale postings to Finance using DEC-25).

### Phase 3b — Livestock register (2026-11-21)
**Git commit:** "Phase 3b: livestock register" on branch `phase-3b-livestock`, pushed with the user's approval and opened as a pull request against `main` for review (not merged).

**Decisions applied:** livestock permissions (DEC-27), the counting model with a movement ledger (DEC-28), and a starter species catalog plus farm species (DEC-29). Prices post to Finance as linked entries, as in DEC-25.

**Work completed (backend)**
- **New `livestock` app:**
  - `Species`: 9 seeded, plus farm-private species.
  - `Animal`: tag unique per farm, sex, birth date with an "estimated" flag, mother (same farm, same species, female), status.
  - `AnimalBatch`: name unique per farm, purpose, start date.
  - `LivestockMovement`: the ledger. Signed `count_change` with database constraints for sign/type, a single target, ±1 for animals, and one arrival / at most one departure per animal.
- **`livestock/services.py`:**
  - batch counts = sum of movements; every change locks the batch row and refuses to go below zero
  - departures set the animal's status, and removing one brings the animal back
  - purchase and sale prices create, update or void exactly one linked Finance entry
  - deletes are allowed only for records entered by mistake (nothing besides the arrival)
- **Endpoints** under `/farms/{id}/`: `species/`, `animals/` (+ `movements/`), `batches/` (+ `movements/`), `livestock-summary/`. Non-members get 404, record ids are looked up inside the farm, and workers have the DEC-27 rights.
- **Finance:** new expense category "Animal purchase" and source `livestock`. Transactions expose `origin` (planting cycle, animal or batch) so the UI links back to the record that posted the entry. Linked entries stay locked in Finance.
- **Dashboard:** `livestock` block (head count, animals, active batches, by species).

**Work completed (frontend)**
- **Livestock section** (livestock and mixed farms):
  - overview with head count per species and Individual / Batches tabs (status filter and search)
  - animal form (species grouped by usual tracking, tag, breed, sex, birth date + estimate, mother picker, arrival with purchase price)
  - animal detail: facts, age, arrival/departure history, "Record a departure" form, undo
  - batch form (first arrival, count, price) and batch detail: derived count, movement form with correction direction, history with removal (the first arrival can't be removed)
  - workers only see "born" and "died" options and no prices
- **Finance:** "From livestock" links to the animal or batch.
- **Dashboard:** Animals card (per species), a "Register your animals" checklist step, and quick actions.

**Checks executed (actual results, 2026-11-21)**
| Check | Result |
|---|---|
| `ruff format --check .` / `ruff check .` | 86 files formatted / All checks passed |
| `manage.py check`, `makemigrations --check`, OpenAPI `--validate --fail-on-warn` | No issues / No changes / Valid |
| Migration check on a scratch database | Forward, back (`livestock zero`, `farms 0003`), forward again: OK; species re-seeded (9). Scratch database dropped |
| `pytest` (PostgreSQL, DEBUG on and off) | **266 passed** (42 new) |
| Concurrency test | Two threads record 6 deaths each on a batch of 10 at the same time: exactly one succeeds and the count is 4. With the row lock disabled, the same test **failed 3/3**, so it really detects the race |
| `npm run check` | All pass; **85 tests** (9 new); build OK (largest chunk 294 kB) |
| End-to-end API script against real PostgreSQL | **30/30 passed.** Covers: Cow #015 bought (one linked expense, locked in Finance), a calf with its mother; a poultry batch of 200 → 145 after deaths and a sale, a death of 500 refused; worker rights; sale, undo and status; per-species summary 145 with no double counting; farm finance totals exclude a voided sale; persistence across sessions; outsider 404s; a mother from another farm refused |
| Headless Chrome (desktop 1280 px, mobile 390 px) | **11/11 passed.** Register a goat and record its death through the forms; batch death through the form (143 → 140); Finance links; dashboard per species; no mobile overflow; worker sees no price and only "Died". The first runs failed because of my script (a duplicate tag on rerun, a selector run before render), which was fixed. The screenshots showed two UI issues, fixed: "Remove" offered on a batch's first arrival, and duplicate headings |

**Known limitations / caveats**
- **No transfers between batches** or from a batch to an individual record. Use a departure from one and an arrival to the other.
- **Animal–batch overlap:** an animal registered individually and also counted in a batch would be counted twice. The UI and docs explain that each animal belongs to one or the other; this isn't checked automatically.
- **Movement editing:** the count of an animal movement is always 1, and the type of a recorded movement can't be changed (remove it and record again).
- **Lists:** species and breeds are free-text or seed lists and need veterinary/extension review.
- **Not yet built:** health, vaccination, feeding, breeding, production and reminders come in **Phase 3c**.
- **Local dev data:** the E2E/UI runs left "E2E Livestock Farm …" (with a goat added on each UI run) and "E2E Outsider Livestock …".

**Next step:** after review/merge of 3b, **Phase 3c — animal care and reminders**: health events, vaccinations with next-due dates, feeding (quantity and cost → Finance), breeding and births, production (milk, eggs), and an upcoming-care list on the dashboard and calendar.

### Phase 3c — Animal care and reminders (2026-11-21)
**Git commit:** "Phase 3c: animal care and reminders" on branch `phase-3c-care`, pushed with the user's approval and opened as a pull request against `main` for review (not merged). This completes Phase 3.

**Decisions applied:** care permissions (DEC-30), the care model (DEC-31), and reminders derived from saved due dates (DEC-32). Health and feed costs post to Finance as in DEC-25.

**Work completed (backend)**
- **`livestock` migration `0003_animal_care`:**
  - `HealthRecord`: kinds include vaccination; optional next due date and cost.
  - `FeedingRecord`: quantity, unit and cost.
  - `ProductionRecord`: units fixed per product.
  - `BreedingRecord`: female animals only; sire, expected birth, outcome.
  - All share a `CareRecord` base with "exactly one of animal/batch" constraints.
- **`0004_seed_gestation`:** typical gestation lengths for 5 catalog species.
- **`livestock/care.py`:**
  - a record's date must fall while the animal/batch was on the farm
  - costs → one linked Finance entry (veterinary/feed) through the shared `sync_linked_entry`, which the movement prices now also use
  - reminders derived per request; a follow-up resolves earlier ones automatically, and any member can dismiss one
  - care totals per unit (never mixed) and costs for owners/managers
- **Endpoints:** health, feeding, production and breeding records (list, create, detail, update, delete; with filters), `resolve-reminder`, `care-reminders`, `care-summary`. Membership is checked first and ids are looked up inside the farm.
- **Dashboard:** `care` block (reminders up to the end of the 7-day window, overdue/due counts, production in the last 7 days).
- **Rules:** animals/batches with care records can't be deleted. Finance `origin` now also links health and feed costs back to their animal or batch.

**Work completed (frontend)**
- **Care section** on every animal and batch page:
  - 30-day totals (production per unit, feed given, care costs for owners/managers)
  - Health / Feeding / Production / Breeding (females only) tabs, each with a list and a form
  - production units limited to what suits the product
  - breeding outcome form; workers have no cost fields
- **"Upcoming care"** on the Livestock page (30 days), with dismiss.
- **Dashboard:** overdue care in "Needs attention", due care on its day in the week view, and the last 7 days' production on the Animals card.

**Checks executed (actual results, 2026-11-21)**
| Check | Result |
|---|---|
| `ruff format --check .` / `ruff check .` | 90 files formatted / All checks passed |
| `manage.py check`, `makemigrations --check`, OpenAPI `--validate --fail-on-warn` | No issues / No changes / Valid |
| Migration check on a scratch database | Forward, back (`livestock 0002`, `farms 0004`), forward again: OK; gestation re-seeded for 5 species. Scratch database dropped |
| `pytest` (PostgreSQL, DEBUG on and off) | **296 passed** (30 new). Covers: reminder lifecycle (create, window, overdue, follow-up resolves, dismiss, departed animals hidden); validation (dates on farm, due after date, one target, product units, breeding sex/species); cost lifecycle; worker matrix; eggs and feed totals per unit with costs; 404 for non-members and foreign ids |
| `npm run check` | All pass; **91 tests** (6 new); build OK (largest chunk 298 kB) |
| End-to-end API script against real PostgreSQL | **27/27 passed.** Acceptance: Cow #015 vaccination → next-due reminder (API and dashboard), resolved by the follow-up; vet cost linked and locked; expected birth = date + 283 days; flock 197 with 332 eggs and 2 bags of feed costing 56,500.50; farm expense total consistent; worker rights; persistence; outsider 404s. The first run had 1 failure caused by my script (it compared totals to a snapshot taken before the worker's record) |
| Headless Chrome (desktop 1280 px, mobile 390 px) | **8/8 passed**: deworming recorded through the form appears in Upcoming care and on the dashboard calendar; batch totals per unit and feed costs; egg production through the form; no mobile overflow; worker sees no costs |

**Phase 3 acceptance (tasks/phase-03-crops-livestock.md), as verified against the running stack**
- **Field/planting cycle, costs, harvest, transparent recorded profit:** 3a E2E (profit 352,499.50, then 382,500.00 after an input deletion).
- **Cow #015, vaccination, next-due reminder:** 3b and 3c E2E.
- **Poultry batch, egg production, non-duplicated flock count and feed costs:** 3b and 3c E2E (count 197, 332 eggs, feed 56,500.50).
- **Records farm-scoped and persistent after reload:** checked in each step's E2E script (outsider 404s; new-session reads).

**Known limitations / caveats**
- **Reminders** are on-screen only: no SMS, email or push (not approved, DEC-08). No recurring vaccination schedules. Each record has one next-due date.
- **Medicine stock and withdrawal periods** are not tracked. Health records are farm notes, not veterinary prescriptions.
- **Breeding** is for individual female animals; batch breeding (e.g. rabbits) is recorded as batch births. An outcome doesn't create offspring automatically: register them as animals (with the mother) or as a batch birth.
- **Units are never converted** (eggs vs trays, kg vs bags). Egg or milk sales are recorded in Finance by hand (not linked to production).
- **Lists:** gestation lengths, health kinds and units need veterinary/extension review.
- **Local dev data:** "E2E Care Farm …" farms in the local database.

**Next phase:** `tasks/phase-04-marketplace.md` (seller/supplier profiles, listings, public search, inquiries), after review and merge of 3c. Before it, answer decisions.md questions 3 (seller verification) and 4 (inquiry only vs negotiation vs checkout).

### Phase 4 — Marketplace and supplier discovery (2026-11-21)
**Git commit:** "Phase 4: marketplace and supplier discovery" on branch `phase-4-marketplace`, pushed with the user's approval and opened as a pull request against `main` for review (not merged). This completes the MVP (Phases 0–4).

**Decisions applied:**
- **Product owner's choices (2026-11-21):** an admin-review badge only (DEC-33); no public contact details, so buyers reach sellers through inquiries (DEC-34); and Pillow with photo metadata stripping (DEC-35).
- **From the task brief:** inquiry only, with no checkout (DEC-05, DEC-37).
- **Also new:** abuse limits (DEC-36) and public location reference data (DEC-38).

**Work completed (backend)**
- **New `marketplace` app:**
  - `SellerProfile`: one shop per user, review status, suspension.
  - `Listing`: categories limited by the shop type, quantity and unit, price per unit in RWF, district, draft/published/closed, an optional private link to the seller's own cycle, batch or animal.
  - `ListingPhoto`: re-encoded JPEG, random name, no metadata (`photos.py`).
  - `Inquiry` and `InquiryMessage`: participants only, one open inquiry per buyer and listing, read tracking.
- **Public endpoints:** search with filters (words, category group, province, district, seller, price range, ordering), listing detail and seller page, all as explicit public projections.
- **Signed-in endpoints:** own shop, listings (other users get 404), photos (≤ 5, ≤ 5 MB), listing sources (owner/manager farms only), inquiries (start, list, read, reply, close), unread counts.
- **Rules:**
  - a confirmed email is required to sell and to send inquiries
  - scoped rate limits on writes
  - email notifications contain no message content
  - the admin can mark a shop reviewed or suspend it; inquiries are not visible in the admin
- **Other changes:**
  - **Pillow 13.0.0** added to `requirements.txt` (the only new dependency).
  - `MEDIA_ROOT`/`MEDIA_URL` added, with photos served by Django in DEBUG only.
  - `/locations/` is now public.

**Work completed (frontend)**
- **Public pages:** Marketplace (`/market`) with search, filters, sorting and paging; listing page with photo gallery, seller card and the "Ask the seller" form (a sign-in prompt for visitors, a note on your own listing, a confirm-email prompt, and a link to an inquiry already open); seller page.
- **Selling** (`/market/selling`): create or edit the shop, see your listings with status and inquiry counts. Listing form: categories filtered by shop type, a private "From your farm records" link, publish / save draft / close / delete, and a photo manager with client-side type and size checks.
- **Inquiries:** Buying/Selling tabs with unread markers, and a conversation page with reply and close. Every marketplace page states that AgriLink handles no payments or delivery and records no sales.
- **Navigation:** Marketplace and Inquiries links with an unread badge; the home page now describes what exists (the old "not built yet" text was outdated) and links to the marketplace.
- **Fix:** screen-reader text for unread badges and the checklist status was read without a space ("1unread"). Found by a test and fixed in four places.
- **Fix:** quantities use singular/plural units ("40 crates", "1 crate").

**Checks executed (actual results, 2026-11-21)**
| Check | Result |
|---|---|
| `ruff format --check .` / `ruff check .` | 101 files formatted / All checks passed |
| `manage.py check`, `makemigrations --check`, OpenAPI `--validate --fail-on-warn` | No issues / No changes / Valid |
| `manage.py check --deploy` (DEBUG off) | Same 2 HTTPS warnings as before (W004, W008), env-configurable |
| Migration check on a scratch database | `marketplace` forward, back to zero, forward: OK. Scratch database dropped |
| `pytest` (PostgreSQL, DEBUG on and off) | **325 passed** (29 new). Covers: confirmed-email gate; unique shop names; public pages without personal data; suspension; publish/draft/close visibility; validation; category vs shop type; other users get 404 on listings and photos; search filters and ordering; private farm-record link (own farms only, never public, record untouched); delete rules; a photo carrying EXIF GPS stored without any metadata; non-images, GIF and > 5 MB refused; 5-photo limit; the full inquiry flow with an email without message content, unread counts, buyer shown only as "First L.", 404 for third parties, close and reopen; inquiry rules; rate limit (429); public vs signed-in endpoints; review badge admin-only. One real bug was caught by a database constraint and fixed: creating a listing directly as published didn't set `published_at` |
| `npm run check` | All pass; **101 tests** (10 new); build OK (largest chunk 309 kB) |
| End-to-end API script through the Vite proxy against real PostgreSQL | **24/24 passed.** Acceptance: a farmer creates a shop and publishes a listing linked to a planting cycle; uploads a 2400 px photo with GPS EXIF, which is served at 1600 px with no EXIF and a random name; an anonymous visitor finds it by search and filters; the public listing and shop contain no source, farm, email or owner name; a buyer sends an inquiry (a second one is refused); the seller sees it as unread with the buyer's first name only, replies, and the buyer sees the reply; an outsider gets 404 on the thread, reply and close, and can't edit the listing; closing the inquiry changes nothing on the listing; closing the listing hides it. The console showed the "New inquiry" and "New reply" emails sent to the right people, without the message text |
| Headless Chrome (desktop 1280 px, mobile 390 px; puppeteer in `/tmp`, with the user's approval) | **12/12 passed.** Seller listing with a photo on the Selling page; a visitor searches and opens the listing (price per unit, disclaimer, sign-in prompt, no contact details, photo loads through the `/media` proxy); no mobile overflow on the catalog, listing and conversation pages; the buyer sends an inquiry through the form; the seller sees the unread badge and "Needs your reply", no buyer email, and replies through the UI; the buyer sees "Seller replied". No console or page errors. The screenshots showed one wording bug, now fixed: "40 crate available" / "wants 5 crate" now use plural units. The first run's one failure was my script (it waited for the inquiry form on a signed-out page) |

**MVP completeness (Phases 0–4, against requirements.md "M" items)**
- **Done:**
  - accounts and multiple roles; farms and memberships; plots; activities; income and expenses; crop cycles, inputs, harvests and recorded profit
  - livestock: individual animals and batches with a movement ledger; health and vaccinations with reminders; feeding; breeding; production
  - dashboard with calendar and reminders
  - marketplace: listings with photos, public search, seller/supplier shops, private inquiries; input listings for suppliers
- **Partial:**
  - Kinyarwanda: scaffolding only; strings need native speakers.
  - Notifications: in-app unread counts and email only.
  - Seller verification: an admin badge, with no procedure defined yet.
- **Not in MVP by design:** orders, quotations, payments, delivery, SMS, AI, ratings/moderation queue (Phase 5+ or "Later").

**Remaining risks / caveats**
- **Abuse and moderation:** there's no reporting or moderation queue, and no spam filtering of message text. The rate limits use Django's cache (local-memory by default), so they apply per process; production needs a shared cache. Inquiries can't be read by support staff by design; an audited access path is needed before launch.
- **Photos:** stored on local disk and served by Django only in development. Production storage (object storage or a web server), virus scanning and backups are needed (Phase 7).
- **Search:** simple `icontains` matching (no ranking, no Kinyarwanda spelling variants). Fine for MVP volumes.
- **Prices:** the listing price is an asking price per unit with no currency other than RWF. Quantities aren't reserved or reduced by inquiries, so a closed inquiry is not a sale (DEC-37).
- **Personal data:** the policy question (question 10) is still open. Buyer first name + initial and shop details are the only personal data shown to others.
- **Local dev data:** the E2E and UI runs left a shop "E2E Fresh Farm …" with test listings (including "Hass avocados …") and photos in `backend/media/`, plus a test inquiry conversation.

**Next phase:** `tasks/phase-05-commerce.md` (quotations, orders, stock), after review and merge of Phase 4, and after the open questions above (moderation, verification procedure, personal-data policy) are discussed with stakeholders.

### Phase 5 — Offers, orders and listing stock (2026-11-23)
**Git state:** branch `phase-5-commerce` from the updated `main` (Phase 4 PR #6 merged). Not committed, pushed or merged yet; waiting for review.

**Decisions applied (product owner's choices, 2026-11-23, asked before any migration as the task file requires):**
- Negotiation is offer → accept, from either side (DEC-39).
- Order states: confirmed → fulfilled → completed, or cancelled; plus a "paid offline" flag the seller sets (DEC-40).
- Each listing has a stock ledger: accepting an offer reserves stock and cancelling releases it (DEC-41).
- Finance posting is opt-in: each side picks one of their own farms (DEC-42). This gives a working answer to question 6.

**Work completed (backend)**
- New app `apps/commerce` with the models `Offer`, `Order`, `OrderEvent` and `StockMovement`. Each has DB constraints for its valid states, and the ledger can't go below zero and reserves/releases at most once per order. Admin views are read-only.
- **Locking and idempotency:** every change locks its rows (`select_for_update`). Repeating a change that already happened returns 200 and creates nothing. A change the state doesn't allow returns 409, and the wrong side gets 403. Non-participants get 404 on every endpoint.
- **Stock:** new listings get an opening movement; editing the quantity records an adjustment; sellers can add restocks and adjustments. `Listing.quantity` now means "available" (≥ 0; "Sold out" at 0). The `reconcile_listing_stock` command reports mismatches. Data migration `commerce.0002` gives existing listings an opening movement.
- **Finance:** completed orders post on request as linked entries with `source = marketplace`, with categories mapped from the listing category. Entries can't be edited in Finance, link back to the order, and can be removed (voided) and re-posted to another farm. Each side sees only its own entry.
- **Notifications:** offers and acceptances count as inquiry activity (unread). `/marketplace/notifications/` adds `orders` counts. Emails go out for new, accepted and declined offers and for order hand-over, completion and cancellation; like Phase 4 emails, they contain no prices or terms.
- **Other changes:** a new `orders` rate limit of 60/hour; closing an inquiry withdraws its pending offer.
- **Concurrency fix:** the listing PATCH now locks the listing, so saving other fields can't overwrite a reservation made at the same moment.
- **Test infrastructure:** the existing livestock concurrency test now uses `serialized_rollback`, because the new transaction tests flush seeded data before it runs.

**Work completed (frontend)**
- **Conversation page:** an Offers panel showing the history with statuses, accept (with a confirm showing the total), decline and withdraw. The offer and counter-offer form checks the available stock, shows a live total, and has an optional terms field.
- **Orders** (`/market/orders`, `/market/orders/:id`):
  - Buying/Selling tabs with "needs your action" markers, and a nav link with a badge.
  - The detail page shows the agreed terms, the next step for this side, and the actions the API allows. Cancelling requires a reason. Paid-offline can be set or removed, and the history is listed.
  - A "Farm finance" section offers only farms where the user is owner or manager.
- **Listing edit page:** a Stock panel with the ledger (links to orders) and a restock/adjustment form.
- **Two stale-value bugs fixed in the listing form:**
  - It sent `quantity` on every save, so a title-only change would have undone a reservation. It now sends `quantity` only when the seller changes it.
  - It kept the old quantity after a restock. It now reloads when the stock changes.
- **Finance page:** marketplace entries say "From a marketplace order" and link to the order. Texts that said inquiries record no sales were updated.

**Checks executed (actual results, 2026-11-23)**
| Check | Result |
|---|---|
| `ruff format --check .` / `ruff check .` | 116 files formatted / All checks passed |
| `manage.py check`, `makemigrations --check`, OpenAPI `--validate --fail-on-warn` | No issues / No changes / Valid |
| `manage.py check --deploy` (DEBUG off) | Same 2 HTTPS warnings as before (W004, W008) |
| Migrations on a scratch database | A listing created before Phase 5 got its opening movement. Forward → back to before Phase 5 → forward: OK, and reconcile reports no mismatch. Scratch database dropped |
| `pytest` (PostgreSQL, DEBUG on and off) | **343 passed** (18 new: 14 API, 4 threaded concurrency). Covers: opening and adjustment movements; restock/adjustment rules and no going negative; reconcile detecting a mismatch; offer, counter and accept with one order and correct totals; repeated accept; email without terms; offer rules (stock, values, sides, 404 for strangers); closing an inquiry withdraws its offer; low stock or a closed listing blocks accepting; order lifecycle, privacy and wrong-side/wrong-order 403/409; cancel releases stock exactly once and is refused while paid; listings with orders can't be deleted; finance (not before completion, 404/403 farm rules, idempotent, other farm 409, buyer expense category, origin link, locked in Finance, remove and re-post); input purchase → "fertilizer" expense. Concurrency: 2 accepts for 60 + 60 of 100 kg → one succeeds; 3 parallel accepts → one order; 3 parallel cancels → one release; 3 parallel finance posts → one entry |
| `npm run check` | All pass; **109 tests** (8 new); build OK (largest chunk 317 kB) |
| End-to-end HTTP script against `runserver` + real PostgreSQL (sessions, CSRF) | **27/27 passed** after one fix. Flow: publish 100 kg; inquiry; buyer offers, seller counters; anonymous and self-accept refused; **3 parallel accepts → one order**, stock 30 kg; an offer above stock is refused; the seller sees "Buyer F."; wrong-side and wrong-order actions are refused; paid → handed over → no cancel → completed; posting to someone else's farm → 404; **3 parallel finance posts → one income entry** of 27,300 RWF linked to the order and locked in Finance; a second order is cancelled and its stock released; the ledger matches; an outsider can't read the stock. Six kinds of notification email were sent, none with prices or terms. **Bug the script found and I fixed:** parallel accepts all answered `201 Created` (the data was right, the status code wasn't), because the view checked for an existing order before taking the lock. The service now reports "created" from under the lock, and a test covers it |
| Browser check | **Not run this phase.** The UI is covered by the Vitest/Testing Library tests above; no headless-browser pass or screenshots |

**Phase 5 acceptance (tasks/phase-05-commerce.md)**
- *Order changes have explicit valid transitions:* yes. Service rules, DB constraints, 409 for invalid changes, and an `OrderEvent` per change.
- *Inventory cannot silently go negative:* yes. Row locks and a `balance_after ≥ 0` constraint; overselling is refused with a 400, tested with threads.
- *Repeated requests cannot double-post finance:* yes. One-to-one links, a row lock, and idempotent repeats, tested with threads and over HTTP.

**Remaining risks / caveats**
- **No returns or disputes after hand-over.** If a buyer never confirms receipt, the order stays "handed over" and the seller can't complete it alone (no auto-completion). Needs a stakeholder rule.
- **Payment is only a flag.** "Paid offline" is the seller's own note; AgriLink verifies nothing. A paid order must be unmarked before it can be cancelled, which relies on an offline refund.
- **Stock edits:** a seller who types a new quantity sets it as the available amount at save time. Concurrent orders are locked correctly, but the seller decides from what the page showed.
- **Limits:** orders never change farm records (e.g. selling from a linked batch doesn't record a livestock sale), and there's one listing per order (no carts).
- **Not yet available:** the finance posting date is the completion date and can't be changed, and there's no moderation queue (as in Phase 4).
- **Local dev data:** the E2E run created users `e2e-seller-p5@example.com` / `e2e-buyer-p5@example.com`, the shop "E2E Phase5 Shop", the listing "E2E P5 maize", two orders and one marketplace income entry in that seller's farm.

**Next phase:** `tasks/phase-06-expansion.md` (transport requests, community knowledge, moderation), after review and merge of Phase 5. Its prerequisite is stakeholder acceptance of the logistics/community requirements, so the scope questions in that file come first.

### Phase 6a — Transport (2026-11-23)
**Git state:** branch `phase-6-expansion` from the updated `main` (Phase 5 PR #7 merged). Not committed or pushed yet; waiting for review.

**Decisions applied (product owner's choices, 2026-11-23, asked before any migration as the task file requires):**
- Phase 6 is split: 6a transport now, 6b community/knowledge after it (DEC-43).
- Providers have public profiles without contact details (DEC-44).
- Requests follow request → quote → accept, then the provider records pickup and delivery; there is no GPS (DEC-45).
- Delivered jobs can be posted to farm finance on request (DEC-46).
- The community model for 6b is recorded as DEC-47 (experts approved by admins, user reports, staff moderation).

**Work completed (backend)**
- New app `apps/transport` with `TransportProvider`, `TransportRequest` and `TransportEvent`, DB constraints for each state, and an admin with the review badge and suspension. Requests are read-only in the admin.
- **Rules:** row locks on every change; same-state repeats return 200; invalid transitions return 409, the wrong side 403, and non-parties 404.
  - A request needs the provider to serve the pickup or drop-off district, a date that isn't in the past, and, if linked, one of the requester's own non-cancelled orders. The provider never sees that order.
  - The provider sees the requester as "First L.".
- **Finance:** `source = transport`. The requester's side posts a "Transport" expense and the provider's side "Services provided" income. Entries are locked in Finance and link back to the request.
- **Other:** `/transport/notifications/` counts; emails without prices or addresses; the `orders` rate limit applies to request actions.

**Work completed (frontend)**
- **Directory** (`/transport`): filters by province/district and vehicle, and a public provider page with a request form (district pickers, private details, date, load, optional link to one of your orders).
- **My transport profile:** a district checklist grouped by province, vehicle types, max load, a "taking requests" switch, and the review/suspension state.
- **Requests and jobs:** tabs with "needs your action" markers and a nav badge.
  - The detail page shows the next step for each side, plus forms for quote/re-quote, accept, pickup and delivery (with confirms) and decline/cancel (reason required).
  - Farm finance offers only owned/managed farms, and the page shows the request history.
- **Wording:** every transport page states that statuses are what the provider records, with no GPS or live tracking. Finance entries say "From a transport job" and link to the request.

**Checks executed (actual results, 2026-11-23)**
| Check | Result |
|---|---|
| `ruff format --check .` / `ruff check .` | 127 files formatted / All checks passed |
| `makemigrations --check`, OpenAPI `--validate --fail-on-warn` | No changes / Valid, after renaming a serializer that clashed with `farms.FarmSerializer` in the schema |
| Migrations on a scratch database | Forward → back (`transport` zero, `farms` 0006) → forward: OK. Scratch database dropped |
| `pytest` (PostgreSQL) | **354 passed** (11 new: 9 API, 2 threaded). Covers: profile validation, including the unique name and confirmed email; the public projection without contact data, and the filters (district, vehicle, multi-word search); suspension; request rules (not served, past date, empty load, own profile, one served end is enough, not taking requests); the full lifecycle with the wrong side/wrong order refused and re-quote/repeat handling; an email without the price; no GPS fields; decline and cancel rules, including the provider cancelling a scheduled job; linking only your own order and hiding it from the provider; finance (404/403 farm rules, idempotent, another farm 409, origin link, locked in Finance, remove). Threads: cancel vs pickup at the same time → exactly one wins; 3 parallel finance posts → one entry |
| `npm run check` | All pass; **115 tests** (6 new); build OK (largest chunk 325 kB) |
| End-to-end HTTP against `runserver` + PostgreSQL | **Run 1, 12/12:** profile, public page without personal data, directory filter, request, anonymous refused, the requester can't quote, quote → accept, **cancel vs pickup race over HTTP → exactly one 200 and one 409** (cancel won), pickup after cancel refused. **Run 2, 12/12** (a deterministic pickup so the rest of the path runs): pickup → delivered → **3 parallel finance posts → one "transport" expense of 18,000 RWF linked to the request**. The emails (request, quote, accepted, picked up, delivered, cancelled) contain no price, address or load |
| Browser check | Not run; the UI is covered by the Vitest tests above |

**Phase 6a acceptance (the transport part of tasks/phase-06-expansion.md)**
- *Farmers can request listed services:* yes.
- *Providers manage their requests:* yes, with quote, decline, pickup and delivery.
- *Scheduling is distinguished from tracking, with no implied GPS:* yes. There are no location fields, and the wording says so on every page.
- *Authorized endpoints and abuse/permission tests:* yes. Rate limits, a confirmed email, 404 for non-parties and 403 for the wrong side.

**Remaining risks / caveats**
- **No ratings or disputes.** If a provider never records the delivery, the request stays "picked up". The moderation and reporting workflow arrives in 6b and doesn't cover transport yet.
- **Coverage is by district only:** no route planning, distance or price-per-km.
- **Quotes are a single price.** Payment is offline, and there's no "paid" flag for transport (unlike orders).
- **Directory search** uses simple `icontains` matching.
- **Local dev data:** the E2E runs made `e2e-seller-p5@example.com` a transport provider ("E2E P6 Movers") and created two requests (one cancelled, one delivered), plus one transport expense in the buyer's farm.

**Next:** Phase 6b, the community knowledge (articles, questions and answers, reports, moderation; DEC-47), after review and merge of 6a.

### Phase 6b — Community knowledge and moderation (2026-11-23)
**Git state:** branch `phase-6b-community` from the updated `main` (Phase 6a PR #8 merged). Not committed or pushed yet; waiting for review.

**Decisions applied:**
- **Product owner's choice (DEC-47):** experts approved by admins write articles; any user asks, answers and reports; staff moderate.
- **Documented defaults, chosen because they're small and easy to change:** the content model and privacy (DEC-48), the report and moderation rules (DEC-49), and the Kinyarwanda review step (DEC-50).

**Work completed (backend)**
- New app `apps/community` with `ExpertProfile`, `Article`, `Question`, `Answer`, `Report` and `ModerationAction`, plus DB constraints (including one open report per user and item). The admin grants and revokes experts; content is read-only there.
- **Endpoints:** public reading with search, topic and language filters (and "unanswered"); expert article management; asking, answering and editing your own posts; reporting (idempotent, not on your own posts); and staff-only queue, actions and log. `/community/me/` reports the user's roles, so `/auth/me` is unchanged.
- **Moderation:** hiding requires a reason, closes open reports, and is logged. Restore and dismiss are logged too, and no-op repeats write nothing. Hidden content is 404 publicly and can't be answered or edited.
- **Other:**
  - Kinyarwanda review is reset by any text edit.
  - An email goes to the asker on a new answer, without the answer text.
  - New `community` rate limit (30/hour).
  - Two OpenAPI warnings fixed: an enum name override, and declaring the article list as a list.

**Work completed (frontend)**
- **Community page** (`/community`): Questions/Articles tabs, search, topic and language filters, and links to Ask, My articles (experts) and Moderation (staff, with the open-report count also on the nav link).
- **Reading and posting:** question pages with answers (expert answers stand out); article pages; ask and answer forms (topics up to 3, language). Report forms appear on others' posts only.
- **Experts:** My articles with draft/publish/unpublish and the hidden state with its reason.
- **Moderators:** the moderation page with the queue (reports and notes), hide (reason required) and dismiss, a log with Restore, and "Mark Kinyarwanda reviewed" on Kinyarwanda articles.
- **Every page:** text is rendered as plain text (a test checks that `<script>` text is shown, not run), and every community page has the "not a diagnosis" note.

**Checks executed (actual results, 2026-11-23)**
| Check | Result |
|---|---|
| `ruff format --check .` / `ruff check .` | 137 files formatted / All checks passed |
| `makemigrations --check`, OpenAPI `--validate --fail-on-warn` | No changes / Valid |
| Migrations on a scratch database | Forward → `community` zero → forward: OK. Scratch database dropped |
| `pytest` (PostgreSQL) | **365 passed** (11 new). Covers: only active experts write (revoked → 403); article validation (topics 1–3 from the list, blank text, language); drafts hidden from the public; no email or full name; search, topic and language filters; another expert can't edit (404); ask/answer with the confirmed-email rule; an email to the asker without the text; the expert badge; editing own posts only; report rules (own post 400, repeat returns the same report, bad reason 400); staff-only queue and actions (403); hide needs a reason, closes reports, gives 404 publicly and blocks answers; idempotent hide; restore; log entries; dismiss logged once; a hidden article can't be edited and the author sees the reason; Kinyarwanda review only on Kinyarwanda articles, cleared by edits; `/community/me/` roles; unknown kinds 404 |
| `npm run check` | All pass; **122 tests** (7 new); build OK (largest chunk 333 kB) |
| End-to-end HTTP against `runserver` + PostgreSQL | **17/17 passed**: expert role; non-expert 403; Kinyarwanda article published and public as "Expert S." with the badge, without email; ask and an expert answer; **3 parallel reports by one user → one report (201 once, 200 twice)**; own-post report refused; non-staff queue 403; the moderator sees it in the queue; hide without a reason refused; hidden → 404, can't be answered; restore; Kinyarwanda review badge; the log shows review/restore/hide. The "New answer" email doesn't contain the answer text |
| Browser check | Not run; the UI is covered by the Vitest tests above |

**Phase 6 acceptance (tasks/phase-06-expansion.md), now complete with 6a**
- *Farmers can create and find discussions:* yes, with search, topics, language and unanswered questions.
- *Moderators can handle harmful content with auditable actions:* yes. A queue, hide/restore/dismiss with reasons, and an in-app log backed by `ModerationAction` rows.
- *Expert attribution:* yes, an admin-granted badge that never claims government certification.
- *Kinyarwanda content review:* yes, a moderator review flag that edits reset.
- *Permission and abuse tests:* yes, with rate limits, confirmed email, staff-only moderation and idempotent reports.

**Remaining risks / caveats**
- **Moderation capacity:** staff are the only moderators, and there's no separate moderator role or per-region assignment. No spam filtering of text, and no automatic hiding after N reports. Hidden authors aren't notified by email; they see the reason only on their own articles.
- **Hidden questions and answers** can't be seen by their authors in the app (only articles show the hidden state).
- **Kinyarwanda:** the review needs native-speaker moderators, and the UI strings still have only scaffolding (question 2).
- **Formatting:** articles are plain text, with no images or links.
- **Local dev data:** the E2E run created `e2e-expert-p6@example.com` (an expert) and `e2e-moderator-p6@example.com` (a **staff user**, so it can also log in to the Django admin). It also made a Kinyarwanda article, a question with an answer, and a dismissed/hidden-then-restored report history. Remove the staff user before sharing the database.

**Next phase:** `tasks/phase-07-quality.md` (production readiness: security, performance, accessibility, backups, runbook), after review and merge of 6b.

### Phase 7 — Security, accessibility and deployment readiness (2026-11-23)
**Git state:** branch `phase-7-quality` from the updated `main` (Phase 6b PR #9 merged). Not committed or pushed yet; waiting for review. **Nothing was deployed**, and no real data or services were used.

**Decisions applied (product owner's choices, 2026-11-23):**
- A single server with Docker Compose (DEC-51).
- Photos on the server's disk with backups (DEC-52).
- CI on GitHub Actions (DEC-53).
- Generic SMTP for email (DEC-54).
- From the review: the rate-limit fix (DEC-55) and API docs in development only (DEC-56).

**Work completed**
- **Security review** (`docs/security-review.md`) with fixes:
  - **S1 (high):** a rate-limit bypass via forged `X-Forwarded-For` that made login throttling ineffective. Present since Phase 1; fixed with `NUM_PROXIES`.
  - S2/S3: a shared limit behind the proxy, and per-process counters (database cache in production).
  - S4: API docs hidden in production.
  - S5: JSON 500s.
  - S6: a configurable admin path.
  - S7: request timeouts in the frontend.
- **Automated route-by-route checks:**
  - `test_authorization_sweep.py`: anonymous access matches an explicit allowlist across all 112 routes and every method; non-members get 404 on every farm-scoped route and method; no 500s.
  - `test_query_scaling.py`: no N+1 queries on 17 list endpoints.
  - `test_production_settings.py`: throttle identity, the login-limit regression, JSON 500s, deploy checks.
- **Production configuration:**
  - Environment-driven settings (static/media roots, cache, proxies, HSTS options, log level, admin path).
  - Deploy checks `agrilink.W001`–`W005`.
  - Log format with an audit and security logger.
- **Deployment files:**
  - `backend/Dockerfile` (non-root, pip cache mount), `gunicorn.conf.py` (access log without query strings), `docker-entrypoint.sh` (migrate, cache table, collectstatic, `check --deploy`).
  - `deploy/web.Dockerfile`, `deploy/Caddyfile` (HTTPS, strict CSP, security headers, 8 MB body limit, sandboxed `/media/`, long-cached hashed assets, no URL access log), `deploy/docker-compose.prod.yml`, `deploy/.env.production.example` (and `.gitignore` updated so only the example is tracked).
  - `deploy/backup.sh` and `deploy/restore.sh`.
- **CI:** OpenAPI validation added, plus a new `deploy-config` job (shellcheck, compose config, both images built but not pushed, Caddyfile validation).
- **Frontend:** a 20 s request timeout (90 s for uploads) so stalled connections show "Try again".
- **Docs:** `docs/runbook.md`, `docs/privacy-checklist.md` (**qualified legal review required**), `docs/production-readiness.md` (launch checklist, measurements, risks, migration/rollback plan), `docs/security-review.md`; README and decisions updated.

**Checks executed (actual results, 2026-11-23)**
| Check | Result |
|---|---|
| `ruff format --check .` / `ruff check .` | 142 files formatted / All checks passed |
| `makemigrations --check`, OpenAPI `--validate --fail-on-warn` | No changes / Valid |
| `pytest` (PostgreSQL), DEBUG on and DEBUG off | **376 passed** both ways (11 new). With DEBUG off, the Phase 0 schema test first failed because the schema is now hidden (intended); the test now checks both cases |
| `check --deploy` | Default env: `agrilink.W001/W002/W003/W005` plus Django's HTTPS warnings, as intended. Full production-like env: only `security.W005`/`W021` (HSTS subdomains/preload, domain decisions) |
| `npm run check` | All pass; **124 tests** (2 new); build OK |
| Production images | Both built locally. The first API build timed out: the connection here was about 35 kB/s, and later Docker Hub DNS failed intermittently. It succeeded after adding a pip cache mount. API image 310 MB, web 84 MB |
| **Local trial of the production stack** (project `agrilink-trial`, `AGRILINK_DOMAIN=localhost`, ports 18080/18443, throwaway secrets) | **Two deployment bugs found and fixed:** (1) the backend's container health check called `127.0.0.1`, which Django rejected (not an allowed host; also an HTTPS redirect), so the stack never became healthy. It now sends the public host and `X-Forwarded-Proto`. (2) `email {$ACME_EMAIL:}` in the Caddyfile was invalid when empty, so Caddy didn't start; the email is now optional. **Results:** start-up migrations OK; health 200; app pages 200; schema/docs 404; private API 403; admin only at the configured path; admin static files served; HTTP→HTTPS redirect; CSP, X-Frame-Options, nosniff, Referrer and Permissions policies present; hashed assets `immutable` and compressed (333 → 104 kB) |
| HTTPS smoke test through Caddy | **9/9**: login refused without CSRF; login with CSRF; session cookie Secure + HttpOnly; create a farm; publish a listing; upload a photo and have Caddy serve it as `image/jpeg` with a sandbox CSP; a 9 MB upload refused by the proxy (413); **forged `X-Forwarded-For` behind Caddy still limited to 10 logins/min** |
| Logs | No passwords or session ids in backend logs; Gunicorn logs paths without query strings. Caddy's access log recorded full URLs, so I removed it, rebuilt, and confirmed the search word no longer appears |
| **Backup → change → restore** | `backup.sh`: dump verified with `pg_restore --list`, checksums written, files mode 600. After the backup, I created a farm and deleted a photo file; `restore.sh` (checksums OK, typed `RESTORE`) brought back the database (the extra farm gone) and the photo (served again with 200), and the stack was healthy afterwards |
| Migrations | All five data migrations are reversible; every migration was checked forward/back/forward in its phase |
| shellcheck | **Not run locally** (Docker Hub DNS failure while pulling the image); `sh -n`/`dash -n` syntax checks pass. CI's `deploy-config` job runs shellcheck |
| `pip-audit` / `npm audit` | **Not run** (needs network lookups; added as launch item B8) |
| Browser/mobile pass on Phases 5–6b pages, screen reader, axe | **Not run** (listed in production-readiness §3) |

**Acceptance (tasks/phase-07-quality.md)**
- *All stated checks executed, with results:* yes, as listed above, including the ones explicitly not run and why.
- *Zero known critical authorization defects:* yes. The sweep found none. The high-severity S1 (rate-limit bypass) is fixed and has a regression test.
- *Runbook and remaining-risk list ready for independent review:* yes. `docs/runbook.md`, `docs/production-readiness.md` §4, `docs/security-review.md` and `docs/privacy-checklist.md`.

**Not ready for real users yet:** launch blockers B1–B9 in `docs/production-readiness.md` (legal review, privacy notice and account deletion, server and hosting location, SMTP provider, Kinyarwanda translations, off-site backups, staff 2FA decision, dependency scan, the locations dataset).

**Local leftovers:** images `agrilink-api:local`, `agrilink-web:local`, and five Docker volumes `agrilink-trial_*` holding only throwaway trial data. Remove them with `docker volume rm agrilink-trial_caddy_config agrilink-trial_caddy_data agrilink-trial_media agrilink-trial_pgdata agrilink-trial_static` when no longer needed. The trial secrets were in the session scratchpad only.

**Next:** review and merge Phase 7. After that, the work is the launch blockers (mostly decisions outside the code) rather than a new phase.

### Launch readiness: dependency audit (B8) and accessibility (2026-11-23)
**Git state:** branch `readiness-b8-a11y` from `main` (Phase 7 PR #10 merged). Not committed, pushed or deployed; waiting for approval.

**Security (B8):** details in `docs/security-review.md` ("Dependency and image audit").
- **App dependencies: no known vulnerabilities.** pip-audit covered runtime, deploy and dev requirements plus the installed venv; `npm audit` covered all dependencies and production only. Nothing was upgraded without a reason: Django 5.2.19 is the latest LTS patch; PyYAML and two npm packages have advisory-free patch releases; Gunicorn 23.0.0 has no known CVEs but is four majors behind (flagged for review).
- **Container images (Trivy):**
  - `web`: from 6 CRITICAL + about 100 HIGH to **0 CRITICAL**, 1 HIGH fixable upstream only and 1 unfixed. Fixed by moving Caddy 2.10 → 2.11.9 and running `apk upgrade`.
  - `api`: the 5 HIGH Python findings were pip's own vendored libraries; removing pip from the runtime image cleared them. 53 Debian HIGH have no fix released yet. The `zlib1g` fix isn't verified locally because Debian's mirror answered 503 on 3 attempts.
  - That mirror failure exposed a weakness: `apt-get update` treated failed downloads as warnings and **silently skipped the security upgrade**. Builds now use `--error-on=any` and fail instead.

**Accessibility:** method and results in `docs/production-readiness.md` §3. Real Chrome + axe-core, 27 pages × desktop/mobile = 54 page views, plus keyboard walks (455 focus stops).
- **Found and fixed:**
  - A1 contrast of the green badges (4.31:1 → 5.35:1) and faded offers.
  - A2 links identified by colour only (64 link styles now always underlined).
  - A3 heading order on the marketplace.
  - A4 identical page titles everywhere.
  - A5 focus lost to `<body>` after navigation.
  - A6 failed submits not announced.
- **Already fine before the fixes:** no mobile overflow; one `<h1>` and `<main>` per page; skip link first on every page; every focus stop visibly focused; no JavaScript errors.
- **Bugs caught while building the fixes:**
  - A first version moved focus on the initial page load in development, because React StrictMode runs effects twice. Fixed by comparing paths.
  - It could also take focus from a user who had already moved on while the next page was loading. Fixed by cancelling on the user's own focus change; a test covers it, and it was confirmed to fail without the fix.
- **New regression tests:** `src/test/accessibility.test.ts` (WCAG contrast of every colour-token pair, computed from `index.css`; no hover-only link underlines), `src/components/layout/RouteFocus.test.tsx`, `src/components/ui/field.test.tsx`, and heading levels in `marketplace.test.tsx`. Both guards were confirmed to fail when the old colour or link style is put back.
- **Test-config change:** `vite.config.ts` processes only the raw text import of `index.css`, needed by the contrast test.

**Checks executed (actual results)**
| Check | Result |
|---|---|
| pip-audit (runtime+deploy, dev, installed venv) | No known vulnerabilities (3/3) |
| `npm audit` / `npm audit --omit=dev` | 0 / 0 vulnerabilities |
| Trivy HIGH/CRITICAL, before → after | web: 2+4 CRITICAL, ~100 HIGH → 0 CRITICAL, 2 HIGH (Caddy binary). api: 59 HIGH → 54 HIGH (53 without an upstream fix, `zlib1g` pending the mirror) |
| axe-core in Chrome, 54 page views | Before: 3 rules failing on 28 page views. After: **0 violations** |
| Keyboard walk | 455 stops, 0 without a visible indicator; skip link first on 27/27 pages |
| Navigation and form-error behaviour in Chrome | Title and heading focus after following a link; filters don't move focus; empty "Ask a question" submit focuses "Title" with its error as description |
| `npm run check` | All pass; **145 tests** (21 new); build OK. Four extra full runs: 145/145 each |
| Backend `ruff`, `makemigrations --check`, `pytest` | Clean / no changes / **376 passed** (backend code unchanged; only `backend/Dockerfile`) |
| Flaky test | `records a vaccination with a next-due date and a cost` failed once in one full run, then passed in 6 later full runs and 3 isolated runs. Not reproduced; watch it in CI |

**Not done / needs people**
- **Manual screen-reader testing:** NVDA, TalkBack, VoiceOver; script in production-readiness §3.1.
- **Real phones on slow 3G.**
- ~~**Debian `zlib1g` fix:** verify in a CI-built image.~~ Done: PR #11's CI image build upgraded `zlib1g` to `+deb13u1` (and 6 other packages, incl. OpenSSL).
- **Gunicorn upgrade:** review 23 → 27.

**Remaining launch blockers:** B1 legal review, B2 privacy notice and account deletion, B3 server/hosting, B4 email provider, B5 Kinyarwanda, B6 off-site backups, B7 staff 2FA decision, B9 locations dataset. B8 is done for the app's dependencies, with the image follow-ups above.

**Local tools:** the audit tools (puppeteer-core, axe-core, the audit scripts and screenshots) are in `~/.cache/agrilink-a11y-tools`, outside the project; delete that folder when no longer needed. The image `aquasec/trivy:0.58.1` and the images `agrilink-api:b8` / `agrilink-web:b8` are local only.

### Email delivery: Gmail SMTP locally, HTTPS provider ready for Render (2026-11-24)
Branch `feature/email-delivery`. No migrations and no new dependencies.

**What was there:** verification and password-reset emails (plain text, `send_mail`), and short notification emails for inquiries, orders, transport and community answers (`marketplace.services.notify`), all through Django's console backend. **There are no farm invitation emails:** members are added directly (DEC-16). None were added.

**Changes**
- `DJANGO_EMAIL_PROVIDER` = `console` (default) / `smtp` / `resend` (DEC-57). `DJANGO_EMAIL_BACKEND` with a dotted path still works, so older `.env` files are unaffected. An unknown provider name fails at startup. `EMAIL_TIMEOUT` (15 s) stops requests from hanging on an unreachable server. Gmail App Password spaces are removed for `smtp.gmail.com` only.
- `apps/core/email_backends.py`: `ResendEmailBackend`, which uses the HTTPS API (port 443, standard library only) and gives errors without credentials.
- `apps/core/emails.py`: one sender for all emails (HTML + text, branded base layout), a per-account limit for verification/reset emails (1/min, 5/h, configurable), and failure logs with the user id and a short reason only.
- Templates: new HTML versions of verify/reset; notification and test-email templates; expiry wording taken from the real settings. Subjects: "Confirm your email address — AgriLink Rwanda", "Reset your AgriLink Rwanda password", notifications unchanged.
- "Resend verification" now answers 429 when limited and 503 when sending failed. The frontend already shows both as friendly messages. Password reset still answers identically in every case.
- `manage.py send_test_email --to <one address> [--provider smtp|resend|console]`: sends one message, prints the server reply (e.g. `250 2.0.0 OK`) and says that this is acceptance, not inbox delivery. It never prints the password.
- Deploy checks W006 (SMTP without host/password), W007 (Resend without key), W008 (placeholder sender); W001's hint updated.
- `backend/.env.example`, `deploy/.env.production.example`, README "Email", runbook §10 (Gmail steps, Render variables), production-readiness B4, decisions DEC-54/DEC-57.

**Checks executed (actual results)**
| Check | Result |
|---|---|
| Backend `ruff check`, `ruff format`, `makemigrations --check` | Clean / clean / no changes |
| Backend `pytest` | **395 passed** (was 376; 17 new in `apps/core/tests/test_emails.py`, 2 new deploy-check cases) |
| Frontend `npm run check` | All pass; 147 tests; build OK (frontend unchanged) |
| `check --deploy` with `DJANGO_EMAIL_PROVIDER=resend` and no key | W007 and W008 reported as expected |
| `send_test_email` locally | console: printed and not sent; `--provider smtp` with an empty password: refused before connecting |
| HTML rendering | Verified in headless Chrome at 375 px and 900 px widths |

New tests cover: HTML+text parts and correct `FRONTEND_URL` links; verification and reset tokens accepted, expired ones rejected, reset single use; per-account limits that bypass per-IP throttles; generic responses and no secrets or addresses in logs when SMTP auth fails; escaping of user-controlled titles; the Resend payload, errors and missing key; the test command's SMTP reply, auth failure hint, single recipient and `--provider` override; tests always use the in-memory backend.

**Not done / caveats**
- Real Gmail SMTP delivery: the product owner entered the App Password locally and reported the test email working (2026-11-24). Production delivery on Render is still untested (needs a provider, B4).
- No email provider account exists yet; Resend is supported but not chosen or connected (B4). Domain SPF/DKIM/DMARC are not set.
- Email text is English only; the templates aren't translated (B5).
- HTML was checked in a browser, not in real mail clients (Gmail app, Outlook).
- The hosting plan (Netlify + Render + Neon) differs from DEC-51 (single Docker server). Cookie/CSRF settings for a split frontend/API domain aren't part of this change.

### Deployment preparation: Render (API) + Neon (PostgreSQL) (2026-11-24)
Branch `deploy/render-neon`. No migrations.

**Changes**
- `render.yaml` Blueprint: Python runtime, free plan, Frankfurt, `rootDir: backend`, start through `docker-entrypoint.sh` (migrate, cache table, collectstatic, deploy checks), health check `/api/v1/health/`, all non-secret settings; secrets and Neon values marked `sync: false`.
- Gunicorn binds to `$PORT`. `POSTGRES_SSLMODE` and `DJANGO_DB_CONNECT_TIMEOUT` added for Neon. `RENDER_EXTERNAL_HOSTNAME` joins `ALLOWED_HOSTS`. The health check is exempt from the HTTPS redirect.
- New dependency **whitenoise 6.9.0**, active only with `DJANGO_SERVE_STATIC=true` (Render), so development and the Docker/Caddy setup are unchanged.
- Docs: runbook §11 (Neon, Render, DNS, first admin, free-tier limits), §10 corrected (no shell on the free tier), DEC-58, B3, README, `.env.example`.

**Checks executed (actual results)**
| Check | Result |
|---|---|
| Backend `ruff`, `pytest` | Clean; 395 passed, no warnings |
| Local run of the Render start command with production settings | Gunicorn on `$PORT`; health over plain HTTP 200 with database ok; other HTTP paths 301 to HTTPS; admin CSS 200 via WhiteNoise; unknown host 400 |

**Not done / caveats**
- Not deployed yet: creating the Neon project, the Render service and the DNS record needs the product owner's accounts (runbook §11).
- Test data only until the legal review (data stored outside Rwanda, B1).
- Listing photos aren't persistent on Render, and `/media/` isn't served in production: a storage decision is needed.
- No email delivery on Render until an HTTPS provider is chosen (B4). No off-site backups yet (B6).
- `DJANGO_NUM_PROXIES=1` should be checked again once Netlify proxies `/api`.

### Restricted staging: Netlify + Render + Neon (2026-11-24)
Branch `staging/netlify-render-neon`. No migrations. The Docker/VPS setup (`deploy/`) is unchanged.

**Changes**
- `netlify.toml`: build from `frontend` (Node 22, `npm run build`, `dist`); signed proxy `/api/*` to `https://api.agrilinkrw.teclk.com`; SPA fallback; Caddy's security headers; `X-Robots-Tag: noindex`.
- `apps/core/proxy.py`: checks Netlify's `x-nf-sign` (HS256, `iss`, `exp`) with `NETLIFY_PROXY_SECRET`. Only for valid signatures, the reported visitor address becomes the rate-limit identity; unsigned or forged headers are ignored.
- Staff-only `GET /api/v1/health/client/` to verify, after deployment, how the API sees the caller's address.
- `DJANGO_REGISTRATION_ALLOWLIST` (emails/@domains): other registrations get 403 with no account and no email. `DJANGO_REGISTRATION_RESTRICTED=true` (set on Render) keeps registration **closed** if the list is empty (fail safe, warning W011); without it, an empty list leaves registration open (development).
- Photos: `DJANGO_MEDIA_STORAGE=s3` (private bucket, signed links expiring after 1 h, `MEDIA_S3_*`). `django-storages 1.14.6` + `boto3 1.44.0` are in `requirements-storage.txt`, installed by Render only. An unknown storage name fails at startup.
- Deploy checks W009 (local photo storage on Render), W010 (S3 without bucket or keys) and W011 (restricted registration with an empty allowlist).
- `render.yaml`: storage packages, proxy secret, allowlist, Resend and S3 variables.
- Docs: runbook §11 rewritten (Render settings, all variables, Neon, safe migrations, S3, Netlify, post-deploy checks, limits), DEC-59, B3, README, `.env.example`.

**Checks executed (actual results)**
| Check | Result |
|---|---|
| Backend `ruff check` / `format --check` / `makemigrations --check` / `spectacular --validate --fail-on-warn` | Clean / clean / no changes / valid |
| Backend `pytest` | **410 passed** (15 new in `apps/core/tests/test_staging.py`); the new tests also pass with `storages`/`boto3` unavailable, as in CI |
| Frontend `npm run check` | All pass; 147 tests; production build OK |
| `render.yaml` | Parses; all 34 variables are read by the code |
| S3 storage, offline | Signed (SigV4) links with 1 h expiry, endpoint/bucket path correct, no secret in the URL |

New tests cover: signature checks (wrong secret, expired, `alg: none`, wrong issuer, garbage); visitor address only from signed requests; staff-only diagnostics; sign-in, `/me` and sign-out through the proxy with CSRF (missing token and foreign Origin rejected; cookies Secure, HttpOnly, SameSite=Lax, host-only); health over plain HTTP while other paths redirect; allowlist; S3 settings; W009/W010.

**Not done / caveats**
- Not deployed: Neon, Render, Netlify, the object storage bucket, Resend and DNS need the product owner's accounts.
- A live S3 round trip (upload, fetch, delete) wasn't run. A local S3 emulator was blocked by the permission system, and the MinIO image couldn't be pulled. Do the photo upload check after deployment (runbook §11.5).
- How Netlify and Render forward the visitor address isn't documented by either; verify with `/api/v1/health/client/` after deployment and adjust `DJANGO_NUM_PROXIES` if needed.
- Render's cold start (~1 min) is longer than Netlify's 26 s proxy timeout: the first request after a quiet period can fail once.
- Test data and invited testers only until the legal review (B1).

### Restricted staging rollout (started 2026-12-08)
Configuration in the hosting accounts only; no code changes, no migrations. In progress.

**Done (actual results)**
| Step | Result |
|---|---|
| Neon + Render Blueprint | `https://agrilinkrw-api.onrender.com/api/v1/health/` 200, `status ok`, `database ok`; HTTP → HTTPS 301; `/api/v1/docs/` and `/admin/` 404; `/api/v1/health/client/` 403 for anonymous callers |
| Photo storage | Backblaze B2 instead of Cloudflare R2 (no payment method wanted): private bucket `agrilink-staging-media`, EU Central, bucket-limited key; the five `MEDIA_S3_*` values set on Render; `agrilink.W010` no longer in the deploy log (runbook §11.3) |
| Render branch | The service was deploying `staging/netlify-render-neon` (`f7be7bc`); switched to `main`, deploy log shows `a26d401` in branch `main` |
| Deploy log warnings | `agrilink.W001` (console email, expected), Django `security.W005`/`W021` (intended), `security.W009` (Render's generated secret key is shorter than 50 characters; optional replacement) |

**Not done / caveats**
- No photo has been uploaded yet: a real upload, signed link, unsigned refusal and persistence after a redeploy are still to test.
- DNS: `agrilinkrw.teclk.com` now serves the site (the self-pointing CNAME was replaced through Netlify domain management), but `api.agrilinkrw.teclk.com` has no record yet, so `/api/*` through Netlify returns 502.
- `netlify.toml`: `agrilinkrw.netlify.app` redirects (301) to `agrilinkrw.teclk.com`; edited locally, not yet committed or deployed.
- `NETLIFY_PROXY_SECRET` is set in Netlify (product owner, 2026-12-08) and the Render Blueprint now tracks `main`; the signature is still to verify with `/api/v1/health/client/`. First admin, end-to-end tests and Resend still to do.
- Test data and invited testers only until the legal review (B1).

## Visual restyle (2026-12-24)

Look only, after the product owner's "AgriBusiness OS v0.2" HTML prototype. No API, route, permission, wording or migration changes.

- Tokens (`frontend/src/index.css`): dark green sidebar, pale green canvas, white panels with a soft shadow, mint buttons and notices, gold highlights, soft status pills.
- Shell: signed-in navigation moved from the top bar to a sidebar (a scrolling strip below 1024 px); farm sections are now a tab bar; farm header and landing hero use the green banner.
- Dashboard: icons on the figures, tiles for quick actions. New line icons in `components/ui/icons.tsx`; no new dependencies.
- Differences from the prototype: text is larger (it uses 9-12 px), and its grey and red are darker, to keep the 4.5:1 contrast checks passing. Its sample data and modules that don't exist here were not copied.

**Checks executed (actual results)**: format, lint, typecheck and production build pass; 155 frontend tests pass (8 new contrast checks). Backend untouched, its tests were not run. Screens reviewed with sample data only, not the real API.

## System administrator portal and registration approval (2026-12-24)
Requested by the product owner (DEC-60, DEC-61). One additive migration (`accounts.0003_registration_approval`); no new dependencies.

- Backend: app `apps.monitoring` (`overview`, `report`, `accounts`, `accounts/{id}/decision`, `farms`), superusers only. Registration creates a pending, inactive account; approval or rejection is emailed and audited.
- Frontend: `/system` portal with its own menu (Overview, Registrations, People, Registered farms, Reports, Community reports, Account). Administrators are sent there from the farmer pages. Registering now ends on a "Registration received" page.
- Administrator accounts are made with `manage.py createsuperuser`; a local development one was created, none on staging.

**Before deploying**: run the migration and create a system administrator with a real email address first, otherwise nobody can approve new registrations. Working email delivery is needed for people to learn the decision.

**Caveats**: new text is English only for now. Health covers the API and database, not server CPU, memory or logs. Shops and transport providers are still reviewed in the Django admin.

**Checks executed (actual results)**: ruff, migrations check and OpenAPI validation clean; backend 424 passed; frontend format, lint, types and build pass, 172 tests passed. Register, blocked sign-in, approval and sign-in checked against the local API; screens checked in a browser.

## Transport company portal (2026-12-24)
Requested by the product owner (DEC-62). One migration (`accounts.0004_transport_company_role`, choices only); no new dependencies.

- Backend: `transporter` role, `/transport/me/dashboard/`, `?order=` filter, completed deliveries on public profiles, listing district on order details.
- Frontend: company portal; "Transport for this order" on order pages; request form filled in from the order; "Register your transport company" on the public transport page.

**Caveats**: no GPS, payments or ratings. New text is English only. New companies need account approval and a confirmed email before creating a profile. The "Reviewed" badge is still set in the Django admin.

**Checks executed (actual results)**: ruff, migrations check and OpenAPI validation clean; backend 430 passed; frontend format, lint, types and build pass, 182 tests passed. Screens checked in a browser against the local API.

## One portal per kind of user (2026-12-24)
Requested by the product owner (DEC-63). No migration, no new dependencies.

- Backend: `farm_type` filter on `/farms/`; `/finance/transactions/` and `/finance/summary/` across the farms a user owns or manages; read-only `portals` in `/auth/me/`.
- Frontend: user portal with Overview, Farm management, Livestock, Farm finance, Marketplace, Orders and inquiries, Transport, Community, Account, Help and Notifications. New animal care page per farm. Portal switcher in the top bar replaces "My transport business". Admin portal menu unchanged.
- Changed behaviour: sign-in opens the overview (or the last chosen portal) instead of the last farm. Finance moved from each farm's tabs to the main menu. A livestock farm's plots and activities are linked from its overview, not its tabs.
- `/farms/{id}/...` addresses still work. An old link to a mixed farm's overview shows both sides, with the crop sections in its menu.

**Caveats**: new text is English only. The chosen portal is remembered per device. Notifications lists current counters; it keeps no history. Weather/AI, inputs and inventory, and cooperatives are left out.

**Checks executed (actual results)**: ruff, format, migrations check and OpenAPI validation clean; backend 447 passed; frontend format, lint, types and build pass, 223 tests passed. Overview, both farm sections, animal care, finance and the transport portal checked in a browser against the local API with sample data, since removed.

## Shop and transport reviews in the admin portal (2026-12-24)
Requested by the product owner (DEC-64). One additive migration (`monitoring.0001_review_decision`, a new table); no new dependencies.

- Backend: `/monitoring/reviews/` and its decision endpoint, superusers only. One service gives and removes the badge for both the portal and the Django admin, and records note, person and time.
- Frontend: `/system/reviews` with Waiting and Reviewed, search, type filter, note and history; counter in the admin menu; the Overview links to it.

**Caveats**: badges given before this have no note or history. There is no "rejected" state: a profile without a badge stays in Waiting until it is approved or suspended. Owners are not notified. Suspending is still in the Django admin. New text is English only.

**Before deploying**: run the migration.

**Checks executed (actual results)**: ruff, format, migrations check and OpenAPI validation clean; backend 460 passed; frontend format, lint, types and build pass, 229 tests passed. Waiting, Reviewed, Overview and a narrow screen checked in a browser against the local API with sample data, since removed.

## Cooperatives (2026-12-24)
Requested by the product owner (DEC-65), who approved the database design first. One additive migration (`cooperatives.0001_cooperatives`, four new tables); no new dependencies.

- Backend: app `apps.cooperatives` (search, apply, join, leave, member pages and `manage/` for managers); `/monitoring/cooperatives/` for system admins; `coop` in `portals`; email with the decision.
- Admin portal: Registrations has People and Cooperatives; both feed its counter, and the Overview links to waiting cooperatives. A Cooperatives page (`/system/cooperatives`) shows platform totals and every approved cooperative with search, an active/suspended filter and counts of members, managers, join requests, centres and announcements, never who the members are. Suspend and Lift suspension are there too, confirmed first and written to the audit log.
- Cooperative portal (`/coop`): Overview with editable details, Members (join requests, roles, removal), Collection centres and Announcements. In the portal switcher; a selector appears for people who manage several cooperatives.
- User portal: My cooperatives (search by district or name, ask to join, leave, announcements) and "Register a cooperative".
- Privacy: managers get name, phone number and district only. Tests check the exact fields and that a member's farm, finance and dashboard answer 404 to a manager.

**Caveats**: new text is English only. Announcements and join decisions are shown in the app, not emailed. Suspending a cooperative keeps no reason and sends no email; managers and members see "Suspended" in My cooperatives. The approved name can't be changed in the app. Accounts that only have the transport portal can't open My cooperatives. Deleting the account of a cooperative's only manager would leave it without one. The registration number is not checked with any official register.

**Before deploying**: run the migration.

**Next steps (out of scope for now)**: group sales on the marketplace, warehouse stock, cooperative accounting.

**Checks executed (actual results)**: ruff, format, migrations check and OpenAPI validation clean; backend 491 passed; frontend format, lint, types and build pass, 249 tests passed. The portal's overview and members pages, join requests on a narrow screen, My cooperatives, and the admin's Registrations, Cooperatives and Overview checked in a browser against the local API with sample data, since removed.

## New roles need admin approval (2026-12-24)
Requested by the product owner (DEC-66). One additive migration (`accounts.0005_role_requests`, one new table); no new dependencies.

- Backend: `roles` is read-only in `/auth/me/`; `/auth/me/role-requests/` to ask; `/monitoring/role-requests/` to decide; email with the decision. New farms, shops and transport profiles need the matching role.
- Frontend: Account shows "Your roles" with a request form instead of checkboxes; Registrations has a Role requests tab, included in its counter and on the Overview; the farm, shop and transport forms explain how to ask when the role is missing.

**Caveats**: people who registered without a role, or had a farm, shop or transport profile without one, keep what they have but must ask before starting something new. A request can't be withdrawn. New text is English only.

**Before deploying**: run the migration.

**Checks executed (actual results)**: ruff, format, migrations check and OpenAPI validation clean; backend 499 passed; frontend format, lint, types and build pass, 256 tests passed. Account, the farm form without the role, and Role requests checked in a browser against the local API with sample data, since removed.

## Messages inbox (2026-12-24)
Requested by the product owner (DEC-67). No migration and no new dependencies.

- Backend: the inquiry list has a `listing` filter, a product photo and a preview of the newest message; chat messages have their own rate limit; one email per unread stretch instead of one per message; email links open the chat.
- Frontend: `/messages` (list and open chat side by side, one at a time on phones), "Contact seller" on listings, the product quoted in the first message, offers inside the conversation, new messages without reloading. Orders has its own menu link. Old `/market/inquiries` links redirect.

**Caveats**: one chat per product, so a buyer asking one seller about two products has two chats. New messages appear within about 5 seconds, not instantly. The list shows the 100 newest chats. No photos or files in messages. New text is English only.

**Checks executed (actual results)**: ruff, format, migrations check and OpenAPI validation clean; backend 501 passed; frontend format, lint, types and build pass, 262 tests passed. The product page, a new chat, and an open chat with an offer (buyer, seller and a narrow screen) checked in a browser against the local API with sample data, since removed. Live arrival of a reply is covered by an automated test.

## Chats with transport companies (2026-12-24)
Requested by the product owner (DEC-68). Two additive migrations (`transport.0002_transport_chats`, two new tables; `transport.0003_open_transport_chats`, chats for existing requests); no new dependencies.

- Backend: `apps/transport/chats.py`, chat endpoints, unread counts in `/transport/notifications/`; steps of a request count as activity in the chat.
- Frontend: "Contact company" on company pages, company chats in the shared inbox with a Transport filter, Messages in the transport portal, requests and quotes answered inside the chat, "Open chat" on the request page.

**Caveats**: a company can't write first to someone who never contacted it. A transport chat can't be closed or blocked. A new quote counts in both the Messages and the Transport counters. New text is English only.

**Before deploying**: nothing by hand; the API's start script runs the migrations.

**Checks executed (actual results)**: ruff, format, migrations check and OpenAPI validation clean; migrations forward, back and forward on a scratch database; backend 506 passed; frontend format, lint, types and build pass, 268 tests passed. The company page and a chat with a request and quote (customer, company and a narrow screen) checked in a browser against the local API with sample data, since removed. That check also found and fixed a sideways scrollbar on narrow screens when a menu link showed a counter.

## Loading screens (2026-12-24)
Requested by the product owner. Frontend only; no new dependencies.

- `components/ui/loading.tsx`: `LoadingState` shows the outline of the coming content (list, cards, numbers, details, form, chat) after a short delay instead of a spinner. The spinner stays for actions such as sending and uploading.
- Opening screen in `index.html` and `Splash.tsx`, styled by `public/boot.css` (the Content-Security-Policy allows no inline styles). Returning users see it until their account is known, with a note after 5 seconds; visitors see the home page at once. The browser remembers only whether someone was signed in (`agrilink.returning`).
- A progress line at the top while a page's code downloads.

**Checks executed (actual results)**: frontend format, lint, types and build pass, 273 tests passed. The opening screen and the loading states of Marketplace, Messages, Farm finance and Orders (narrow) checked in a browser with a deliberately slow test server; the progress line is covered by an automated test only.

## Automatic sign-out after inactivity (2026-12-25)
Requested by the product owner (DEC-69). No migration and no new dependencies.

- Backend: `apps/accounts/sessions.py` ends sessions after 30 minutes without activity (`DJANGO_SESSION_IDLE_MINUTES`, minimum 5); this includes the Django admin. The session cookie ends with the browser.
- Frontend: `IdleSignOut.tsx` warns during the last minute, then leaves the signed-in screens; the sign-in page explains why and returns to the same page afterwards. Activity in one tab counts for all tabs.

**Caveats**: everyone has to sign in once more after the deployment. Text typed into a form but not saved is lost at sign-out. On phones, closing the browser can also sign the user out. New text is English only.

**Checks executed (actual results)**: ruff, format, migrations check and OpenAPI validation clean; backend 519 passed; frontend format, lint, types and build pass, 278 tests passed. The warning, the sign-out and the refused session checked in a browser on a throwaway database with a 5-minute limit.

## Listing buttons and negotiating in chat (2026-12-25)
Requested by the product owner. Frontend only; no new dependencies.

- Listing page: Publish, Save, Close and Delete are at the end of the page, after Stock and Photos, with save errors next to them.
- Transport request page: companies get "Negotiate in chat" instead of the quote button; quotes are sent from the request's card in the chat (DEC-70). Their label for a quoted request is now "Quote sent" instead of "Quote received".

**Checks executed (actual results)**: frontend format, lint, types and build pass, 280 tests passed. Saving a listing (also without a title), and a message and quote sent from the chat, checked in a browser on a throwaway database.

## React, reply and forward in chats (2026-12-26)
Requested by the product owner (DEC-71). Two additive migrations (`marketplace.0003_message_actions`, `transport.0004_message_actions`: two new columns on each message table and one reactions table each); no new dependencies.

- Backend: `reply_to` and `forward` when sending a message, a reaction endpoint for each kind of chat, shared rules in `apps/marketplace/messaging.py`. The marketplace search also matches shop names, so a seller can be found by name.
- Frontend: "⋯" next to every message opens six reactions, Reply and Forward. Replies quote the original, and tapping the quote goes to it. The forward window lists the user's open chats and finds sellers and transport companies to start a new chat with.

**Caveats**: forwarding reaches only people the user may already write to; there is no directory of people. From the company portal, a company forwards only to its customers. A reaction shows up within about 5 seconds and isn't announced. New text is English only.

**Before deploying**: nothing by hand; the API's start script runs the migrations.

**Checks executed (actual results)**: ruff, format, migrations check and OpenAPI validation clean; migrations forward, back and forward on a scratch database; backend 531 passed; frontend format, lint, types and build pass, 287 tests passed. Reacting, replying, and forwarding to an existing chat and to a new seller checked in a browser (also at phone width) on a throwaway database, since removed.

## Phone and tablet layout (2026-12-30)
Requested by the product owner. Frontend only; no new dependencies.

- Below 1024 px the sideways-scrolling links and the row of dropdowns are replaced by one bar: a menu button, the brand and, once signed in, a bell with the number of waiting items. `MobileMenu.tsx` holds all links, the language switcher, sign-out and the portal switcher (`PortalMenu.tsx`). Visitors get the same bar with their own links. From 1024 px the layout is as before, except for the bell.
- Notifications are no longer a link in the navigation, on any screen size; the bell in the top bar opens them. It is on every page of every portal, and `/notifications` is open to all signed-in accounts. It counts everything the account has waiting in all its portals, now with join requests for cooperative managers and approvals and reviews for administrators.
- On phones, all sections of a farm fit on the screen without scrolling, number cards are two per row, filters have their label on top and sit side by side, and an open chat uses the space the old header took.
- Changing the language no longer jumps back to the profile's saved one before the new choice is stored. The phone menu has a button per language and a full-width sign-out button. `rw.json` now has draft Kinyarwanda for the navigation, sign-in, overview, home page and common buttons (109 of 1,797 texts); the rest falls back to English.
- All dropdowns share `components/ui/select.tsx`. Below 1024 px they open our own list (44 px rows, tick on the current choice, scrolls, keyboard support) instead of the browser's pop-up; computers keep the native control. A long choice no longer makes the page wider than the screen.
- The dropdown at the top only switches between the portals of the account (farmer, cooperative, transport company), on all screen sizes, and is hidden when there is one. The farm dropdown is gone: farms open from their list, and Farm finance has its own farm filter. "Farm management" is now "Crop Farms" and "Livestock" is "Livestock Farms"; the addresses are unchanged.
- Opening the phone menu no longer draws a focus ring around the logo in Safari.
- Links back to the page above are one shared button with an arrow icon (`components/ui/back-link.tsx`), on all screen sizes.

**Caveats**: the Kinyarwanda is a draft that needs review by a native speaker. The admin tables still scroll sideways on phones.

**Checks executed (actual results)**: frontend format, lint, types and build pass, 297 tests passed. The menu (focus, closing, back button) and the main pages checked in Chrome at 320 and 375 px, and some at 768 and 1280 px, on a throwaway database, since removed. The portal and farm list and the language buttons were checked by touch in Chrome at 320 and 375 px with made-up API answers, as was the bell across all four portals. Every dropdown reachable by opening the pages and their forms was opened and changed in Chrome at 320 and 375 px against the real API on a temporary database, since removed.

## Farm finance by type of farm (2026-12-30)
Requested by the product owner. No migration and no new dependencies.

- Farm finance has a "Farm type" filter (all, Crop Farms, Livestock Farms) next to "Farm", which then lists only farms of that type, with "All crop farms" or "All livestock farms" as the total. The choice is kept in the address (`?section=`).
- API: `farm_type` on `/finance/transactions/` and `/finance/summary/`, still limited to farms the user owns or manages.

**Caveats**: a farm with both crops and animals has one set of books, so it counts in full under both types; the two totals can add up to more than "All types". The page says so. Deploy the API with or before the frontend: an older API ignores the filter and would show totals of all farms.

**Checks executed (actual results)**: ruff, format, migrations check and OpenAPI validation clean; backend 537 passed; frontend format, lint, types and build pass, 299 tests passed (one chat test timed out once while all checks ran at the same time, and passed when the suite ran alone). Both filters used in WebKit at 390, 768 and 1280 px with made-up API answers; not tried on a real phone.

## Own dropdown lists on computers (2026-12-30)
Requested by the product owner. Frontend only; no new dependencies.

- `components/ui/select.tsx` now opens our own list on every screen size, not only below 1024 px: rounded panel, tick on the current choice, one highlight for mouse and keyboard, group headings, typing jumps to an option. On computers the rows are more compact, the page is not dimmed, and scrolling the page closes the list.
- Closing a list returns the focus to its dropdown, also in Safari. The two dropdowns in the Community search no longer shrink to nothing on tablets.

**Caveats**: the automated page tests run without `matchMedia` and still use the native control; our own list has its own tests (`select.test.tsx`).

**Checks executed (actual results)**: frontend format, lint, types and build pass, 299 tests passed. In WebKit at 1280 px with made-up API answers, every enabled dropdown on Farm finance, Marketplace, Community, Transport and Register a farm opened inside the window. Not checked in a browser at this size: the other forms.

## Start page after switching accounts (2026-12-30)
Reported by the product owner: signing out as an administrator and in as someone else showed "Page not found". Frontend only; no new dependencies.

- Signing out no longer remembers the page. Whoever signs in next starts at their own first page (overview, transport dashboard, cooperative or admin portal).
- After an automatic sign-out for inactivity, only the same account returns to its page (`features/auth/redirect.ts`).
- A link to the admin or cooperative portal leads accounts without that portal to their own first page after signing in.

**Checks executed (actual results)**: frontend format, lint, types and build pass, 305 tests passed. The reported case reproduced in WebKit with made-up API answers (administrator on `/system` and `/system/people`, then a farmer): "Page not found" before the change, the overview after it. No backend change; backend tests not run.

## Kinyarwanda interface, first draft (2026-12-30)
Requested by the product owner. Frontend only; no new dependencies. **The wording is a machine-written draft and needs review by fluent speakers before launch (requirements §6, B5).** The notice shown in Kinyarwanda says so.

- `rw.json` now has all 1,798 interface texts (107 before). A test fails if a text is missing or its placeholders differ from English.
- `i18n/serverNames.ts` translates names the API sends in English: the shared crops and animals, the provinces, and labels such as "Cattle #015". Names typed by users stay as they are.
- Dates use our own Kinyarwanda month and day names, because Chrome has none. Numbers and money are written the same way in both languages (`15,000.5`).

**Still English:** messages written by the server (about 200 validation and permission errors), all emails, descriptions the server saves on finance entries, and the browser's own texts such as date pickers.

**Checks executed (actual results)**: frontend format, lint, types and build pass, 310 tests passed. About 30 pages opened in Kinyarwanda in WebKit with made-up API answers at 390, 768 and 1280 px: no page wider than the screen; dropdown texts that were cut off were shortened. The admin pages and most pages with a filled-in record were not opened. One bell test depended on timing and was corrected. No backend change; backend tests not run.

## Kinyarwanda server messages and emails, first draft (2026-12-30)
Requested by the product owner. No new dependencies, no migration. **Machine-written draft: needs review by fluent speakers (B5).**

- Error and confirmation messages are marked for Django's translation system and translated in `backend/locale/rw/LC_MESSAGES/django.po`, including the messages of Django and REST framework that forms commonly show.
- The app sends the language on screen with each request (`Accept-Language`), and the server answers in it.
- Emails are written in the recipient's own language (`preferred_language`), whoever caused them. The operator's test email stays English.

**Still English:** descriptions the server saves on finance entries and stock history (they are stored text), rare technical errors of the framework, the Django admin, and the browser's own texts.

**Checks executed (actual results)**: backend lint and format pass, 543 tests passed (6 new); frontend format, lint and types pass, 311 tests passed (1 new). A refused sign-in on the local server answered in English and in Kinyarwanda. No email was sent to a real inbox.

# Production readiness: launch checklist, measurements and remaining risks

**Status (2026-11-23):** the feature set of Phases 0–6b is complete and the deployment setup has been tried locally. **The app is not ready for real users yet**: the blocking items in §1 need decisions or work outside the code (legal review, providers, translations, a real server). Nothing has been deployed.

Related: `docs/runbook.md` (operations), `docs/security-review.md` (findings), `docs/privacy-checklist.md` (legal review).

## 1. Launch checklist
Legend: ✅ done and verified · ☐ to do · ⚠ blocked on a decision outside development.

### Blocking
| # | Item | Status |
|---|---|---|
| B1 | Qualified legal review of `docs/privacy-checklist.md` (registration with the authority, data location, breach procedure, privacy notice, retention) | ⚠ |
| B2 | Privacy notice + terms shown at registration; account export/deletion (privacy checklist P1, P2) | ☐ not built; depends on B1 |
| B3 | Server, domain and hosting location chosen (depends on B1/L3); DNS set | ⚠ Restricted staging prepared: Render + Neon (Frankfurt) + Netlify, `teclk.com` in Netlify DNS (DEC-58, DEC-59, runbook §11); photos in S3-compatible storage; registration allowlist. Data stored outside Rwanda needs the legal review before real users |
| B4 | Email provider chosen (Render blocks SMTP, so an HTTPS API such as Resend); domain verified with SPF/DKIM/DMARC in Netlify DNS; verification and reset emails tested end to end | ⚠ Code ready: `DJANGO_EMAIL_PROVIDER` = console / smtp / resend, branded HTML+text templates, per-account limits, `send_test_email` (runbook §10). Gmail SMTP configured for local tests only. Provider account, domain records and a production test still to do |
| B5 | Review of the drafted Kinyarwanda UI (`rw.json`, `serverNames.ts`) and of the drafted server messages and emails (`backend/locale/rw`) by fluent speakers; or a decision to launch in English first (question 2) | ⚠ |
| B6 | Off-site backup location (encrypted) and a first restore test on the real server | ☐ |
| B7 | Staff accounts: strong unique passwords; decide on two-factor authentication for the admin | ☐ |
| B8 | Dependency vulnerability scan | ✅ App dependencies clean (pip-audit, npm audit, 2026-11-23); images fixed from 6 CRITICAL to none (`docs/security-review.md`). `zlib1g` fix confirmed in CI's image build. ☐ Remaining: Gunicorn 23 → 27 review; monthly rebuild and rescan |
| B9 | Rwanda sector/cell/village dataset from an authoritative source (DEC-14, question 9) | ⚠ |

### Done in Phase 7
| Item | Evidence |
|---|---|
| ✅ Every API route checked for anonymous access and farm isolation | `apps/core/tests/test_authorization_sweep.py` |
| ✅ Rate-limit bypass fixed (S1) and other hardening (S2–S7) | `docs/security-review.md` |
| ✅ Production settings via environment; deploy checks for unsafe settings | `apps/core/checks.py`, `manage.py check --deploy` |
| ✅ Container images, reverse proxy with HTTPS, security headers and CSP, compose file | `backend/Dockerfile`, `deploy/` |
| ✅ Backup and restore scripts with checksums; restore tried locally | `deploy/backup.sh`, `deploy/restore.sh`, `docs/progress.md` |
| ✅ Health check, logs, JSON errors, request timeouts | runbook §5, security review |
| ✅ CI runs backend, frontend and deployment checks on every PR | `.github/workflows/ci.yml` |
| ✅ No N+1 queries on list endpoints | `apps/core/tests/test_query_scaling.py` |

### Recommended before a wider launch
- An independent penetration test.
- Error alerting (an error tracker) and an external uptime monitor on `/api/v1/health/`.
- A manual screen-reader pass (§3.1) and a check on real low-end Android phones over slow 3G.
- A load test on the real server (§2 numbers are local).

## 2. Performance measurements (local, 2026-11-23)
Measured with Django's test client against PostgreSQL 17 on the development machine (not production hardware), **50 rows of every kind** per user, median of 5 requests, default page size 20. Query counts are the same with 2 rows and with 50 rows (enforced by `test_query_scaling.py`).

| Endpoint | Queries | Median ms |
|---|---|---|
| Farm list | 2 | 6.6 |
| Plots / activities / transactions | 3 / 3 / 3 | 3.6 / 6.4 / 7.8 |
| Farm dashboard | 20 | 25.6 |
| Planting cycles | 4 | 12.6 |
| Animals / batches / care reminders | 4 / 3 / 3 | 8.9 / 6.9 / 4.6 |
| Public listings / my listings | 3 / 3 | 5.2 / 15.1 |
| Inquiries / orders | 2 / 2 | 4.8 / 8.3 |
| Transport providers / requests | 3 / 2 | 3.9 / 13.0 |
| Community articles / questions | 3 / 3 | 5.0 / 5.1 |

Frontend bundle: largest JavaScript chunk 333 kB (≈101 kB gzipped); pages are split per section and loaded on demand. Caddy compresses responses (zstd/gzip) and caches hashed assets for a year.

**Not measured yet:** concurrent load, time to first render on a real phone over 3G, and database size growth.

## 3. Accessibility, mobile, translations and poor networks
**Browser audit (2026-11-23):** real Google Chrome 154 driven by puppeteer-core, with axe-core 4 rules for WCAG 2.0/2.1/2.2 A and AA plus best practices. It covered 27 pages: visitor pages, buyer (marketplace, offers, orders, transport requests), seller (selling, listing form with stock, transport profile), expert (my articles), moderator (moderation queue) and community. Each was checked at **1280 px and 390 px** (54 page views). On desktop the script also pressed Tab up to 40 times per page and checked every focus stop for a visible indicator.

| Check | Before fixes | After fixes |
|---|---|---|
| axe WCAG A/AA + best-practice violations | 3 rules: `color-contrast` (22 page views), `link-in-text-block` (4), `heading-order` (2) | **0** on all 54 page views |
| Horizontal overflow at 390 px | none | none |
| One `<h1>` and a `<main>` landmark per page | yes | yes |
| Skip link as first Tab stop | 27/27 pages | 27/27 pages |
| Focus stops without a visible indicator | 0 of 455 | 0 of 455 |
| Descriptive page titles (2.4.2) | every page "AgriLink Rwanda" | every page "<heading> · AgriLink Rwanda" |
| Focus after following a link (2.4.3) | lost to `<body>` | moves to the new page's `<h1>` (verified in Chrome) |
| Focus after a failed submit (3.3.1, 4.1.3) | stayed on the button, nothing announced | first invalid field, with its error as description (verified in Chrome) |
| JavaScript errors | none | none |

Fixes and their regression tests: `docs/security-review.md` "Accessibility findings fixed" (A1–A6).

| Area | What exists | Verified by | Gaps |
|---|---|---|---|
| Keyboard | Skip link; visible focus rings (2 px outline); all controls are native buttons/links/inputs; confirmations use the browser's native, accessible `confirm`/`prompt` (no custom modal dialogs); focus moves to the page heading after navigation and to the first error after a failed submit | Browser audit; ~145 component tests querying by role and label | — |
| Screen-reader semantics | Labels wired to inputs with hint and error as `aria-describedby`, `aria-invalid` on errors; `role="alert"` for form-level errors, `role="status"` for notices; result counts in `aria-live`; badges with screen-reader text ("needs your action", "unread") | axe; component tests | **Not tested with a real screen reader** (§3.1) |
| Contrast | All light-theme token pairs ≥ 4.5:1 (lowest: success badge 5.35:1) | axe in Chrome; `accessibility.test.ts` | The dark theme tokens exist but are never switched on; check them if a dark mode is added |
| Target size (2.5.8) | Buttons ≥ 36 px tall; text links in sentences are exempt; axe's `target-size` rule passed | axe | Native checkboxes are ~13 px with a full-width label that's also clickable; consider larger checkboxes |
| Mobile layouts | No overflow at 390 px on any audited page | Screenshots reviewed (order, inquiry, transport request) | The main navigation wraps to about 4 rows (~130 px) on phones; a collapsible menu would help (not a WCAG failure) |
| Translations | All UI text via i18next; `<html lang>` follows the language; every UI text, server message and email has a Kinyarwanda draft, not yet reviewed (B5) | Tests | Review by fluent speakers, screen-reader pronunciation |
| Poor networks | Lazy-loaded pages; one retry for failed reads; no automatic retry for writes; 20 s timeout (90 s uploads) with "Try again"; photos ≤ 1600 px | `app.test.tsx`, `lib/api.test.ts` | No offline mode (out of scope); not yet tested on a real slow 3G connection |

### 3.1 Manual screen-reader testing still required
Automated checks can't confirm how assistive technology actually reads the app. Before launch, a person should test with **NVDA + Firefox or Chrome on Windows** and **TalkBack + Chrome on Android** (the most likely setup for users in Rwanda), and ideally VoiceOver on iOS. Suggested script:
1. Register, confirm email, sign in; check that error messages are read after a failed submit (A6).
2. Open the marketplace; check that "N listings" is announced after changing a filter; open a listing; send an inquiry.
3. Make an offer, accept it, open the order; mark it handed over and confirm receipt: check that each status change and the confirmation dialogs are announced.
4. Request transport: the province/district selects and the date field.
5. Community: ask a question with topics (the max-3 checkbox limit), report an answer, and moderate it as staff.
6. Navigate between pages with links: the new page's title and heading are announced (A4, A5).
7. Repeat a few steps in Kinyarwanda once translations exist.
Record the results (pass/fail per step, screen reader and browser versions) in `docs/progress.md`.

## 4. Remaining risks (for independent review)
| Risk | Impact | Mitigation now | Next step |
|---|---|---|---|
| Legal/privacy requirements not yet confirmed | Launch blocked or non-compliant processing | Checklist and inventory prepared | B1 |
| Single server | Downtime during server failure; restore takes hours | Nightly backups, documented restore | Off-site backups (B6); later a managed database or a standby |
| Staff are both admins and moderators | Too much access for moderators | Actions are logged | Separate moderator role (permission group) |
| No virus scanning of uploads | Low: images are re-encoded | Re-encoding, sandboxed `/media/` | Add scanning if other file types are ever allowed |
| Email deliverability | Users can't verify or reset passwords | Deploy checks W001/W006/W007/W008; `send_test_email`; failures logged without personal data | B4; monitor provider bounce/complaint reports after launch |
| Email inbox flooding (reset/verification) | Harassment, provider reputation | Per-IP throttle plus a per-account limit (1/min, 5/h) | Shared database cache in production (DEC-55) |
| Marketplace/transport have no ratings or disputes | Trust issues between users | Admin review badge, suspension | Product decision |
| Kinyarwanda quality | Excludes non-English speakers | Content language review for articles | B5 |
| Dependency vulnerabilities | Unknown until scanned | Pinned versions, LTS Django | B8, then a monthly scan |

## 5. Migration and rollback plan
- Migrations run automatically when the backend container starts; each one in this project was checked forward → backward → forward on a scratch PostgreSQL database during its phase.
- Before every update: backup (`deploy/backup.sh`). To roll back: restore that backup and check out the previous version (runbook §4, §7). Schema rollbacks with `migrate <app> <previous>` are possible but can lose data written since the update, so they're for emergencies only.
- The data migrations in this project (`locations.0002`, `crops.0002`, `livestock.0002/0004`, `commerce.0002`) are reversible and only add reference data or opening stock movements.

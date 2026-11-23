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
| B3 | Server, domain and hosting location chosen (depends on B1/L3); DNS set | ⚠ |
| B4 | SMTP provider chosen; SPF/DKIM/DMARC on the domain; test that verification and reset emails arrive | ⚠ |
| B5 | Kinyarwanda UI translations by native speakers (only scaffolding exists, question 2), or a decision to launch in English first | ⚠ |
| B6 | Off-site backup location (encrypted) and a first restore test on the real server | ☐ |
| B7 | Staff accounts: strong unique passwords; decide on two-factor authentication for the admin | ☐ |
| B8 | Dependency vulnerability scan (`pip-audit`, `npm audit`), not run in this phase because it needs network lookups | ☐ |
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
- A browser test pass on real low-end Android phones and slow 3G (not done in this phase; see §3).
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
| Area | What exists | Verified by | Gaps |
|---|---|---|---|
| Keyboard and screen readers | Labelled form fields (`Field` wires label, hint and error with ARIA), visible focus rings, `role="alert"` on errors, tab lists with `aria-selected`, screen-reader text on badges | Component tests query by role/label throughout (~120 tests); grep: every `<img>` has `alt` | No automated axe/WCAG scan; no manual screen-reader session yet |
| Mobile layouts | Mobile-first Tailwind layouts; 16 px gutters; wrapping toolbars | Headless Chrome at 390 px in Phase 4 (no overflow) | Phases 5–6b pages not checked in a real browser |
| Translations | All UI text in `en.json` via i18next; `<html lang>` follows the language; dates in Africa/Kigali; RWF formatting | Tests | `rw.json` is scaffolding only (B5) |
| Poor networks | Lazy-loaded pages; queries retried once on network/server errors; mutations never retried automatically (and the API is idempotent where it matters); 20 s request timeout (90 s uploads) with a "Try again" error; photos resized to ≤ 1600 px | `app.test.tsx`, `lib/api.test.ts` | No offline mode (explicitly out of scope, requirements §7) |

## 4. Remaining risks (for independent review)
| Risk | Impact | Mitigation now | Next step |
|---|---|---|---|
| Legal/privacy requirements not yet confirmed | Launch blocked or non-compliant processing | Checklist and inventory prepared | B1 |
| Single server | Downtime during server failure; restore takes hours | Nightly backups, documented restore | Off-site backups (B6); later a managed database or a standby |
| Staff are both admins and moderators | Too much access for moderators | Actions are logged | Separate moderator role (permission group) |
| No virus scanning of uploads | Low: images are re-encoded | Re-encoding, sandboxed `/media/` | Add scanning if other file types are ever allowed |
| Email deliverability | Users can't verify or reset passwords | Deploy check warns on the console backend | B4 |
| Marketplace/transport have no ratings or disputes | Trust issues between users | Admin review badge, suspension | Product decision |
| Kinyarwanda quality | Excludes non-English speakers | Content language review for articles | B5 |
| Dependency vulnerabilities | Unknown until scanned | Pinned versions, LTS Django | B8, then a monthly scan |

## 5. Migration and rollback plan
- Migrations run automatically when the backend container starts; each one in this project was checked forward → backward → forward on a scratch PostgreSQL database during its phase.
- Before every update: backup (`deploy/backup.sh`). To roll back: restore that backup and check out the previous version (runbook §4, §7). Schema rollbacks with `migrate <app> <previous>` are possible but can lose data written since the update, so they're for emergencies only.
- The data migrations in this project (`locations.0002`, `crops.0002`, `livestock.0002/0004`, `commerce.0002`) are reversible and only add reference data or opening stock movements.

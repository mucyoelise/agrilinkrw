# Security review (Phase 7, 2026-11-23)

Scope: the code on branch `phase-7-quality` (Phases 0–6b). Method: reading the settings, every app's views and services, and adding automated checks that cover all routes, not just the ones each phase tested. Each item says how it was verified. This is an internal review, **not** an independent penetration test (recommended before launch, see `docs/production-readiness.md`).

## Findings fixed in this phase
| ID | Severity | Finding | Fix | Verified by |
|---|---|---|---|---|
| S1 | **High** | **Rate limits could be bypassed by forging `X-Forwarded-For`.** DRF's default `NUM_PROXIES = None` identifies anonymous clients by the raw header, so a new header value per request gave a new identity. That meant unlimited login attempts (password guessing), registrations and password-reset emails. Present since Phase 1. | `NUM_PROXIES` now defaults to `0` (the connection address). Behind Caddy it is `1`: the last entry, which Caddy appends and clients can't forge (DEC-55) | `test_forged_forwarded_for_cannot_bypass_login_limit` (12 logins with 12 forged headers: the 11th and 12th get 429); `test_throttle_identity_cannot_be_forged` |
| S2 | Medium | Behind a proxy without S1's setting, every visitor shares the proxy's address, so a few people could exhaust everyone's anonymous limit, including logins | Same setting; deploy check `agrilink.W003` warns when it's missing | `test_deploy_checks` |
| S3 | Medium | Rate-limit counters lived in per-process memory, so each Gunicorn worker counted separately (3 workers = 3× the limits) | `DJANGO_CACHE_BACKEND=database` in production, with the table created at container start; deploy check `agrilink.W002` | `test_deploy_checks`; local trial |
| S4 | Low | The OpenAPI schema and Swagger UI were public in every environment | Served only when `DEBUG` is on or `DJANGO_API_DOCS_PUBLIC=true` (`agrilink.W004` if public in production) | `test_api_docs_off_by_default_in_production`; sweep test |
| S5 | Low | A 500 error on an API path returned Django's HTML error page | API paths return JSON `{"detail": …}` with no internals; the traceback goes to the log | `test_api_500_is_json_without_details` |
| S6 | Low | Fixed admin path `/admin/` invites automated login attempts | `DJANGO_ADMIN_URL` setting | Local trial (`/trial-admin/`) |
| S7 | Low | Requests had no timeout, so a stalled connection left a spinner running forever (availability/UX) | 20 s timeout (90 s for uploads), shown as the network error with "Try again" | `src/lib/api.test.ts` |

## Checks that found no defect
| Area | What was checked | Result |
|---|---|---|
| Anonymous access | **All 112 API routes × every implemented method** called without a session (`test_anonymous_access_matches_public_allowlist`) | Only the 19 intended public route/method pairs answer; everything else is 401/403. No 500 on junk ids or empty bodies |
| Farm isolation | **Every farm-scoped route × method** (>60 combinations) called by a signed-in user who is not a member (`test_non_members_get_404_on_every_farm_route`) | All 404 (or 405) |
| Cross-object ids | Per-phase tests: records of farm B through farm A's URL; listings, photos, inquiries, offers, orders, transport requests and stock of other users | 404, as designed (existing tests, still passing) |
| Roles | Worker restrictions (finance, prices, costs), owner/manager rules, last-owner protection, seller/buyer/provider/requester sides, expert/moderator gates | Existing tests pass (376 backend tests in total, 2026-11-23) |
| CSRF | Session auth enforces CSRF on authenticated writes; login, registration and password endpoints are `csrf_protect`ed | Existing tests `test_login_requires_csrf_token`, `test_authenticated_writes_require_csrf_token` |
| Sessions / cookies | HTTP-only, Secure (when `DEBUG` is off), SameSite=Lax; login rotates the session | Settings review; `check --deploy` |
| Passwords | Django validators (similarity, length, common, numeric); PBKDF2; reset links expire after 2 h; same response for unknown emails | Settings and existing tests |
| Uploads | Images only (JPEG/PNG/WebP), ≤ 5 MB, ≤ 40 MP (decompression bombs), re-encoded with random names, EXIF/GPS removed; proxy body limit 8 MB; `/media/` served with `CSP: sandbox` and `nosniff` | Phase 4 tests; Caddyfile |
| XSS | React escapes output; no `dangerouslySetInnerHTML` in the codebase; community text rendered as plain text; strict CSP (`script-src 'self'`) | grep; `community.test.tsx` (a `<script>` text isn't executed) |
| SQL injection | ORM only; search uses `icontains` parameters | grep for raw SQL: only `SELECT 1` in the health check |
| Idempotency / races | Stock, orders, finance postings, transport and reports under parallel requests | Threaded tests (Phases 5–6) |
| Secrets | No secrets in the repository; `.env` files ignored; the image excludes `.env`; the production settings refuse to start without a secret key | `git ls-files`, `.dockerignore`, settings |
| Dependencies | Pinned versions (Django 5.2 LTS) | `pip-audit` / `npm audit` were **not run** (they need network lookups); added to the launch checklist |

## Accepted risks (documented, not fixed)
- **Registration reveals whether an email has an account** ("An account with this email already exists"). It's rate limited (10/min per client). An alternative is a "check your email" flow for both cases. Decide with the product owner.
- **Logout is reachable without a session** (no effect; returns success).
- **No account lockout** beyond the rate limit, and no two-factor authentication for staff. Recommended for staff accounts before launch.
- **Staff (`is_staff`) are moderators and admins at once**; there's no separate moderator role.
- **No virus scanning** of uploads (images are re-encoded, which drops non-image content).
- **The email backend is generic SMTP**; deliverability (SPF/DKIM/DMARC) depends on the chosen provider.

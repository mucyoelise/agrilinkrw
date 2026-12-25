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
| Sessions / cookies | HTTP-only, Secure (when `DEBUG` is off), SameSite=Lax; login rotates the session; ends with the browser or after 30 minutes without activity (DEC-69) | Settings review; `check --deploy` |
| Passwords | Django validators (similarity, length, common, numeric); PBKDF2; reset links expire after 2 h; same response for unknown emails | Settings and existing tests |
| Uploads | Images only (JPEG/PNG/WebP), ≤ 5 MB, ≤ 40 MP (decompression bombs), re-encoded with random names, EXIF/GPS removed; proxy body limit 8 MB; `/media/` served with `CSP: sandbox` and `nosniff` | Phase 4 tests; Caddyfile |
| XSS | React escapes output; no `dangerouslySetInnerHTML` in the codebase; community text rendered as plain text; strict CSP (`script-src 'self'`) | grep; `community.test.tsx` (a `<script>` text isn't executed) |
| SQL injection | ORM only; search uses `icontains` parameters | grep for raw SQL: only `SELECT 1` in the health check |
| Idempotency / races | Stock, orders, finance postings, transport and reports under parallel requests | Threaded tests (Phases 5–6) |
| Secrets | No secrets in the repository; `.env` files ignored; the image excludes `.env`; the production settings refuse to start without a secret key | `git ls-files`, `.dockerignore`, settings |
| Dependencies | Pinned versions (Django 5.2 LTS) | Audited on 2026-11-23, see "Dependency and image audit (B8)" below: no known vulnerabilities in the app's dependencies |

## Accepted risks (documented, not fixed)
- **Registration reveals whether an email has an account** ("An account with this email already exists"). It's rate limited (10/min per client). An alternative is a "check your email" flow for both cases. Decide with the product owner.
- **Logout is reachable without a session** (no effect; returns success).
- **No account lockout** beyond the rate limit, and no two-factor authentication for staff. Recommended for staff accounts before launch.
- **Staff (`is_staff`) are moderators and admins at once**; there's no separate moderator role.
- **No virus scanning** of uploads (images are re-encoded, which drops non-image content).
- **The email backend is generic SMTP**; deliverability (SPF/DKIM/DMARC) depends on the chosen provider.

## Dependency and image audit (B8, 2026-11-23)
The tools were installed outside the project (a scratch virtualenv for pip-audit; a Docker image for Trivy), so the project's dependencies didn't change.

### Application dependencies
| Scope | Tool | Result |
|---|---|---|
| Python runtime + deploy (`requirements.txt`, `requirements-deploy.txt`, incl. transitive) | pip-audit 2.10.1 (PyPI advisory DB / OSV) | **No known vulnerabilities** |
| Python dev (`requirements-dev.txt`) | pip-audit | **No known vulnerabilities** |
| Installed `backend/.venv` | pip-audit `--path` | **No known vulnerabilities** |
| npm, all dependencies | `npm audit` | **0 vulnerabilities** |
| npm, production only | `npm audit --omit=dev` | **0 vulnerabilities** |

**Not upgraded** (no vulnerability and no compatible security release):
- **Django:** 5.2.19 is the latest 5.2 LTS release; 6.x is a major upgrade (DEC-11).
- **Patch releases without advisories:** PyYAML 6.0.3 → 6.0.4 (a transitive dependency), and @tanstack/react-query and i18next.
- **Gunicorn:** pinned 23.0.0 while 27.0.1 exists. There are no known vulnerabilities in 23.0.0, but it's four major versions behind: **review and upgrade before launch**, and test it in the trial stack.

### Container images (Trivy 0.58.1, HIGH and CRITICAL)
| Image | Before | Fix | After |
|---|---|---|---|
| `agrilink-web` (Caddy) | Caddy 2.10 binary: **4 CRITICAL**, 65 HIGH (bundled Go libraries: smallstep/certificates, grpc, Go stdlib, x/crypto, x/net, quic-go…); Alpine 3.22.3: **2 CRITICAL** (OpenSSL), 35 HIGH | Base pinned to **`caddy:2.11.9-alpine`** (minor upgrade within Caddy 2; Caddyfile unchanged and validated) + `apk upgrade --no-cache` at build | Alpine 3.24.4: **none**. Caddy binary: **1 HIGH with a fix** (`golang.org/x/net` 0.60 → 0.62, HTML parser denial of service; no Caddy release includes it yet) and **1 HIGH without a fix**. As far as we know, our configuration doesn't use Caddy's HTML-processing features (templates, markdown); re-check when Caddy 2.11.10+ ships |
| `agrilink-api` (Python 3.13 slim, Debian 13) | Python packages: **5 HIGH** (msgpack, urllib3, setuptools), all **vendored inside pip itself**; Debian: 1 HIGH with a fix (`zlib1g`, CVE-2026-85091), 53 HIGH with **no fix released** (util-linux, ncurses, openssl, perl-base, systemd libraries…) | `pip` uninstalled after installing the dependencies (not needed at runtime); `apt-get update --error-on=any && apt-get upgrade` at build | Python packages: **none**. The 53 unfixed Debian findings remain until Debian ships fixes. The `zlib1g` fix couldn't be verified locally: Debian's mirror returned 503 to the audit machine on 3 attempts. Before the `--error-on=any` change, `apt-get update` treated that as a warning, so the build **silently skipped** the upgrade; it now fails instead. **Verified in CI (PR #11):** the image build upgraded 7 packages, including `zlib1g` to `1:1.3.dfsg+really1.3.1-1+deb13u1`, plus `openssl` and `libssl3t64` |

**Ongoing:** rebuild both images at least monthly and on every security advisory, and re-run `trivy image` (runbook §4). Base images can't be scanned once and forgotten.

## Accessibility findings fixed (2026-11-23)
See `docs/production-readiness.md` §3 for the method and results.
| ID | WCAG | Finding | Fix | Regression test |
|---|---|---|---|---|
| A1 | 1.4.3 (AA) | Green "success" badges: white text 4.31:1, below 4.5:1 (22 of 54 page views); finished offers faded with `opacity-90` (3.66:1) | `--success` lightness 0.55 → 0.50 (5.35:1); opacity removed | `src/test/accessibility.test.ts` checks every token pair ≥ 4.5:1 from `index.css` |
| A2 | 1.4.1 (A) | Links inside text (e.g. "Open the conversation", "order #4") were coloured text, underlined only on hover | All 64 link styles and the `link` button variant always underlined (thicker on hover) | Same file: fails if a hover-only underline returns |
| A3 | 1.3.1 (best practice) | Marketplace: listing titles `<h3>` directly under the page `<h1>` | The result count ("12 listings") is the `<h2>` | `marketplace.test.tsx` heading levels |
| A4 | 2.4.2 (A) | Every page was titled "AgriLink Rwanda" | `RouteFocus`: title = "<page heading> · AgriLink Rwanda", updated when data loads | `RouteFocus.test.tsx` |
| A5 | 2.4.3 (A) | After following a link, focus fell to `<body>`: screen readers announced nothing and Tab restarted at the top | `RouteFocus` focuses the new page's `<h1>` after path changes (not on first load or filter changes; never if the user has already focused something) | `RouteFocus.test.tsx` (including the "don't steal focus" case) |
| A6 | 3.3.1 / 4.1.3 (A/AA) | After a failed submit, errors appeared but focus stayed on the button and nothing was announced | `Field` moves focus to the form's first invalid field when focus is inside that form; its label and error are then read | `field.test.tsx` |

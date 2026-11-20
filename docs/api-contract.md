# Draft REST API resource map

These are **proposed resource shapes and paths**, not built endpoints. Finalize in Phase 0 and annotate in OpenAPI once implemented. Use `/api/v1/` prefix and consistent pagination, filtering and validation errors.

| Domain | Candidate endpoints | Scope |
|---|---|---|
| Auth | `/auth/login/`, `/auth/logout/`, `/auth/me/`, `/auth/register/` | Account |
| Farms | `/farms/`, `/farms/{id}/`, `/farms/{id}/members/` | Authorized membership |
| Fields | `/farms/{id}/fields/` | Farm |
| Crops | `/farms/{id}/planting-cycles/`, `/planting-cycles/{id}/harvests/` | Farm |
| Animals | `/farms/{id}/animals/`, `/farms/{id}/animal-batches/` | Farm |
| Care | `/animals/{id}/health-records/`, `/animals/{id}/vaccinations/` | Farm |
| Production | `/farms/{id}/production-records/` | Farm |
| Finance | `/farms/{id}/transactions/`, `/farms/{id}/financial-summary/` | Farm |
| Listings | `/marketplace/listings/`, `/marketplace/listings/{id}/` | Public read / owner write |
| Inquiries | `/marketplace/listings/{id}/inquiries/`, `/marketplace/inquiries/{id}/` | Buyer/seller |
| Supplier | `/suppliers/`, `/suppliers/{id}/listings/` | Public read / owner write |
| Notifications | `/notifications/` | User |

## API cross-cutting rules
- All writable requests must authenticate and validate permissions.
- Farm-scoped endpoints must not reveal existence of other farms' private data.
- Return stable validation/error response shapes and pagination structures.
- Document versioning, file upload security, rate limiting, permissions and CSRF/session semantics.
- Don't create unused placeholder endpoints or claim live payments are available.

## Conventions established in Phase 0 (implemented)
| Topic | Convention |
|---|---|
| Base path / versioning | `/api/v1/…` via DRF `NamespaceVersioning` (URL namespace `v1`) |
| OpenAPI | drf-spectacular. Schema at `/api/v1/schema/`, Swagger UI at `/api/v1/docs/`. Every endpoint should carry `extend_schema` annotations when auto-inference is ambiguous |
| Authentication | `SessionAuthentication` (HttpOnly session cookie). Unsafe methods require `X-CSRFToken` (the frontend `apiFetch` sends it automatically) |
| Default permission | `IsAuthenticated`. Public endpoints must opt out explicitly and be listed here |
| Pagination | `PageNumberPagination`, 20 per page: `{count, next, previous, results}` |
| Throttling | anon 60/min, user 600/min (defaults, tune later) |
| Time | ISO 8601 with offset. Stored in UTC, rendered in `Africa/Kigali` |
| Money | Decimal strings in RWF (e.g. `"150000.00"`), never floats |

### Implemented endpoints
| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/api/v1/health/` | Public | `{status: ok\|degraded, database: ok\|unavailable, version, time}`. HTTP 503 when the database is unavailable |
| GET | `/api/v1/schema/`, `/api/v1/docs/` | Public | OpenAPI 3 schema / Swagger UI |
| GET | `/auth/csrf/` | Public | Sets the `csrftoken` cookie |
| POST | `/auth/register/` | Public, CSRF, `auth` throttle | Email, password, first/last name, optional phone, language, roles. Creates the user, sends the verification email, starts a session. 201 + profile |
| POST | `/auth/login/` | Public, CSRF, `auth` throttle | 200 + profile. Generic `{"detail": "Invalid email or password."}` on failure |
| POST | `/auth/logout/` | Session | 204 |
| GET / PATCH | `/auth/me/` | Session | Own profile. Email is read-only; `roles` replaces the set; changing `phone_number` clears its verification |
| POST | `/auth/password/change/` | Session, `auth` throttle | `current_password`, `new_password`. Keeps the current session; other sessions are invalidated |
| POST | `/auth/password/reset/` | Public, CSRF, `auth` throttle | Always 200 with the same message (no account enumeration) |
| POST | `/auth/password/reset/confirm/` | Public, CSRF, `auth` throttle | `uid`, `token`, `new_password`. Single use, 2-hour expiry; also confirms the email |
| POST | `/auth/email/verify/` | Public, `auth` throttle | `token` (3-day expiry, bound to the address). Idempotent |
| POST | `/auth/email/verify/resend/` | Session, `auth` throttle | Re-sends the verification email |
| GET | `/locations/?level=province` or `?parent=<id>` | Session | `[{id, name, level, parent, has_children}]`; one of the filters is required |
| GET / POST | `/farms/` | Session | My farms (paginated; `page_size` ≤ 100), each with `my_role` and `member_count`. POST creates a farm and makes the creator its owner |
| GET / PATCH / DELETE | `/farms/{id}/` | Member / owner+manager / owner | DELETE archives (204). Non-members get 404 |
| GET / POST | `/farms/{id}/members/` | Member / owner+manager | POST `{email, role}` adds an existing user with a confirmed email |
| PATCH / DELETE | `/farms/{id}/members/{membership_id}/` | Owner / per DEC-15 | Change role / remove or leave. Last-owner safeguard returns 400 |

Paths above are relative to `/api/v1`. The authoritative contract is the generated schema at `/api/v1/schema/`.

### Error shape (stable from Phase 1)
- Field validation: HTTP 400 `{"<field>": ["message", ...]}`. Cross-field or general errors use `{"detail": "message"}`.
- 401/403: `{"detail": "..."}`. Signed-out requests to session endpoints return **403** (DRF session authentication has no `WWW-Authenticate` challenge).
- 404: `{"detail": "Not found."}`, also for unknown `/api/` paths when `DEBUG` is off.
- 429: `{"detail": "Request was throttled..."}` (`auth` scope: 10/min per client).

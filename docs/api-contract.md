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
| GET | `/api/v1/schema/` | Public | OpenAPI 3 schema |
| GET | `/api/v1/docs/` | Public | Swagger UI |

**Still to define (Phase 1):** stable validation/error response shape (JSON 404/403 bodies), login rate limits, and the CSRF bootstrap endpoint for the SPA.

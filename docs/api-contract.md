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
| Throttling | anon 60/min, user 600/min; scopes `auth` 10/min, `inquiries` 30/h, `messages` 300/h (DEC-67), `listing_writes` 120/h, `uploads` 60/h (DEC-36) |
| Time | ISO 8601 with offset. Stored in UTC, rendered in `Africa/Kigali` |
| Money | Decimal strings in RWF (e.g. `"150000.00"`), never floats |

### Implemented endpoints
| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/api/v1/health/` | Public | `{status: ok\|degraded, database: ok\|unavailable, version, time}`. HTTP 503 when the database is unavailable |
| GET | `/api/v1/health/client/` | Staff | `{remote_addr, x_forwarded_for, x_nf_client_connection_ip, signed_proxy, throttle_identity}` for the caller only; verifies proxy settings after deployment (DEC-59) |
| GET | `/monitoring/overview/` | System admin | Totals and system health (DEC-60) |
| GET | `/monitoring/report/` | System admin | Livestock by species, growing crops, farms by district |
| GET | `/monitoring/accounts/` | System admin | Paginated; filters `status`, `role`, `email_verified`, `q` |
| POST | `/monitoring/accounts/{id}/decision/` | System admin | `{decision: approve\|reject}`; emails the person. 409 if already decided |
| GET | `/monitoring/farms/` | System admin | Paginated; filters `farm_type`, `q`. No finance or notes |
| GET | `/monitoring/reviews/` | System admin | Shops and transport companies together, paginated. `status` (`waiting`, default, longest waiting first; or `reviewed`, newest first), `kind` (`shop`\|`transport`), `q` (name, place, owner). Items: `{kind, id, name, description, seller_type, vehicle_types, district, province, owner{full_name, email, email_verified, phone_number}, reviewed, reviewed_at, reviewed_by, suspended, created_at, history[{approved, note, decided_by, decided_at}]}`. `id` is unique per `kind` (DEC-64) |
| POST | `/monitoring/reviews/{shop\|transport}/{id}/decision/` | System admin | `{decision: approve\|remove, note?}` (note ≤ 500). 409 if it already is in that state |
| GET | `/monitoring/cooperatives/` | System admin | Paginated; filters `status` (`pending`\|`approved`\|`rejected`), `suspended`, `q`. Application, applicant's contact details, the decision and totals (`members`, `managers`, `join_requests`, `centres`, `announcements`); never who the members are (DEC-65) |
| POST | `/monitoring/cooperatives/{id}/decision/` | System admin | `{decision: approve\|reject, note?}` (note ≤ 500, sent to the applicant by email). Approving makes the applicant manager. 409 if already decided |
| POST | `/monitoring/cooperatives/{id}/suspension/` | System admin | `{suspended: true\|false}`. Approved cooperatives only (else 404); 409 if already in that state |
| GET | `/monitoring/role-requests/` | System admin | Paginated; filter `status`. The person's contact details, current roles, wanted role, reason and decision (DEC-66) |
| POST | `/monitoring/role-requests/{id}/decision/` | System admin | `{decision: approve\|reject, note?}`; emails the person. Approval adds the role. 409 if already decided |
| GET | `/api/v1/schema/`, `/api/v1/docs/` | Public | OpenAPI 3 schema / Swagger UI |
| GET | `/auth/csrf/` | Public | Sets the `csrftoken` cookie |
| POST | `/auth/register/` | Public, CSRF, `auth` throttle | Email, password, first/last name, optional phone, language, roles. Creates a **pending** user (DEC-61) and sends the verification email; no session. 201 + profile |
| POST | `/auth/login/` | Public, CSRF, `auth` throttle | 200 + profile. Generic `{"detail": "Invalid email or password."}` on failure; 403 with the reason when the registration is pending or rejected |
| POST | `/auth/logout/` | Session | 204 |
| GET / PATCH | `/auth/me/` | Session | Own profile. Email, `is_system_admin` and `portals` (`system`, `user`, `transport`, `coop`; DEC-63/65) are read-only; `roles` is read-only too (DEC-66); changing `phone_number` clears its verification |
| GET | `/auth/me/role-requests/` | Session | My requests, newest first: `{id, role, reason, status, decision_note, created_at, decided_at}` (DEC-66) |
| POST | `/auth/me/role-requests/` | Session | `{role, reason?}`. 400 if I have the role or a request for it is waiting; 403 for system admins |
| POST | `/auth/password/change/` | Session, `auth` throttle | `current_password`, `new_password`. Keeps the current session; other sessions are invalidated |
| POST | `/auth/password/reset/` | Public, CSRF, `auth` throttle | Always 200 with the same message (no account enumeration) |
| POST | `/auth/password/reset/confirm/` | Public, CSRF, `auth` throttle | `uid`, `token`, `new_password`. Single use, 2-hour expiry; also confirms the email |
| POST | `/auth/email/verify/` | Public, `auth` throttle | `token` (3-day expiry, bound to the address). Idempotent |
| POST | `/auth/email/verify/resend/` | Session, `auth` throttle | Re-sends the verification email |
| GET | `/locations/?level=province` or `?parent=<id>` | Public (since Phase 4, DEC-38) | `[{id, name, level, parent, has_children}]`; one of the filters is required |
| GET / POST | `/farms/` | Session | My farms (paginated; `page_size` ≤ 100), each with `my_role` and `member_count`. Filter: `farm_type`, comma-separated (`crop,mixed`). POST creates a farm and makes the creator its owner |
| GET / PATCH / DELETE | `/farms/{id}/` | Member / owner+manager / owner | DELETE archives (204). Non-members get 404 |
| GET / POST | `/farms/{id}/members/` | Member / owner+manager | POST `{email, role}` adds an existing user with a confirmed email |
| PATCH / DELETE | `/farms/{id}/members/{membership_id}/` | Owner / per DEC-15 | Change role / remove or leave. Last-owner safeguard returns 400 |
| GET | `/farms/{id}/dashboard/` | Member | Derived figures (DEC-23): `today` (Kigali), `plots {count, total_area_hectares}`, `activities {total, due_today, overdue, upcoming, done_last_30_days}`, `agenda` (planned, today + 6 days), `overdue`, `my_role`, and `finance` (last 30 days + `all_time_transaction_count`), which is **null for workers** |
| GET / POST | `/farms/{id}/plots/` | Member / owner+manager | Active plots (paginated). Body: `name`, `area_value` (> 0, ≤ 4 decimals), `area_unit` (`hectare`\|`are`\|`square_metre`), `notes`. Response adds `area_hectares` |
| GET / PATCH / DELETE | `/farms/{id}/plots/{plot_id}/` | Member / owner+manager / owner+manager | DELETE archives (204) |
| GET / POST | `/farms/{id}/activities/` | Member / member | Filters: `status`, `category`, `plot`, `date_from`, `date_to`, `ordering` (`date`\|`-date`, default `-date`). Body: `title`, `category`, `date`, `status` (default `planned`), `plot` (same farm, not archived), `details`. `completed_at` is set by the server |
| GET / PATCH / DELETE | `/farms/{id}/activities/{activity_id}/` | Member / per DEC-21 / per DEC-21 | Workers: own activities, or `status` only on others' |
| GET / POST | `/farms/{id}/transactions/` | Owner+manager | Active (non-voided) entries, newest first. Filters: `kind`, `category`, `plot`, `planting_cycle`, `date_from`, `date_to`. Body: `kind`, `category` (must match the kind), `amount_rwf` (decimal string > 0, 2 decimals), `date`, `description`, `plot`, `planting_cycle` (same farm; fills `plot` from the cycle, and a different plot → 400). Response adds `source` (`manual`\|`crop_input`\|`livestock`) and `origin` (`{kind: planting_cycle\|animal\|batch, id, label}` or null; health and feeding costs link to their animal or batch) |
| GET / PATCH / DELETE | `/farms/{id}/transactions/{transaction_id}/` | Owner+manager | PATCH corrects (audit-logged); DELETE **voids** (204): kept, excluded from lists and totals. Entries with `source` other than `manual` return 400: change them through their source record |
| GET | `/farms/{id}/financial-summary/` | Owner+manager | `date_from`/`date_to` (inclusive, ≤ 5 years; default last 30 days). `{currency, date_from, date_to, income, expense, net, transaction_count, by_category[{kind, category, total, count}]}`; money as decimal strings |
| GET | `/finance/transactions/` | Session | Entries of all farms I own or manage, each with `farm {id, name}`. Filters: `farm`, `farm_type` (one or more, `crop,mixed`), `kind`, `date_from`, `date_to`. Worker on that farm 403, not a member 404 (DEC-63) |
| GET | `/finance/summary/` | Session | Same shape and default dates as `financial-summary`, for the same farms. Filters: `farm`, `farm_type`, `date_from`, `date_to` |
| GET / POST | `/farms/{id}/crop-types/` | Member / owner+manager | Unpaginated list: catalog (`custom: false`) plus the farm's own types. POST `{name, category}` adds a farm crop; names are unique across catalog and farm (case-insensitive) |
| PATCH / DELETE | `/farms/{id}/crop-types/{crop_type_id}/` | Owner+manager | Farm's own types only (catalog → 403). DELETE of a used type → 400 |
| GET / POST | `/farms/{id}/planting-cycles/` | Member / owner+manager | Filters: `status`, `plot`, `crop_type`, `season_year`, `season`. Body: `crop_type`, `plot`, `variety`, `season_year` + `season` (both or neither), `planting_date`, `expected_harvest_date`, `ended_on`, `status` (`planned`\|`growing`\|`harvested`\|`failed`), `notes`. Response adds `season_label`, `input_count`, `harvest_count`, `harvest_totals` (per unit, never summed across units) and `finance` (`recorded_cost`, `recorded_income`, `profit`, `entry_count`; null for workers) |
| GET / PATCH / DELETE | `/farms/{id}/planting-cycles/{cycle_id}/` | Member / owner+manager / owner+manager | Plot is locked once inputs or harvests exist. DELETE only for cycles without inputs, harvests or Finance entries (400 otherwise) |
| GET / POST | `/farms/{id}/planting-cycles/{cycle_id}/inputs/` | Member / member | Body: `date`, `input_type`, `product_name`, `quantity` (> 0, 3 decimals), `unit`, `notes`, optional `cost_rwf` (owner/manager only). A cost creates one linked Finance expense (DEC-25). `cost_rwf` is omitted from responses for workers |
| GET / PATCH / DELETE | `/farms/{id}/planting-cycles/{cycle_id}/inputs/{input_id}/` | Member / per DEC-24 | PATCH `cost_rwf` updates the linked entry (null voids it). DELETE voids the linked entry and removes the input |
| GET / POST | `/farms/{id}/planting-cycles/{cycle_id}/harvests/` | Member / member | Body: `date` (not before planting), `quantity` (> 0), `unit` (`kg`\|`tonne`\|`bag`\|`crate`\|`bunch`\|`piece`), `notes` |
| PATCH / DELETE | `/farms/{id}/planting-cycles/{cycle_id}/harvests/{harvest_id}/` | Owner+manager, or the worker who recorded it | |
| GET | `/farms/{id}/crop-summary/` | Owner+manager | `season_year`, `season` filters. `{totals, harvest_by_crop, cycles, seasons}`; only Finance entries linked to cycles count |
| GET / POST | `/farms/{id}/species/` | Member / owner+manager | Unpaginated catalog (`custom: false`) + farm species. POST `{name, default_tracking}` |
| PATCH / DELETE | `/farms/{id}/species/{species_id}/` | Owner+manager | Farm's own only (catalog → 403); used species → 400 |
| GET / POST | `/farms/{id}/animals/` | Member / owner+manager | Filters: `status` (default `active`; `all` or a status), `species`, `sex`, `q`. POST: `species`, `tag` (unique per farm), `name`, `breed`, `sex`, `birth_date`, `birth_date_estimated`, `mother` (same farm, species, female), `notes`, and the arrival: `origin` (`purchase`\|`birth`\|`transfer_in`), `arrived_on`, `price_rwf` (purchase only). Response: `status`, `arrival`, `departure` (movements; `price_rwf` for owners/managers only) |
| GET / PATCH / DELETE | `/farms/{id}/animals/{animal_id}/` | Member / owner+manager / owner+manager | DELETE only without a departure (voids the purchase entry) |
| GET / POST | `/farms/{id}/animals/{animal_id}/movements/` | Member / per DEC-27 | POST a departure: `movement_type` (`sale`\|`death`\|`slaughter`\|`transfer_out`), `date`, `price_rwf` (sale), `notes`. Sets the animal's status |
| PATCH / DELETE | `/farms/{id}/animals/{animal_id}/movements/{movement_id}/` | Owner+manager | PATCH `date`, `notes`, `price_rwf`. DELETE of the departure brings the animal back; the arrival can't be deleted |
| GET / POST | `/farms/{id}/batches/` | Member / owner+manager | Filters: `species`, `active=true`. POST: `species`, `name` (unique per farm), `purpose`, `started_on`, `notes`, `origin`, `initial_count`, `price_rwf`. Response: `current_count` (sum of movements), `movement_count` |
| GET / PATCH / DELETE | `/farms/{id}/batches/{batch_id}/` | Member / owner+manager / owner+manager | PATCH name, purpose, notes. DELETE only with no movement besides the first |
| GET / POST | `/farms/{id}/batches/{batch_id}/movements/` | Member / per DEC-27 | POST `movement_type`, `date` (not before start, not in the future), `count`, `direction` (`increase`\|`decrease`, corrections only), `price_rwf` (purchase/sale), `notes`. 400 if the count would go below zero |
| PATCH / DELETE | `/farms/{id}/batches/{batch_id}/movements/{movement_id}/` | Owner+manager | PATCH `date`, `count`, `notes`, `price_rwf`, re-checked against zero |
| GET | `/farms/{id}/livestock-summary/` | Member | `{by_species[{species, animals, in_batches, total}], head_count, animals, active_batches, last_30_days{type: count}}` |
| GET / POST | `/farms/{id}/health-records/` | Member / member | Filters: `animal`, `batch`, `date_from`, `date_to`, `kind`. Body: `animal` **or** `batch`, `date`, `kind` (`vaccination`\|`deworming`\|`treatment`\|`illness`\|`injury`\|`checkup`\|`other`), `title`, `given_by`, `next_due_date` (after `date`), `notes`, `cost_rwf` (owner/manager → veterinary expense). Response adds `target`, `reminder_open` |
| GET / PATCH / DELETE | `/farms/{id}/health-records/{record_id}/` | Member / per DEC-30 | Target is read-only after creation. DELETE voids a linked cost |
| POST | `/farms/{id}/health-records/{record_id}/resolve-reminder/` | Member | Dismiss the reminder (204) |
| GET / POST | `/farms/{id}/feeding-records/` (+ `/{record_id}/`) | Member / per DEC-30 | `animal`\|`batch`, `date`, `feed`, `quantity` (> 0), `unit` (`kg`\|`bag`\|`litre`\|`bale`\|`bundle`), `notes`, `cost_rwf` (→ feed expense) |
| GET / POST | `/farms/{id}/production-records/` (+ `/{record_id}/`) | Member / per DEC-30 | `animal`\|`batch`, `date`, `product` (`milk`\|`eggs`\|`meat`\|`manure`\|`other`), `quantity`, `unit` (must suit the product), `notes`. Filter `product` |
| GET / POST | `/farms/{id}/breeding-records/` (+ `/{record_id}/`, `/{record_id}/resolve-reminder/`) | Member / per DEC-30 | `animal` (female), `date`, `method` (`natural`\|`ai`), `sire` (male, same species) or `sire_details`, `expected_birth_date` (defaults from species gestation), `outcome` (`pending`\|`born`\|`not_pregnant`\|`lost`), `outcome_date` (required unless pending), `offspring_count` |
| GET | `/farms/{id}/care-reminders/?days=30` | Member | Open reminders due within `days` (≤ 366) plus overdue: `[{type: health\|birth, record_id, due_date, kind, title, target, overdue}]` |
| GET | `/farms/{id}/care-summary/` | Member | `animal` or `batch` (optional), `date_from`/`date_to` (default last 30 days): `{production[{product, unit, quantity}], feed[{feed, unit, quantity}], health_events, costs{feed, health, total} or null for workers}` |
| GET | `/marketplace/listings/` | Public | Published listings of shops that are not suspended. Filters: `q` (words in title/description), `category` (a category, or `produce`/`inputs`), `province`, `district`, `seller`, `price_min`, `price_max`, `ordering` (`newest`\|`price`\|`-price`). Public projection: `{id, title, description, category, quantity, unit, price_rwf (per unit), location{district, province}, photos[{id, url, width, height}], published_at, seller{id, shop_name, reviewed}}` |
| GET | `/marketplace/listings/{id}/` | Public | Same projection; 404 unless published |
| GET | `/marketplace/sellers/{id}/` | Public | `{id, shop_name, seller_type, description, reviewed, location, member_since, listing_count}` |
| GET / POST / PATCH | `/marketplace/me/profile/` | Session (POST: confirmed email) | Own shop: `shop_name`, `seller_type` (`producer`\|`supplier`\|`both`), `district`, `description`; read-only `review_status`, `suspended` |
| GET / POST | `/marketplace/me/listings/` | Session + own shop | Own listings (all statuses). Body: `title`, `category` (allowed for the shop type), `description`, `quantity`, `unit`, `price_rwf`, `district`, `status` (`draft`\|`published`\|`closed`), optional `source_cycle`\|`source_batch`\|`source_animal` (own farms only). Response adds `source` (private) and `inquiry_count` |
| GET / PATCH / DELETE | `/marketplace/me/listings/{id}/` | Owner | Other users get 404. DELETE only without inquiries. From Phase 5, `quantity` is the available stock (≥ 0; > 0 to create): a PATCH with a new value records a stock adjustment (DEC-41) |
| POST / DELETE | `/marketplace/me/listings/{id}/photos/` (+ `/{photo_id}/`) | Owner | multipart `image`; JPEG/PNG/WebP, ≤ 5 MB, ≤ 5 photos; re-encoded without metadata (DEC-35) |
| GET | `/marketplace/me/listing-sources/` | Session | Own farms' planting cycles, batches and active animals (owner/manager farms) |
| POST | `/marketplace/listings/{id}/inquiries/` | Session + confirmed email | `{message, quantity_wanted?}`; 400 on own listing or if an open inquiry exists (returns its id in `inquiry`) |
| GET | `/marketplace/inquiries/?role=buying\|selling&status=&listing=` | Session | Participant's inquiries: `{id, listing{id, title, photo, unit, price_rwf, status}, role, counterpart, status, quantity_wanted, unread, last_message_at, preview{kind: message\|offer, from_me, text}, …}`. `preview` is in the list only (DEC-67) |
| GET | `/marketplace/inquiries/{id}/` | Participants | Adds `messages[{id, from_me, sender, body, forwarded, reply_to{id, from_me, sender, body}\|null, reactions[{emoji, from_me}], created_at}]`; marks it read. Others: 404 |
| POST | `/marketplace/inquiries/{id}/messages/`, `/close/` | Participants | Reply (`{message}` ≤ 2,000 characters, optional `reply_to`: a message id in this chat) / close. Closing records no sale. Instead of `message`, `forward: {chat: product\|transport, message: id}` copies a message the user can read (400 otherwise); the endpoints that start an inquiry or a transport chat accept it too (DEC-71) |
| POST | `/marketplace/inquiries/{id}/messages/{id}/reaction/`, `/transport/chats/{id}/messages/{id}/reaction/` | Participants | `{emoji}`: 👍 ❤️ 😂 😮 😢 🙏, or `null` to remove one's own. Returns the chat. 400 if the inquiry is closed, 403 if the company is suspended |
| GET | `/marketplace/notifications/` | Session | `{buying, selling, total}` unread inquiries, plus `orders{buying, selling, total}`: orders waiting for the user (seller: confirmed, to hand over; buyer: handed over, to confirm) |
| GET | `/marketplace/inquiries/{id}/` (Phase 5 additions) | Participants | Adds `available_quantity` and `offers[{id, from_me, proposed_by, quantity, unit_price_rwf, total_rwf, note, status, can_respond, order, created_at, responded_at}]` |
| POST | `/marketplace/inquiries/{id}/offers/` | Participants + confirmed email | `{quantity, unit_price_rwf, note?}`. 400 if more than available; 409 if the inquiry is closed or the listing isn't published. Returns the inquiry |
| POST | `/marketplace/offers/{id}/accept/` | The party who did **not** propose it | Creates the order and reserves stock: **201** with the order; repeating returns **200** with the same order. 403 on own offer, 409 if no longer pending, 400 if stock is short |
| POST | `/marketplace/offers/{id}/decline/`, `/withdraw/` | Other party / proposer | Returns the inquiry. 403 for the wrong side, 409 if not pending |
| GET | `/marketplace/orders/?role=buying\|selling&status=` | Session | `{id, role, counterpart, listing, inquiry, title, category, unit, quantity, unit_price_rwf, total_rwf, status, paid_offline, needs_action, created_at, updated_at}` |
| GET | `/marketplace/orders/{id}/` | Buyer and seller | Adds `terms`, timestamps, `cancel_reason`, `events[{event, by (me\|buyer\|seller), from_status, to_status, note, created_at}]`, `actions` (what the caller may do now) and `finance` (the caller's own linked entry or null). Others: 404 |
| POST | `/marketplace/orders/{id}/fulfil/` (seller), `/complete/` (buyer), `/cancel/` (either, `{reason}` 3–500 characters), `/paid/` (seller, `{paid: bool}`) | Order parties | Returns the order. Same-state repeats: 200 with no new event. Invalid transitions: 409. Wrong side: 403 |
| POST / DELETE | `/marketplace/orders/{id}/finance/` | Order parties; farm owner/manager | POST `{farm}` records the completed order in that farm (seller: income, buyer: expense). Same farm again: 200; another farm: 409; not a member: 404; worker: 403. DELETE voids the caller's entry |
| GET / POST | `/marketplace/me/listings/{id}/stock/` | Listing owner | GET: movements newest first `{id, kind, quantity_change, balance_after, order, note, created_at}`. POST `{kind: restock\|adjustment, quantity_change, note?}`: a restock must be positive, an adjustment may be negative, and the result can't go below 0 (400) |

**Transport (Phase 6a, DEC-44 to DEC-46)**

| Method | Path | Access | Notes |
|---|---|---|---|
| GET | `/transport/providers/?district=&vehicle=&q=` | Public | Providers that are not suspended: `{id, business_name, description, base_district, service_districts[], vehicle_types[], max_load_kg, accepting_requests, reviewed}`. No contact details |
| GET | `/transport/providers/{id}/` | Public | Same projection; 404 if suspended |
| GET / POST / PATCH | `/transport/me/provider/` | Session (POST: confirmed email) | Own profile: `business_name`, `description`, `base_district`, `service_districts` (1–30 ids), `vehicle_types` (≥ 1), `max_load_kg`, `accepting_requests`; read-only `review_status`, `suspended`, `base_district_name` |
| POST | `/transport/providers/{id}/requests/` | Session + confirmed email | `{pickup_district, pickup_details?, dropoff_district, dropoff_details?, preferred_date, load_description, load_weight_kg?, order?}`. 400 if neither district is served, the date is past, or `order` isn't yours; 409 if the provider isn't taking requests |
| GET | `/transport/requests/?role=requester\|provider&status=` | Session | `{id, role, counterpart, pickup_district, dropoff_district, preferred_date, load_description, status, quote_rwf, needs_action, …}` |
| GET | `/transport/requests/{id}/` | Requester and provider | Adds details, `provider`, `order` (only for parties to the order), quote, timestamps, `close_reason`, `events[]`, `actions[]`, `finance` (caller's own entry). Others: 404 |
| POST | `/transport/requests/{id}/quote/` (`{price_rwf, note?}`), `/decline/` (`{reason}`), `/pickup/`, `/deliver/` | Provider | 403 for the requester, 409 for invalid transitions |
| POST | `/transport/requests/{id}/accept/`, `/cancel/` (`{reason}`) | Requester (provider may cancel once scheduled) | Same rules |
| POST / DELETE | `/transport/requests/{id}/finance/` | Parties; farm owner/manager | As for orders: `{farm}`; same farm again 200, another farm 409, non-member 404, worker 403; DELETE voids |
| GET | `/transport/notifications/` | Session | `{provider, requester, total}`: requests waiting for the user, plus `messages{requester, provider}`: unread transport chats |
| GET | `/transport/chats/?role=requester\|provider&provider=` | Session | My chats (DEC-68): `{id, role, counterpart, provider{id, business_name, accepting_requests, suspended}, unread, last_message_at, preview{kind: message\|request, from_me, text}, …}` |
| GET | `/transport/chats/{id}/` | Customer and company | Adds `messages[]` and `requests[]` (the newest 50 between the two, as in the request detail); marks it read. Others: 404 |
| POST | `/transport/providers/{id}/messages/` | Session + confirmed email | `{message}`: starts the chat or continues it. 400 for the own company, 404 if suspended |
| POST | `/transport/chats/{id}/messages/` | Customer and company | `{message, reply_to?}` or `{forward}`, as for inquiries. 403 while the company is suspended |
| GET | `/transport/me/dashboard/` | Signed in | My transport business: profile, job counts, last 30 days, next jobs. 404 without a profile (DEC-62) |
| GET | `/transport/requests/?order={id}` | Signed in | Only the requests I sent for that marketplace order |

**Community (Phase 6b, DEC-47 to DEC-50)**

| Method | Path | Access | Notes |
|---|---|---|---|
| GET | `/community/me/` | Session | `{is_moderator, expert_field, open_reports}` (`open_reports` only for moderators) |
| GET | `/community/articles/?q=&topic=&language=` | Public | Published, not hidden: `{id, title, summary, topics, language, language_reviewed, author{name, expert_field}, mine, published_at, updated_at}` |
| GET | `/community/articles/{id}/` | Public | Adds `body` (plain text) |
| GET / POST | `/community/me/articles/` | Active experts (else 403) | Own articles, all statuses, plus `status`, `hidden`, `hidden_reason`. POST `{title, summary, body, topics (1–3), language, status}` |
| GET / PATCH | `/community/me/articles/{id}/` | Author | 404 for others; 403 if hidden. Text edits clear a Kinyarwanda review |
| GET / POST | `/community/questions/?q=&topic=&language=&unanswered=1` | GET public; POST confirmed email | POST `{title, body, topics, language?}` |
| GET / PATCH | `/community/questions/{id}/` | GET public; PATCH author | Adds `body` and `answers[]` (not hidden) |
| POST | `/community/questions/{id}/answers/` | Confirmed email | `{body, language?}`; 404 if the question is hidden |
| PATCH | `/community/answers/{id}/` | Author | `{body}` |
| POST | `/community/{articles\|questions\|answers}/{id}/report/` | Confirmed email | `{reason, note?}`. 201 new, 200 if your report is already open, 400 on own content |
| GET | `/community/moderation/queue/` | Staff (else 403) | Items with open reports: `{kind, id, question_id, title, excerpt, author, language, hidden, hidden_reason, open_reports, reports[{reason, note, created_at}]}` |
| POST | `/community/moderation/{article\|question\|answer}/{id}/` | Staff | `{action: hide\|restore\|dismiss\|language_reviewed, reason}`; hide needs a reason |
| GET | `/community/moderation/log/` | Staff | `{id, action, kind, item_id, moderator, reason, created_at}`, newest first |
| GET | `/cooperatives/?district=&q=` | Signed in | Approved cooperatives, paginated: `{id, name, description, district{id, name, province}, my_status}` (`pending`, `active` or null) |
| POST | `/cooperatives/` | Confirmed email | Apply: `{name, district, description?, address?, registration_number?}`. One pending application per person |
| GET | `/cooperatives/mine/` | Signed in | `{memberships[{cooperative_id, name, district, role, status, suspended, pending_requests}], applications[{id, name, status, decision_note, created_at}]}`; `pending_requests` only for managers |
| POST | `/cooperatives/{id}/join/` | Confirmed email | `{district}`; 400 if already asked or a member |
| POST | `/cooperatives/{id}/leave/` | Member or asked to join | 204; 400 for the last manager |
| GET | `/cooperatives/{id}/` | Member (else 404) | Details, `centres[]`, `my_role` |
| GET | `/cooperatives/{id}/announcements/` | Member | Newest first, paginated: `{id, title, body, created_at, updated_at}` |
| GET / PATCH | `/cooperatives/{id}/manage/` | Manager (members 403, others 404) | Counts and details. PATCH `{description, district, address}`; the approved name and registration number are fixed |
| GET | `/cooperatives/{id}/manage/members/?status=&q=` | Manager | `status` `active` (default) or `pending`. Exactly `{id, name, phone_number, district, role, status, requested_at, is_me}` |
| POST | `/cooperatives/{id}/manage/members/{id}/decision/` | Manager | `{decision: approve\|reject}`; 409 if already a member |
| PATCH / DELETE | `/cooperatives/{id}/manage/members/{id}/` | Manager | `{role: manager\|member}`; DELETE removes. 400 for the last manager |
| GET / POST | `/cooperatives/{id}/manage/centres/` | Manager | `{name, district, address}` |
| PATCH / DELETE | `/cooperatives/{id}/manage/centres/{id}/` | Manager | DELETE archives |
| POST | `/cooperatives/{id}/manage/announcements/` | Manager | `{title, body}` (≤ 120, ≤ 3000) |
| PATCH / DELETE | `/cooperatives/{id}/manage/announcements/{id}/` | Manager | DELETE archives |

Paths above are relative to `/api/v1`. The authoritative contract is the generated schema at `/api/v1/schema/`.

Farm-record endpoints (Phase 2) resolve the farm through the caller's membership first, so non-members get 404 on every method, and record ids from other farms get 404 too. Workers get 403 on finance endpoints. Invalid filter values (unknown choice, malformed date, `date_from` after `date_to`) return 400.

### Inactivity (DEC-69)
A session ends after `idle_timeout_seconds` (in the `/auth/me/` profile, read-only) without activity; the next request is answered as signed out (403). Clients that refresh in the background send `X-Idle-Seconds`, the seconds since the user last did something, with every request. A request without it counts as activity.

### Error shape (stable from Phase 1)
- Field validation: HTTP 400 `{"<field>": ["message", ...]}`. Cross-field or general errors use `{"detail": "message"}`.
- 401/403: `{"detail": "..."}`. Signed-out requests to session endpoints return **403** (DRF session authentication has no `WWW-Authenticate` challenge).
- 404: `{"detail": "Not found."}`, also for unknown `/api/` paths when `DEBUG` is off.
- 429: `{"detail": "Request was throttled..."}` (`auth` scope: 10/min per client).

# Proposed database design (conceptual)

The uploaded scope describes *features*, not a schema. Every entity here is a proposed implementation structure to be validated against real workflows.

## 1. Account and permissions
| Entity | Essential fields and links | Integrity notes |
|---|---|---|
| User | id, email/phone login field(s), password hash, active flags, timestamps | Use Django authentication securely; no plaintext passwords |
| UserRole | user_id, role_code | Unique per user/role |
| UserProfile | user_id, display_name, preferred_language, contact details | Keep optional personal data minimal |
| Farm | id, name, farm_type, address/location fields, created_by | Owner must have a membership |
| FarmMembership | user_id, farm_id, role(owner/manager/worker), status | Unique active membership constraints; backend authorization |

## 2. Crop farming
| Entity | Essential fields and links | Integrity notes |
|---|---|---|
| Field | farm_id, name, area_value, area_unit, location | Positive area, user-selected units |
| CropType | name, category | Configurable catalog |
| PlantingCycle | farm_id, field_id, crop_type_id, variety, start, expected_harvest, actual_end, status, season | Field must belong to same farm |
| CropActivity | cycle_id, type, date, notes, quantity, unit, cost | Check field/cycle permissions |
| Harvest | cycle_id, harvest_date, amount, unit, recorded_by | Positive quantity; repeated harvests allowed |

## 3. Livestock
| Entity | Essential fields and links | Integrity notes |
|---|---|---|
| Animal | farm_id, species, tag, sex, breed, birth_date, status | Optional unique tag within farm |
| AnimalBatch | farm_id, species, batch_code, initial_count, current_count, status | Count derived/validated by movements |
| AnimalEvent | animal_id OR batch_id, event_type, date, details, count_delta | Exactly one animal/batch target |
| HealthRecord | animal_id OR batch_id, event_date, category, practitioner_notes | Farm-scoped access |
| Vaccination | animal_id OR batch_id, vaccine, given_at, next_due_at | Trigger upcoming reminders |
| FeedingRecord | animal_id OR batch_id, feed_type, quantity, unit, cost, date | Decimal quantities and RWF costs |
| BreedingRecord | subject_animal_id or batch_id, event_date, expected_birth, outcome | Species-specific rules later |
| ProductionRecord | animal_id OR batch_id, product_type, quantity, unit, date | No negative production quantities |

**Modeling warning:** Batch operations need a movement/event ledger for purchase, sale, death, transfer and correction, so current counts are explainable rather than randomly overwritten. Exact schema may evolve in Phase 3.

## 4. Finance
| Entity | Essential fields and links | Integrity notes |
|---|---|---|
| FinancialTransaction | farm_id, kind(income/expense), category, amount_rwf, date, notes, linked_source(optional) | Decimal money; avoid duplicate postings |
| FinancialCategory | code, name, direction | Category dictionary |

## 5. Marketplace and agricultural inputs
| Entity | Essential fields and links | Integrity notes |
|---|---|---|
| SellerProfile | user_id, shop_name, business_type, public_contact | Independent from private farm membership |
| SupplierProfile | seller_profile_id, supply_types, region | Optional business verification later |
| Listing | seller_id, source_farm_id(optional), category, title, description, quantity, unit, asking_price_rwf, location, visibility, status | Public projection and seller authorization |
| ListingImage | listing_id, file_ref, order | Safe uploads / storage controls |
| Inquiry | listing_id, buyer_id, seller_id, question, status, timestamps | Only buyer/seller can read private thread |
| Order | buyer_id, seller_id, status, totals, timestamps | **Later** |
| OrderItem | order_id, listing_id, quantity, unit, agreed_price_rwf | **Later**, immutable commercial snapshot |

## 6. Expansion entities
| Domain | Suggested entities |
|---|---|
| Logistics | TransportProvider, TransportService, TransportRequest, DeliveryEvent |
| Community | KnowledgeArticle, Discussion, Comment, ModerationReport |
| Cooperative | Cooperative, CooperativeMembership, CollectionCentre, Announcement (implemented, §7i); SharedResource later |
| Notifications | Notification, Task, ReminderRule |
| Platform | AuditLog, Attachment, Category, LocaleTranslation |

## 7. Relationship summary
- User M:N Farm via FarmMembership.
- Farm 1:N Field, PlantingCycle, Animal, AnimalBatch, FinancialTransaction.
- Field 1:N PlantingCycle; PlantingCycle 1:N CropActivity and Harvest.
- Animal/Batch 1:N health, feeding, breeding and production records.
- User 1:N SellerProfile? **Recommend 1:1 initially**; support business growth through a separate seller organization later.
- SellerProfile 1:N Listing; Listing 1:N Inquiry; Inquiry links buyer User and seller.
- Farm/private data is separated from public listing/read models.

## 7a. Implemented so far (Phase 2)
- `Field` is implemented as **`farms.Plot`** (`area_value` + `area_unit`, archived instead of deleted). `PlantingCycle` (Phase 3) should reference it.
- A general **`farms.FarmActivity`** (farm-level work and planned tasks, optional plot) exists. Phase 3's `CropActivity`/care records should decide whether to reuse or link to it rather than duplicate it.
- `FinancialTransaction` is **`farms.FinancialTransaction`** with `amount_rwf`, an optional plot and `voided_at`. `FinancialCategory` is a fixed code-level list for now, and `linked_source` is not implemented yet (no automatic postings).
- See DEC-22 and DEC-23 in `decisions.md`, and migration `farms.0002_plots_activities_transactions`.

## 7b. Implemented in Phase 3a (crops)
- `crops.CropType` (catalog rows have no farm; farm rows are private to the farm), `crops.PlantingCycle` (farm, plot, crop type, variety, season year + A/B/C, dates, status), `crops.CropInput` (quantity + unit; cost held by its linked `FinancialTransaction`, one-to-one) and `crops.Harvest` (quantity + unit, repeated harvests allowed).
- `farms.FinancialTransaction` gained `planting_cycle` (optional FK) and `source` (`manual` or `crop_input`). This implements the conceptual `linked_source` for crop inputs.
- Database constraints: positive quantities; valid units, statuses and categories; season given as both year and letter or neither; expected harvest and end dates not before planting. All farm links use PROTECT.
- Migrations: `crops.0001_initial`, `crops.0002_seed_crop_catalog` (data migration with frozen list, reversible), `farms.0003_transaction_source_and_cycle`. A forward → backward → forward run was checked on a scratch database.
- `CropActivity` from §2 is covered by `CropInput` (inputs with quantities) plus the general `farms.FarmActivity` (labour and other work).

## 7c. Implemented in Phase 3b (livestock register)
- `livestock.Species` (catalog/farm, default tracking), `livestock.Animal` (tag unique per farm, sex, birth date + estimate flag, mother, status), `livestock.AnimalBatch` (name unique per farm, purpose, start date) and `livestock.LivestockMovement`. The movement is the ledger the §3 modeling warning asks for: signed `count_change` with type/sign constraints, exactly one target, one arrival and at most one departure per animal, and an optional one-to-one Finance entry.
- Batch counts are derived (sum of movements). The conceptual `AnimalBatch.initial_count/current_count` fields are deliberately **not** stored.
- `AnimalEvent` from §3 is split: arrivals/departures/count changes are `LivestockMovement` (3b); health, vaccination, feeding, breeding and production records come in 3c.
- `farms.FinancialTransaction`: new expense category `livestock_purchase` and source `livestock`.
- Migrations: `farms.0004_livestock_category_and_source`, `livestock.0001_initial`, `livestock.0002_seed_species` (reversible data migration). A forward → backward → forward run was checked on a scratch database.

## 7d. Implemented in Phase 3c (animal care)
- `livestock.HealthRecord` (kind incl. vaccination, title, given by, `next_due_date`, `reminder_resolved_at`, cost via one-to-one Finance entry), `livestock.FeedingRecord` (feed, quantity + unit, cost via Finance), `livestock.ProductionRecord` (product, quantity + unit) and `livestock.BreedingRecord` (female animal, method, sire or sire details, expected birth, outcome, offspring count). All share an abstract `CareRecord` (farm, date, notes, author) with "exactly one of animal/batch" constraints, positive quantities and valid choices. Targets use PROTECT.
- `Vaccination` from §3 is a `HealthRecord` kind. `Task`/`ReminderRule` from §6 are not stored: reminders are derived from due dates (DEC-32).
- `livestock.Species.gestation_days` (seeded for 5 catalog species).
- Migrations: `farms.0005_transaction_source_label` (choice label only), `livestock.0003_animal_care`, `livestock.0004_seed_gestation` (reversible). A forward → backward → forward run was checked on a scratch database.

## 7e. Implemented in Phase 4 (marketplace)
- `marketplace.SellerProfile` (1:1 with user; shop name unique case-insensitively; type; district; review status/at/by; suspended_at), `marketplace.Listing` (seller, category, title, description, quantity + unit, `price_rwf` per unit, district, status draft/published/closed with `published_at`, optional private `source_cycle`/`source_batch`/`source_animal`, at most one), `marketplace.ListingPhoto` (re-encoded image, dimensions, position), `marketplace.Inquiry` (listing, buyer, seller, status, quantity wanted, closed at/by, last sender/message time, per-side read times; one open inquiry per buyer and listing) and `marketplace.InquiryMessage`.
- Constraints: positive quantity, price and quantity wanted; valid enums; published ⇒ `published_at`; one source at most. Inquiries and shops use PROTECT so conversations are never deleted by cascade.
- §5's `SupplierProfile` is the `seller_type` of `SellerProfile` (one shop per user, as recommended in §7). `ListingImage` is `ListingPhoto`. `Order`/`OrderItem` stay out of scope (Phase 5).
- Migration: `marketplace.0001_initial`, checked forward → backward → forward on a scratch database.

## 7f. Implemented in Phase 5 (offers, orders, stock)
- New app `commerce`: `Offer` (inquiry, proposer, quantity, `unit_price_rwf`, note, status pending/accepted/declined/countered/withdrawn, responded at/by; one pending per inquiry), `Order` (one-to-one offer; inquiry, listing, buyer, seller; snapshot of title/category/unit/quantity/unit price/total/terms; status confirmed/fulfilled/completed/cancelled with timestamps; `paid_offline_at`; one-to-one `seller_transaction` and `buyer_transaction` to Finance), `OrderEvent` (append-only audit trail) and `StockMovement` (listing ledger with `quantity_change`, `balance_after`, optional order).
- Constraints: positive amounts; valid enums; offer responded ⇔ not pending; fulfilled/completed/cancelled states need their timestamps; cancelled ⇒ never fulfilled; finance links only on completed orders; stock balance ≥ 0, sign by kind, order link only on order kinds, one reservation and one release per order. Orders, offers and movements use PROTECT towards listings, inquiries, users and Finance.
- `marketplace.Listing.quantity` is now "available" (≥ 0 instead of > 0) and is kept equal to the ledger sum. `farms.TransactionSource` gained `marketplace`.
- §5's `Order`/`OrderItem` is a single-item `Order` (one listing per order) because every order comes from one inquiry about one listing. Multi-item carts are not planned.
- Migrations: `marketplace.0002`, `farms.0006`, `commerce.0001`, `commerce.0002` (opening movement for existing listings).

## 7g. Implemented in Phase 6a (transport)
- New app `transport`: `TransportProvider` (1:1 user; business name unique case-insensitively; base district; M2M service districts; `vehicle_types` as a PostgreSQL array, non-empty; optional max load; accepting switch; review status/at/by; suspended_at), `TransportRequest` (requester, provider, optional `commerce.Order`, pickup/drop-off districts and private details, preferred date, load and weight, status, quote and note, timestamps for each step, close reason/by, one-to-one `requester_transaction`/`provider_transaction`) and `TransportEvent` (append-only audit).
- `monitoring.ReviewDecision` (DEC-64): one row per badge given or removed, for exactly one shop **or** transport company (check constraint), with note, `decided_by` and `decided_at`. Deleted with its shop or company.
- Constraints: positive quote and weight; quoted and later states need a quote; delivered needs all step dates; declined/cancelled only before pickup; finance links only when delivered; valid enums. PROTECT towards users, providers, orders and Finance.
- `farms.TransactionSource` gained `transport`. There's no location or GPS column anywhere (task 06 §2).
- §6's `TransportProvider`/`TransportRequest` match; `Vehicle` is a list of types on the provider (no per-vehicle register), and `TransportStatusUpdate` is `TransportEvent`.
- `TransportChat` (DEC-68): customer and provider (unique pair), `last_sender`, `last_message_at`, one read time per side. `TransportMessage`: chat, sender, body ≤ 2,000. Migrations `transport.0002` (tables) and `transport.0003` (opens a read chat for each customer and company that already had requests).
- Chat messages of both kinds (DEC-71): `InquiryMessage` and `TransportMessage` have `reply_to` (self, SET NULL) and `forwarded`; `InquiryReaction` and `TransportReaction` hold message, user and emoji (unique per message and user, fixed set of emoji). Migrations `marketplace.0003` and `transport.0004`, checked forward → back → forward on a scratch database.
- Migrations: `farms.0007`, `transport.0001`, checked forward → back → forward on a scratch database.

## 7h. Implemented in Phase 6b (community)
- New app `community`: `ExpertProfile` (1:1 user, field, internal note, approved by/at, revoked_at), `Article` / `Question` / `Answer` (shared abstract base: author, language, `hidden_at`/`hidden_reason`, timestamps; topics as a PostgreSQL array of 1–3 values), `Report` (reporter, exactly one target, reason, note, status open/actioned/dismissed, resolved by/at) and `ModerationAction` (moderator, action, exactly one target, reason).
- Constraints: valid enums; published ⇒ `published_at`; at least one topic; a language review only on Kinyarwanda articles; one target per report/action; resolved ⇔ not open; **one open report per user and item** (partial unique indexes). `Answer.question` and moderation targets use PROTECT, so nothing moderated can be deleted by cascade.
- §6's `KnowledgeArticle`, `CommunityQuestion`/`Answer` and `ModerationFlag` map to `Article`, `Question`/`Answer` and `Report` + `ModerationAction`. `ExpertProfile` is new.
- Migration: `community.0001`, checked forward → zero → forward on a scratch database.

## 7i. Implemented for cooperatives (DEC-65)
- New app `cooperatives`; no existing table changes and nothing in it points at a farm.
- `Cooperative`: name, description, district, address, optional registration number, status (`pending`/`approved`/`rejected`), applicant, decided by/at, decision note, suspended at.
- `CooperativeMembership`: cooperative, user, district, role (`manager`/`member`), status (`pending`/`active`/`rejected`/`left`/`removed`), requested at, decided by/at, ended at. Joining again adds a new row, so the history stays.
- `CollectionCentre`: cooperative, name, district, address, archived at. `Announcement`: cooperative, title, body, author, archived at.
- Constraints: name unique ignoring case (a rejected application frees its name); one pending application per person; decided ⇔ `decided_at`; one pending or active membership per person and cooperative; only an active member can be manager; ended ⇔ `ended_at`; centre name unique among a cooperative's active centres; announcements need a title and text.
- Membership changes lock the cooperative row, so two managers leaving at the same moment can't leave it without one. PROTECT towards cooperatives and districts. Deleting an account removes its memberships.
- Migration: `cooperatives.0001`, checked forward → zero → forward on a scratch database.

## 7j. Role requests (DEC-66)
- `accounts.RoleRequest`: user, role, reason, status (`pending`/`approved`/`rejected`), created at, decided by/at, decision note. Decided requests are kept.
- Constraints: one pending request per person and role; valid role and status; decided ⇔ `decided_at`. Approval adds a `UserRole` in the same transaction.
- Migration: `accounts.0005_role_requests` (additive), checked forward → back → forward on a scratch database.

## 8. Rules before migrations
- Document entity ownership and permission matrix before implementing endpoints.
- Use DB constraints for unique identifiers, nonnegative quantities where appropriate, valid status transitions, and referential integrity.
- Avoid deleting financial evidence or historic health records via cascading deletes.
- Version and review migration changes; use PostgreSQL for integration tests when possible.

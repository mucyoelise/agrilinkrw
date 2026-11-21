# Decisions, assumptions and open questions

**Status:** Proposed baseline; not stakeholder sign-off.

## Confirmed from this discussion
- **Registration (confirmed by the product owner, 2026-11-20):** the platform will eventually support registration with either an email address or a verified phone number. Phase 1 implements **email registration only**, with an optional phone number on the profile. The data model is prepared for future SMS OTP verification, but no phone verification is implemented or simulated (see DEC-12).
- One **unified** application, not separate applications per stakeholder role.
- Focus on Rwanda.
- Uploaded stakeholder scope is primary for functionality; LivestockFarm screenshots are visual references only.
- Claude Code will implement **narrowly scoped phases**.

## Working assumptions to validate
| ID | Proposed default | Reason | Status |
|---|---|---|---|
| DEC-01 | React/TypeScript/Vite + Django REST Framework + PostgreSQL | Familiar stack; maintainable separation | Proposed |
| DEC-02 | One user account with multiple roles and farm memberships | Supports buyers who also farm | Proposed |
| DEC-03 | English UI with Kinyarwanda localization scaffolding in MVP | Rwanda-focused and translatable | Proposed |
| DEC-04 | Email/password verification initially; phone OTP later | Avoid early external SMS dependency | Confirmed (2026-11-20); see DEC-12 |
| DEC-05 | Marketplace inquiries and offline settlement in MVP | Enables commerce without payments integration | Proposed |
| DEC-06 | One modular backend, not microservices | Simpler early operations and deployment | Proposed |
| DEC-07 | Finance recorded with exact decimal values in RWF | Avoid precision errors | Proposed |
| DEC-08 | No real-money payments or AI diagnosis without dedicated approval | Security and reliability | Proposed |
| DEC-09 | Custom `accounts.User` (subclass of `AbstractUser`, no extra fields) created in Phase 0 | Django cannot safely swap `AUTH_USER_MODEL` after the first migration; login fields stay open for Phase 1 | Implemented (Phase 0) |
| DEC-10 | Development is same-origin: Vite proxies `/api` to Django; session cookie + CSRF, no CORS | Matches architecture §4 preference; avoids cross-origin cookie complexity | Implemented (Phase 0); revisit at deployment design |
| DEC-11 | Django 5.2 LTS (not 6.x); PostgreSQL 17 via Docker Compose for local dev; tests run on PostgreSQL | LTS support window through April 2028; no local PostgreSQL install required | Implemented (Phase 0) |
| DEC-12 | Email is the login identifier (`USERNAME_FIELD`, case-insensitive unique; `username` removed). Optional `phone_number` stored as E.164 `+2507XXXXXXXX`; `phone_verified_at` stays empty until real SMS OTP exists. Only *verified* numbers must be unique, so an unverified claim cannot block the real owner. Changing the number clears verification. | Confirmed registration decision; forward-compatible with phone login | Implemented (Phase 1) |
| DEC-13 | Profile fields (`first_name`, `last_name`, `phone_number`, `preferred_language`) live on `User`, not a separate `UserProfile` table. Platform roles (`farmer`, `buyer`, `supplier`) are a `UserRole` table, self-selected, and drive navigation only, never private-data access. Platform admin = Django `is_staff`. | One-to-one profile adds joins without benefit; phone is a future login identifier | Implemented (Phase 1); deviates from the conceptual `UserProfile` in database-design.md |
| DEC-14 | Rwanda locations use an `AdministrativeArea` hierarchy (province > district > sector > cell > village). The 5 provinces and 30 districts are seeded by migration. Sectors, cells and villages are **not** seeded: they must be imported from an authoritative dataset with `manage.py import_rwanda_locations`. Farms require a district; lower levels are optional and validated as a consistent chain. | Avoid shipping location data typed from memory | Implemented (Phase 1); **dataset source pending** (question 9) |
| DEC-15 | Farm access: non-members always get **404** (no existence leak); members lacking a role get **403**. Owners: everything. Managers: edit the farm, add/remove **workers** only. Workers: read the farm and members, and leave. Only owners change roles or archive. The last owner cannot be demoted, removed or leave (enforced with row locks in a transaction). | Proposed answer to question 8 and the permissions.md open points | Implemented (Phase 1); needs stakeholder confirmation |
| DEC-16 | Members are added **directly** by email, and only if the person already has an account with a **confirmed** email. There are no invitations or acceptance step yet. Membership, role and farm lifecycle changes are written to the `agrilink.audit` log, not yet to an audit table. | Smallest workable model without an email-invitation workflow | Implemented (Phase 1); invitations and a persistent audit log deferred |
| DEC-17 | Deleting a farm **archives** it (`archived_at`). Archived farms disappear for all members, but their rows are kept. There is no unarchive UI yet. | Avoid cascading deletion of future financial/health history | Implemented (Phase 1) |
| DEC-18 | Unverified email addresses may sign in, edit their profile and register farms. A confirmed email is required to be **added to** another person's farm. Opening a password reset link also confirms the email. | Low friction for farmers while protecting membership targeting | Implemented (Phase 1); revisit before the marketplace (Phase 4) |
| DEC-19 | Transactional email uses Django's email backend. The development default is the **console** backend (emails print in the runserver output); no email provider is configured. Verification links expire after 3 days and reset links after 2 hours. | No gateway in scope (task 01) | Implemented (Phase 1); choose a provider before launch |
| DEC-20 | Frontend server state uses TanStack Query. Farm switching is URL-based (`/farms/:id`), and the last opened farm is remembered in `localStorage` as a convenience only; the API re-authorizes each request. | Shared cache, loading/error states; no trust in client farm ids | Implemented (Phase 1) |
| DEC-21 | Farm-record permissions. Owners and managers: full read/write on plots, activities and finance. Workers: read plots and activities, create activities, change the **status** (planned/done) of any activity, and edit/delete only activities they created themselves; **no access to finance** (403), and their dashboard has no finance figures. | Chosen by the product owner on 2026-11-21 (option "log work, no finance") | Implemented (Phase 2); still to confirm with stakeholders (question 8) |
| DEC-22 | Phase 2 record model, kept inside the `farms` app. **Plot**: name unique among a farm's active plots (case-insensitive), area > 0 in hectares, ares or m² (exact conversion to hectares for totals); deleting archives it. **FarmActivity**: category from a fixed list, date, status planned/done, optional plot of the same farm; tasks and the calendar are planned activities (no separate Task model yet). **FinancialTransaction**: income/expense, category from a fixed list that must match the kind (DB constraint), `amount_rwf` Decimal(14,2) > 0, optional plot; deleting **voids** it (kept, excluded from totals). Categories are code-level choices, not a `FinancialCategory` table. Activities never create finance entries automatically, so nothing is counted twice. | Smallest model that meets task 02 without pre-empting Phase 3 (planting cycles, inputs, livestock) | Implemented (Phase 2) |
| DEC-23 | Dashboard and financial summary values are computed by the API from saved records on every request (no stored totals). Dates are Africa/Kigali calendar dates: the dashboard window is today + 6 days, finance covers the last 30 days including today. The financial summary accepts an inclusive date range of at most 5 years. | "Summary values are derived" (Phase 2 gate); no drift between totals and records | Implemented (Phase 2) |
| DEC-24 | Crop-record permissions (extends DEC-21). Owners/managers: full access, including costs and the season summary. Workers: read crop types and planting cycles without money figures; record inputs **without a cost** and harvests; edit/delete only their own inputs (if they have no cost) and harvests; no changes to cycles or crop types; 403 on the season summary. | Same principle as DEC-21: workers log field work, not money | Implemented (Phase 3a); confirm with stakeholders |
| DEC-25 | Costs reach Finance by **automatic linked entries** (chosen by the product owner, 2026-11-21). A crop input with a cost owns exactly one expense (`CropInput.transaction`, one-to-one, `source = crop_input`) linked to the planting cycle and plot. Editing the input updates that entry; removing the cost or deleting the input voids it. Linked entries cannot be edited or voided in Finance (400). Sales and other cycle costs are recorded in Finance with an optional `planting_cycle`. A cycle's recorded profit = its linked income − linked expenses (active entries only). | One source of truth, no double counting, transparent profit | Implemented (Phase 3a); the same pattern will be used for feeding costs and animal purchases/sales (3b/3c) |
| DEC-26 | Crop catalog: a seeded **starter list of 33 common Rwandan crops** (platform-wide, editable by admins in the Django admin), plus crop types each farm adds for itself (visible only to that farm, unique names across catalog + farm). Seasons follow Rwanda's A/B/C seasons with a year; perennial crops may have no season. | Product owner's choice ("starter list + farm custom") for question 5 | Implemented (Phase 3a); the crop list needs agronomist review |

## Stakeholder questions (non-blocking for Phase 0)
1. ~~Must farmers sign up using phone numbers, email, or both?~~ **Answered 2026-11-20:** both eventually; email first (DEC-12).
2. Is Kinyarwanda required at launch, or can some translations follow?
3. What identity verification is necessary for a seller or supplier?
4. Should the first marketplace support inquiry only, negotiation, or checkout?
5. Which crop categories and livestock species are required at launch? *Working answer (2026-11-21): a starter list plus farm-specific additions (DEC-26); the exact lists still need expert review.*
6. Are input purchases linked to farm bookkeeping from the start?
7. Are cooperatives first-class organizations in the first release?
8. Which roles can edit another farmer's data, and who can invite workers? *Working answer implemented in DEC-15; needs confirmation.*
9. Which official partner services and government datasets may be used? *Needed for the full sector/cell/village dataset (DEC-14).*
10. Who owns, stores, and may export/deactivate personal and farm data?

## Decision process
Before implementing an irreversible schema change, identify the assumption, propose the smallest forward-compatible model, and record it here. Don't silently invent an approved business requirement.

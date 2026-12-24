# Software Requirements Specification (SRS)

**Product:** Agriculture & Livestock Management System (working title: AgriConnect Rwanda)  
**Version:** 1.0 — planning draft  
**Market:** Rwanda  
**Delivery:** Unified, responsive web application  
**Status:** Proposed implementation specification, pending stakeholder sign-off

## 1. Source and interpretation

**Directly supported by the uploaded stakeholder document** `source/Livestock_and_Agriculture_Management_System.docx`:
- Primary audiences: crop farmers, livestock farmers, agricultural buyers, agricultural suppliers.
- Potential future audiences: cooperatives, agricultural transporters, veterinarians, agronomists, financial institutions.
- Six modules: A. Farm Management; B. Livestock Management; C. Agricultural Marketplace; D. Agricultural Inputs & Services; E. Transport & Logistics; F. Agricultural Community & Knowledge.
- Crop records: plots, crop types, planting dates and varieties, input usage, activities, harvest, expenses, sales, season-level profit.
- Livestock records: animals, health and vaccination, feeding, breeding, production, mortality, sales, financials; vaccination reminders, flock counts, egg collection, feed costs.

**Proposed design decisions (not claims made by the source):** one multi-role account per user, role-based dashboards, farm membership, detailed permissions, order and inquiry workflows, technical stack, data modeling, phased prioritization, non-functional targets and future integrations. Confirm these in `decisions.md`.

## 2. Product goals
1. Help farmers manage everyday crop and livestock activities and production.
2. Make costs, sales and farm profitability visible.
3. Connect farmers with buyers, inputs suppliers and, later, transporters and experts.
4. Make common tasks usable on mobile devices in Rwanda; prepare English/Kinyarwanda UX.

## 3. User types
| Type | Core capability | Initial release? |
|---|---|---|
| Crop farmer | Farms, fields, planting cycles, harvest, expenses, sell produce | Yes |
| Livestock farmer | Animals, batches, care, feeding, breeding, production, sales | Yes |
| Agricultural buyer | Search listings, view seller information, inquire | Yes |
| Agricultural supplier | Supplier profile and product listings | Yes (basic) |
| Transport provider | Logistics services and requests | Later |
| Agricultural expert | Advice and service listings | Later |
| Cooperative manager | Member management and shared operations | Members, collection centres and announcements built (DEC-65); shared operations later |
| Platform administrator | User support, category management, moderation | Minimal operational support in MVP |

**Proposed:** A single account can hold multiple platform roles and farm memberships. Role selection controls navigation, not private data authorization.

## 4. Scope and functional requirements
Priorities: **M** = MVP must-have; **S** = next release; **L** = later.

### A. Farm Management
| ID | Requirement | Priority |
|---|---|---|
| FM-01 | Register and update farm name, location, type and profile | M |
| FM-02 | Support multiple authorized farms per user | M |
| FM-03 | Register fields/plots with area and unit | M |
| FM-04 | Record crops, planting cycles, dates, varieties and status | M |
| FM-05 | Log seeds, fertilizer, pesticides and agricultural activities | M |
| FM-06 | Record harvest quantity, units and dates | M |
| FM-07 | Log farm expenses, income and sales | M |
| FM-08 | Calculate reported costs, revenue and profit by cycle/season | M |
| FM-09 | Assign farm workers and activities | S |
| FM-10 | Compare production and profit across seasons | S |

### B. Livestock Management
| ID | Requirement | Priority |
|---|---|---|
| LM-01 | Register animal types, individual animals and batches | M |
| LM-02 | Record identifiers, breed, sex, age/birth date and status where applicable | M |
| LM-03 | Record vaccinations, treatments and health events | M |
| LM-04 | Track feeding activities, quantities and cost | M |
| LM-05 | Record breeding/pregnancy and births when applicable | M |
| LM-06 | Record deaths/losses and livestock movements | M |
| LM-07 | Record milk, egg and other production with measurement units | M |
| LM-08 | Record livestock purchase, sale and associated financial data | M |
| LM-09 | Display upcoming healthcare reminders | M |
| LM-10 | Provide livestock performance reports | S |

### C. Agricultural Marketplace
| ID | Requirement | Priority |
|---|---|---|
| MP-01 | Create/edit/publish agricultural product listings | M |
| MP-02 | Show product type, quantity/unit, photos, price and location | M |
| MP-03 | Search/filter public listings and view seller profiles | M |
| MP-04 | Submit and manage inquiries to sellers | M |
| MP-05 | Request quotations/negotiate offers | S |
| MP-06 | Create/track orders and fulfillment status | S |
| MP-07 | Connect completed orders to finance and stock movements | S |
| MP-08 | Reporting, ratings and moderation workflow | L |

### D. Agricultural Inputs & Services
| ID | Requirement | Priority |
|---|---|---|
| IS-01 | Create supplier profiles | M |
| IS-02 | Publish input products: seeds, fertilizers, feed, equipment, veterinary products | M |
| IS-03 | Search and inquire about inputs | M |
| IS-04 | Supplier inventory and quotations | S |
| IS-05 | Find veterinary/agronomy experts and book services | L |

### E. Transport & Logistics
| ID | Requirement | Priority |
|---|---|---|
| TL-01 | Register transport providers and service areas | L |
| TL-02 | Publish services and receive requests | L |
| TL-03 | Record pickup, drop-off, delivery status and transport costs | L |

### F. Agricultural Community & Knowledge
| ID | Requirement | Priority |
|---|---|---|
| CK-01 | Publish searchable farming knowledge articles | L |
| CK-02 | Allow questions, answers and topic discussions | L |
| CK-03 | Publish and review Kinyarwanda content | L |
| CK-04 | Expert verification and content moderation | L |

### Supporting platform features (proposed)
| ID | Requirement | Priority |
|---|---|---|
| AC-01 | Register, log in, log out and recover accounts | M |
| AC-02 | Support farm memberships and enforce farm-scoped access | M |
| AC-03 | Farm-type-aware dashboard with key figures, calendar and quick actions | M |
| AC-04 | English/Kinyarwanda localization scaffolding | M |
| AC-05 | Store money amounts in RWF using exact decimal arithmetic | M |
| AC-06 | Record activity timestamps and audit critical changes | M |
| AC-07 | Notification center for upcoming tasks | M |
| AC-08 | Search/filter and pagination for large record collections | M |

## 5. Canonical workflows and acceptance criteria

**Farmer onboarding:** A user signs up, adds a platform role, creates a farm, and sees an empty-state dashboard. A different farm's data cannot be accessed by guessing its ID.

**Crop-to-sale:** A farmer registers a field and planting cycle, records input costs and harvest quantities, publishes a sale listing, and receives a buyer inquiry. Original harvest data must not be destroyed if a listing changes.

**Livestock care:** A farmer records Cow #015's vaccination and due date; a dashboard reminder appears before the next vaccination. Duplicate animals or batch counts do not inflate totals.

**Poultry production:** A poultry farmer tracks batch size, egg quantity, and feed expenditure; dashboard calculations derive from persisted records, not hard-coded samples.

**Basic marketplace:** A registered supplier posts feed; an agricultural buyer finds it and submits an inquiry. Seller private records are not exposed to the buyer.

## 6. Non-functional requirements (proposed)
- Responsive across mobile, tablet and desktop; favor low-bandwidth and accessible flows.
- User-facing UI in English with Kinyarwanda translation infrastructure; validate translations with speakers before public launch.
- Default RWF currency and Africa/Kigali display timezone; use consistent timezone-aware storage.
- Accessible labels, keyboard operations and visible error/empty/loading/success states; target WCAG 2.2 AA where feasible.
- Farm-scoped backend permissions on all private resources; secure authentication, CSRF where applicable, rate limits, validated uploads, audit logs.
- Never commit secrets or real customer data; define retention and privacy requirements with qualified local review before launch.
- Database migrations and rollback considerations, backup/recovery plan, application logs and monitoring.
- Test key write/read/update/delete workflows and cross-farm denial before launch.

## 7. Explicit MVP exclusions
- Live payment gateways/MTN MoMo/Airtel Money integration and automatic settlement.
- Complex ordering, fulfillment, shipping and vehicle tracking.
- AI disease diagnosis, automated agronomic prescriptions, weather-based recommendations.
- Offline multi-device synchronization, cooperatives' complex accounting, public community forums.

## 8. Reference UX
The three `references/livestockfarm-*.png` screenshots illustrate sidebar structure, farm hero, onboarding checklist, metrics, calendar and quick actions. Use only as visual inspiration, not a request to reproduce proprietary artwork, branding, or source code.

## 9. Release criteria
The MVP is acceptable only when users can complete onboarding, crop record keeping, livestock care tracking, and buyer-seller inquiry from start to finish; data persists; access-control tests pass; and no in-scope button is a decorative placeholder.

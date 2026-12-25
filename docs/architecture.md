# Proposed system architecture

## 1. Status and guiding principles
This is a recommendation to implement the stakeholders' scope, not a technical architecture mandated by the uploaded document.

Start with a **modular monolith**: one Django REST Framework API, one PostgreSQL database, one React/TypeScript frontend. Keep domain boundaries explicit so modules can grow without duplication.

## 2. Planned modules
| Backend domain | Responsibility | MVP |
|---|---|---|
| accounts | Registration, authentication, profiles, platform roles | Yes |
| farms | Farm ownership/membership, plots, activities | Yes |
| crops | Crop categories, planting cycles, inputs, harvests | Yes |
| livestock | Individuals, batches, care, feeding, breeding, production | Yes |
| finance | Income, expenses, sale linkages, RWF totals | Yes |
| marketplace | Listings, seller identity, inquiry, discovery | Yes |
| suppliers | Supplier profiles, agricultural inputs | Basic |
| notifications | Upcoming care/activity tasks and notification center | Yes |
| logistics | Transport providers, requests, delivery status | Later |
| community | Questions, expert answers, knowledge content | Later |

Frontend feature modules should mirror these business boundaries, not duplicate backend business rules.

## 3. High-level data flow
```text
User (browser or mobile)
  -> React app (routing, forms, localization, query cache)
  -> HTTPS API (Django REST Framework)
     -> Authentication and authorization
     -> Service/domain validation
     -> PostgreSQL
     -> Object storage (images/documents)

Optional later:
  -> Job queue + worker (reminders, asynchronous exports)
  -> Approved SMS / email / payment providers
```

## 4. Authentication and isolation
- Prefer secure, HttpOnly session cookies with CSRF for a same-site deployment; if frontend/API use separate origins, explicitly design CORS, CSRF, session and cookie behavior before implementation.
- Inactive users are signed out by the server (`apps/accounts/sessions.py`, DEC-69); the frontend only warns and leaves the page.
- Never use role selection in the frontend as authorization. Enforce server-side membership on every farm-scoped queryset and object access.
- Use a role relationship for platform capabilities and farm membership for farm-local capabilities.
- Public listings must expose an explicit public projection, not a serialized private farm object.
- Audit privileged edits, access/role changes and high-impact status transitions.

## 5. Calculations and integrity
- Money: exact decimal arithmetic, currency=RWF; no floating-point accounting.
- Quantities: decimal plus explicit unit (kg, g, liter, egg/unit, animal count, hectares, etc.). Do not silently convert incompatible units.
- Crop profit: recorded revenue minus associated recorded expenses, with clarification that incomplete records yield incomplete estimates.
- Livestock: individual records and flock/herd batches must not be double-counted.
- Sales/orders: use explicit transitions and idempotent financial/inventory postings.
- Use transactional database operations for writes that cross two aggregates.

## 6. Frontend design
- Responsive, mobile-first layout, accessible forms and navigation.
- One shell with role-aware navigation, user switcher and farm switcher.
- Dashboards use actual API responses after backend integration; any seed/demo data is visibly labeled.
- Support initial English + translation resources; Kinyarwanda strings should be reviewable by native speakers.
- Use provided screenshots for information hierarchy only. Do not copy the screenshots as hero assets.

## 7. Environment and deployment
- Initial development: separate `frontend/`, `backend/`, `docs/`, `tasks/`.
- Use `.env.example` with variable names, never credentials.
- PostgreSQL via a locally documented development workflow; production object storage and secrets management later.
- Document backup/restore, migration and health-check procedures before live deployment.
- No real payment, SMS or other vendor integration without authorization and credentials.

## 8. Quality gates
- Exact commands are listed in the root `README.md` ("Quality checks") and mirrored in `.github/workflows/ci.yml`.
- Backend: migrations, lint, pytest/integration tests including cross-farm denial.
- Frontend: lint, type check, component tests and build.
- End-to-end: representative farmer, livestock care, listing and inquiry workflows.

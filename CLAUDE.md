# Project instructions for Claude Code

## Mission
Build a unified Agriculture & Livestock Management System for Rwanda, grounded in `docs/requirements.md` and the original scope in `docs/source/`. Crop farmers, livestock farmers, buyers, and suppliers are the initial audiences. One account may hold multiple roles. Later modules include transport/logistics and community/knowledge.

## Source of truth and decisions
- Read `docs/requirements.md`, `docs/decisions.md`, `docs/architecture.md`, `docs/database-design.md`, and `docs/implementation-plan.md` before changing architecture.
- Stakeholder-sourced requirements are distinguishable from proposed design decisions. Do not treat unapproved proposals as settled facts.
- Work on **one phase at a time** using the assigned file in `tasks/`; don't implement the entire roadmap in one request.
- If a choice is unresolved, choose a minimally invasive, documented default; ask only when a blocking or irreversible decision is needed.

## Proposed stack
- Frontend: React + TypeScript + Vite, Tailwind CSS, shadcn/ui.
- Backend: Django + Django REST Framework.
- Database: PostgreSQL.
- Start as a **modular monolith**, not microservices.
- Use English and Kinyarwanda-ready localization, RWF, and Africa/Kigali display timezone.

## Mandatory engineering constraints
- Inspect existing files before editing. Preserve working features and migrations.
- All private farm data must be scoped to an authorized farm membership. Enforce permissions on the **backend**, including list/detail/update/delete endpoints; never trust a `farm_id` from the client alone.
- Separate individual animals from batch/group counts; avoid duplicate financial entries or inventory movements.
- Validate input on the server, use secure authentication and CSRF protection where appropriate, never commit secrets or actual user data.
- Real integrations (payments, SMS, weather, AI) are **not** part of MVP unless explicitly approved. Never claim sandbox/demo data is live.
- Prefer small, understandable, tested changes over unrelated refactors.
- Keep UX original; supplied LivestockFarm screenshots are design references, not assets to copy.

## Workflow for each phase
1. Read assigned `tasks/phase-XX-*.md` and relevant docs.
2. Summarize planned files, schema migrations, APIs, and tests before major changes.
3. Implement the phase only, including error/empty states and access control.
4. Run available format/lint/type/test/build checks; report **actual results**, not assumptions.
5. Update `docs/progress.md` with completed tasks, tests, caveats and next phase.
6. Do **not** push, merge, deploy, purchase services, or change production data without explicit permission.

When creating tools/configuration, document exact commands in README. Prefer no unnecessary dependencies.

# Task 02 — Responsive farm dashboard, plots, activities and basic finance

## Prerequisite
Phase 1 accepted; read `docs/requirements.md` (Farm Management), `docs/architecture.md`, `docs/database-design.md`.

## Scope
1. Implement responsive app navigation, farm selector, sidebar, farm hero/profile, onboarding checklist and empty/loading/error states.
2. Provide plot/field CRUD with farm ownership, area and units; allow farm activities with dates, categories and details.
3. Implement basic categorized financial transactions (income/expense) with decimal RWF amounts.
4. Display dashboard cards and simple calendar/tasks based on persisted records and upcoming dates.
5. Add farm-level API filtering and negative authorization tests for every resource.
6. Implement mobile usability, accessible forms, routing and tests.

## Out of scope
Do not implement crop cycle/yield, veterinary workflows, marketplace, orders or payment gateway yet. Dashboard metrics must not represent unsupported features as completed.

## Acceptance
Farm owner can create plot, record activity and expense, then see accurate persisted data; a different farm cannot access or modify it.

## Paste into Claude Code
> Implement only tasks/phase-02-dashboard.md. Inspect existing Phase 1 code, implement the dashboard, plots, activities and basic RWF accounting, with real APIs and tests. Use reference screenshots for information hierarchy only. Do not begin crops, livestock or marketplace modules.

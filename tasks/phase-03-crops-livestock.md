# Task 03 — Crop production and livestock records

## Prerequisite
Phases 0–2 accepted. Read `docs/requirements.md` and `docs/database-design.md` carefully.

## Scope
**Crops:** crop types, planting cycles with variety/date/field, farming input/activity logs, harvest quantities, income and expense linkage, season-level summary.

**Livestock:** individual animals, grouped batches, identification, health/vaccination records, feeding, breeding, births/deaths and production. Handle species-specific optional fields and meaningful units.

**Reminders:** show upcoming care tasks based on persisted due dates, including dashboard/calendar integration.

**Testing:** CRUD/API/UI tests, cross-farm denial, count reconciliation, quantity consistency, recorded-cost/profit calculations and data migration checks.

## Out of scope
Do not create public listings, negotiations, delivery, AI diagnosis, real veterinary prescriptions or payment integrations.

## Acceptance
- Register a field/planting cycle, log costs, harvest, and show a transparent recorded profit estimate.
- Register Cow #015, record vaccination and see next due reminder.
- Register poultry batch, record egg production, and show non-duplicated flock count and feed costs.
- All records remain farm-scoped and persist after reload.

## Paste into Claude Code
> Work only on tasks/phase-03-crops-livestock.md. Use actual persisted farm and finance data, implement crop and livestock workflows with tests. Split implementation into small reviewable steps if needed; do not start marketplace or future integrations. Update docs/progress.md with verified results.

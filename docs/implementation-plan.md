# Implementation plan — one narrowly scoped phase at a time

Every phase has its own executable brief in `tasks/`. **Finish review and acceptance criteria before starting the next phase.** Phases 0–4 define the MVP; Phases 5–7 expand and harden the platform.

## Phase 0 — Foundation
**Task:** `tasks/phase-00-foundation.md`  
**Outcome:** React/Django/PostgreSQL starter structure, configs, health check, test harness, design tokens, reviewed conceptual model and OpenAPI conventions.  
**Gate:** frontend/build and backend/test startup work locally; documentation identifies any postponed setup. No business features.

## Phase 1 — Accounts, roles and farms
**Task:** `tasks/phase-01-auth-farms.md`  
**Dependencies:** Phase 0.  
**Outcome:** registration/login/logout, account profile, multi-role access, farm CRUD and membership security.  
**Gate:** users cannot access another farm's private records; tests prove isolation.

## Phase 2 — Dashboard, fields, basic activities and finance
**Task:** `tasks/phase-02-dashboard.md`  
**Dependencies:** Phase 1.  
**Outcome:** responsive app shell and farm dashboard, plot registry, calendar/tasks, basic financial entries.  
**Gate:** data persists; summary values are derived; UI interactions are functional.

## Phase 3 — Crop and livestock domain
**Task:** `tasks/phase-03-crops-livestock.md`  
**Dependencies:** Phases 1–2.  
**Outcome:** planting cycles, harvest records, animal/batch records, health/feeding/breeding/production and reminders.  
**Gate:** crop and animal workflows complete; permissions and count/quantity tests pass.

## Phase 4 — Basic marketplace and supplier discovery (MVP completion)
**Task:** `tasks/phase-04-marketplace.md`  
**Dependencies:** Phases 1–3.  
**Outcome:** seller/supplier profiles, product listings, public search and inquiries.  
**Gate:** farmer-to-buyer/supplier inquiry works end to end; private farm records remain private.

## Phase 5 — Advanced commerce and stock
**Task:** `tasks/phase-05-commerce.md`  
**Dependencies:** MVP.  
**Outcome:** quotes, negotiated offers, orders, order transitions, input inventory and reconciliation.  
**Gate:** no duplicated revenue or negative stock; payment processing remains out of scope unless approved.

## Phase 6 — Logistics, knowledge and services
**Task:** `tasks/phase-06-expansion.md`  
**Dependencies:** MVP plus agreed product scope.  
**Outcome:** transport profiles and requests; searchable farming knowledge and moderated questions.  
**Gate:** permissions, spam/misuse controls and appropriate Kinyarwanda editorial workflows are tested.

## Phase 7 — Production readiness and later enhancements
**Task:** `tasks/phase-07-quality.md`  
**Dependencies:** Scope implemented and agreed release candidate.  
**Outcome:** cross-cutting security, performance, accessibility, backups, documentation and runbook.  
**Gate:** zero known critical auth gaps, successful builds/tests, deployment checklist reviewed. No actual deployment without approval.

## Standard working cycle
1. Read the phase task and only its relevant dependencies.
2. Plan a small implementation slice with reviewable file changes.
3. Build, test and run local verification.
4. Update `docs/progress.md` and `docs/decisions.md` if assumptions changed.
5. Review `git diff`, then commit a tested milestone.
6. Start the next task **only** after completion of acceptance criteria.

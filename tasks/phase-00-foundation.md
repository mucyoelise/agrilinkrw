# Task 00 — Architecture and working project foundation

## Read before work
- `CLAUDE.md`
- `docs/requirements.md`, `docs/decisions.md`
- `docs/architecture.md`, `docs/database-design.md`, `docs/api-contract.md`
- `docs/implementation-plan.md`

## Scope: only this phase
1. Inspect the repo and verify what's already implemented (it may be documentation-only).
2. Produce a short plan identifying exact files to create and key architectural assumptions.
3. Scaffold `frontend/` (React, TS, Vite, Tailwind, shadcn/ui compatibility, routing) and `backend/` (Django, DRF, PostgreSQL configuration) with runnable **minimal** apps.
4. Implement an original reusable UI shell / design tokens; a small welcome/health view is enough.
5. Implement a backend health endpoint and OpenAPI setup.
6. Set up Python and frontend lint/format/test/build commands, `.env.example`, local PostgreSQL instructions, and basic CI-ready tests.
7. Record final directory layout, local startup steps and decisions in README/docs.
8. Update `docs/progress.md` with test results and any unresolved decisions.

## Explicitly out of scope
No production-sized farm, animal, crop, financial or marketplace feature implementation. No real payments, messages, push notifications, AI, deployment, or GitHub push.

## Acceptance
- Environment configuration is documented and excludes secrets.
- Frontend starts locally and builds; backend starts locally and health route responds.
- Tests and migrations/check commands run (document limitations accurately).
- App foundation does not pretend business features exist.

## Paste into Claude Code
> Read CLAUDE.md and tasks/phase-00-foundation.md with all linked docs. Work on **Phase 0 only**. First inspect and outline a short plan. Implement a runnable minimal frontend/backend/PostgreSQL foundation and verify it. Update README and docs/progress.md. Do not implement business features, deploy or push.

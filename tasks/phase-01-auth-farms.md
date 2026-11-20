# Task 01 — Authentication, user roles, farm ownership and memberships

## Prerequisite
Phase 0 accepted; read `CLAUDE.md`, `docs/permissions.md`, `docs/database-design.md`, `docs/decisions.md`.

## Scope
1. Implement account registration, login, logout, current-user endpoint and secure password handling.
2. Support multiple platform roles on one account; one user may be farmer, buyer and/or supplier.
3. Implement farm CRUD, farm membership (owner, manager, worker) and farm switching.
4. Enforce farm-scoped authorization through serializers, views, queryset filtering and object permissions.
5. Build accessible, responsive registration, sign-in, farm create/edit and switcher pages.
6. Add tests for authentication, last-owner safeguards, unauthorized cross-farm reads and writes.
7. Update docs and progress with actual tests run.

## Out of scope
Do not build crops, animals, listings, finance, email/SMS gateway or admin console beyond essential management/security.

## Acceptance
- User can register, sign in, create a farm and reopen it after login.
- Multiple users can have authorized memberships; unauthorized members are denied.
- All initial auth/farm flows have actual backend integration; no fake local-only state.

## Paste into Claude Code
> Implement only tasks/phase-01-auth-farms.md. Read CLAUDE.md and the referenced permission/database docs. Propose a small plan, then implement accounts, roles and secure farm memberships. Verify cross-farm access-denial tests. Update docs/progress.md; do not start Phase 2.

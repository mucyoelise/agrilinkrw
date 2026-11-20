# Decisions, assumptions and open questions

**Status:** Proposed baseline; not stakeholder sign-off.

## Confirmed from this discussion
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
| DEC-04 | Email/password verification initially; phone OTP later | Avoid early external SMS dependency | Proposed |
| DEC-05 | Marketplace inquiries and offline settlement in MVP | Enables commerce without payments integration | Proposed |
| DEC-06 | One modular backend, not microservices | Simpler early operations and deployment | Proposed |
| DEC-07 | Finance recorded with exact decimal values in RWF | Avoid precision errors | Proposed |
| DEC-08 | No real-money payments or AI diagnosis without dedicated approval | Security and reliability | Proposed |
| DEC-09 | Custom `accounts.User` (subclass of `AbstractUser`, no extra fields) created in Phase 0 | Django cannot safely swap `AUTH_USER_MODEL` after the first migration; login fields stay open for Phase 1 | Implemented (Phase 0) |
| DEC-10 | Development is same-origin: Vite proxies `/api` to Django; session cookie + CSRF, no CORS | Matches architecture §4 preference; avoids cross-origin cookie complexity | Implemented (Phase 0); revisit at deployment design |
| DEC-11 | Django 5.2 LTS (not 6.x); PostgreSQL 17 via Docker Compose for local dev; tests run on PostgreSQL | LTS support window through April 2028; no local PostgreSQL install required | Implemented (Phase 0) |

## Stakeholder questions (non-blocking for Phase 0)
1. Must farmers sign up using phone numbers, email, or both?
2. Is Kinyarwanda required at launch, or can some translations follow?
3. What identity verification is necessary for a seller or supplier?
4. Should the first marketplace support inquiry only, negotiation, or checkout?
5. Which crop categories and livestock species are required at launch?
6. Are input purchases linked to farm bookkeeping from the start?
7. Are cooperatives first-class organizations in the first release?
8. Which roles can edit another farmer's data, and who can invite workers?
9. Which official partner services and government datasets may be used?
10. Who owns, stores, and may export/deactivate personal and farm data?

## Decision process
Before implementing an irreversible schema change, identify the assumption, propose the smallest forward-compatible model, and record it here. Don't silently invent an approved business requirement.

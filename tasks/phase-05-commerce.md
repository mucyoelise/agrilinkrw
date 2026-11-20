# Task 05 — Post-MVP commercial workflows and input stock

## Prerequisite
MVP accepted; confirm stakeholder requirements for orders, negotiation and inventory before migrations.

## Scope
1. RFQ/offer or negotiation workflow with audited status changes.
2. Order and order-item models with agreement snapshots and authorized transitions.
3. Optional supplier stock ledger and inventory reconciliation; transactions must be idempotent.
4. Order-linked financial entries without duplicate expenses/income; cancellation/return rules.
5. Buyer/seller views, notifications and tests for concurrency/authorization.

## Out of scope
Real-money payment processing, transport, community, AI or unapproved external integrations.

## Acceptance
Order changes have explicit valid transitions; inventory cannot silently go negative; repeated requests cannot double-post finance.

## Paste into Claude Code
> Review tasks/phase-05-commerce.md and docs/decisions.md. Confirm open business rules in a short design note, then implement ONLY order/negotiation/stock workflows. Maintain idempotent inventory and finance updates; add tests. No payment gateway or subsequent phases.

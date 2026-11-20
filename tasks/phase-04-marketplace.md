# Task 04 — MVP agricultural marketplace and supplier discovery

## Prerequisite
Phases 0–3 accepted. Read Marketplace and Inputs scope in `docs/requirements.md`, plus the security rules in `docs/permissions.md`.

## Scope
1. Public catalog with search, filters by type/region, listing detail and safe public seller information.
2. Seller/supplier profile creation and verification status field (do not imply government verification).
3. Seller-authored crop/livestock/products and supplier input listings with quantity, price (RWF), unit, images, district and publication status.
4. Buyer-to-seller inquiries visible only to participants; implement inquiry states and basic notifications.
5. Farmer may create a listing linked to a harvest or livestock source without leaking internal records.
6. Add permissions, abuse/rate limit considerations, upload validation and tests.

## Out of scope
No checkout, orders, payments, logistics or real-time chat in MVP; do not infer a finished transaction from an inquiry.

## Acceptance
A farmer or supplier publishes a listing, a buyer discovers and sends an inquiry, seller sees it, and cross-user private data remains protected. Document MVP completeness in progress log.

## Paste into Claude Code
> Implement only tasks/phase-04-marketplace.md. This completes the MVP with listings, seller/supplier profiles, search and private inquiries. Do not build checkout or payments. Add backend authorization and end-to-end happy-path tests, update docs/progress.md, and report remaining risks.

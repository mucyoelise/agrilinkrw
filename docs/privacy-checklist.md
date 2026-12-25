# Privacy and data retention review checklist (Rwanda)

> **Qualified legal review required before launch.** This checklist was prepared by the development team to organise the review. It is **not legal advice**. The legal points below are our understanding of Rwanda's personal data protection law and must be confirmed (or corrected) by a lawyer qualified in Rwandan law, together with the current guidance of the supervisory authority.

## 1. Legal framework to confirm
| # | Point to confirm with the lawyer | Our understanding (unverified) | Status |
|---|---|---|---|
| L1 | Applicable law | Law N° 058/2021 of 13/10/2021 relating to the protection of personal data and privacy | ☐ Confirm |
| L2 | Registration | Data controllers/processors must register with the supervisory authority (the National Cyber Security Authority, NCSA) before processing | ☐ Confirm, then register |
| L3 | Where data may be stored | Storing personal data outside Rwanda needs authorisation from the authority | ☐ Confirm; decides the hosting location and off-site backup location (runbook §2, §6) |
| L4 | Breach notification | The authority must be told within a short deadline (we understand 48 hours) after becoming aware of a breach, and affected people informed when there is high risk | ☐ Confirm deadline and procedure |
| L5 | Legal basis | Consent and/or contract for account data; check what applies to farm records, marketplace and community posts | ☐ Confirm |
| L6 | Children | Whether users under 18 may register; the app does not check age today | ☐ Decide |
| L7 | Data protection officer | Whether AgriLink must appoint one | ☐ Confirm |

## 2. What AgriLink stores today (inventory)
| Data | Where | Who can see it | Sensitive? | Retention today |
|---|---|---|---|---|
| Account: email, name, optional phone, password hash, language, roles | `accounts_user` | The user; staff in admin | Personal | Until deleted by staff (**no self-service deletion yet**) |
| Farm profile: name, location down to village, members | `farms_*` | Farm members | Personal + location | Archived, never deleted (DEC-17) |
| Farm records: plots, activities, crops, animals, care, finance | `farms_*`, `crops_*`, `livestock_*` | Farm members (finance: owners/managers) | Business-sensitive | Kept; deletion archives/voids |
| Marketplace shop and listings (public) | `marketplace_*` | Public: shop name, district, listings, photos | Public by choice | Kept; listings closed, not deleted |
| Listing photos | `media` volume | Public | EXIF/GPS removed on upload (DEC-35) | Kept with the listing |
| Inquiries and messages | `marketplace_inquiry*` | Buyer and seller only; **not** in the admin | Private communication | Kept indefinitely |
| Orders, offers, stock | `commerce_*` | Buyer and seller | Business | Kept (audit) |
| Transport chats and messages | `transport_transportchat`, `transport_transportmessage` | Customer and company only; **not** in the admin | Private communication | Kept indefinitely |
| Transport requests incl. pickup/drop-off details | `transport_*` | Requester and provider | Personal + location | Kept |
| Cooperative memberships: name, phone, district | `cooperatives_*` | The person; managers of that cooperative while they are a member or asking to join | Personal | Kept after leaving (not shown to managers); removed with the account |
| Community posts, reports, moderation log | `community_*` | Public posts; reports and log: staff | Public / internal | Kept; hidden, not deleted |
| Server logs | Docker logs | Operators | IP addresses, user ids | Rotated by size (runbook §5) |
| Backups | `/var/backups/agrilink` + off-site | Operators | Everything above | 14 days on server |

## 3. Decisions needed (product owner + lawyer)
| # | Question | Proposed default | Status |
|---|---|---|---|
| P1 | Privacy notice and terms shown at registration | Write with the lawyer; link from the registration page and footer; record acceptance date | ☐ Not built |
| P2 | Account deletion / export | Self-service export (JSON) and deletion request; deletion anonymises the user and removes contact data, keeping farm and financial records needed by other members | ☐ Not built |
| P3 | Retention periods | Inquiries: 2 years after closing; server logs: 30 days; backups: 14 days on server, 90 days off-site; inactive accounts: review after 3 years | ☐ Decide |
| P4 | Who owns farm data when members leave | Data stays with the farm; the leaving member loses access (current behaviour, DEC-15) | ☐ Confirm (stakeholder question 10) |
| P5 | Staff access to private inquiries and transport details | None today (not in the admin); add an audited support access only if needed | ☐ Decide |
| P6 | Phone numbers | Optional, never public, not verified yet (DEC-12) | ☐ Confirm |
| P7 | Email provider and hosting provider as processors | Data processing agreements with both; check their storage location (L3) | ☐ Choose providers |
| P8 | Breach response owner and contact | Name a person and a backup; add to the runbook §9 | ☐ Decide |

## 4. Already in place (technical measures)
- Passwords hashed (Django PBKDF2); sessions in HTTP-only, Secure, SameSite=Lax cookies; automatic sign-out after inactivity (DEC-69); CSRF protection; rate limits on login, registration and writes (Phase 7 fixed a bypass, DEC-55).
- Farm data scoped to members on the server; non-members get 404; tested route by route (`apps/core/tests/test_authorization_sweep.py`).
- Public pages use explicit projections without email, phone or full names (DEC-34, DEC-44, DEC-48).
- Photo metadata (camera, GPS) removed on upload.
- Audit log lines contain ids only, never message text, emails or phone numbers; emails sent to users contain no message text, prices or addresses.
- HTTPS only (HSTS), strict Content Security Policy on the web app, database not reachable from outside the server.

## 5. Sign-off
| Role | Name | Date | Notes |
|---|---|---|---|
| Qualified legal reviewer (Rwanda) | | | |
| Product owner | | | |
| Technical lead | | | |

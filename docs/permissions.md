# Proposed access-control matrix

**Always enforce on the server.** Role navigation visibility is not security.

| Operation | Public visitor | Buyer | Farmer/member | Farm manager/owner | Seller/supplier | Platform admin |
|---|---|---|---|---|---|---|
| Browse published listings | Yes | Yes | Yes | Yes | Yes | Yes |
| Create account | Yes | — | — | — | — | — |
| Send listing inquiry | No | Yes | Yes | Yes | Yes | Moderation only |
| View private inquiry | No | Own only | Own only | Own only | Own only | Audited support access only |
| View farm internal records | No | No | Authorized farm only | Authorized farm only | If member only | Audited support access only |
| Edit crop/livestock records | No | No | If granted membership edit permission | Authorized farm | If member only | Exceptional audited access |
| Add/remove farm members | No | No | No | Yes, with role safeguards | No, unless owner | Controlled support workflow |
| Publish listing | No | If seller role enabled | Yes, if authorized | Yes | Yes | Moderation only |
| Edit listing | No | Own only | Own only | Own only | Own only | Moderation with audit |
| Manage platform categories | No | No | No | No | No | Yes |

Definitions to clarify during Phase 1: whether farm workers can edit all records or only assigned tasks; whether managers can grant memberships; how an admin gets narrowly scoped audited access. These are proposed permissions, not in the uploaded stakeholder document.

### Implemented in Phase 1 (DEC-15; pending stakeholder confirmation)
| Farm operation | Owner | Manager | Worker | Non-member |
|---|---|---|---|---|
| See farm in list / read details / list members | Yes | Yes | Yes | 404 |
| Edit farm profile and location | Yes | Yes | 403 | 404 |
| Archive farm | Yes | 403 | 403 | 404 |
| Add member | Any role | Workers only | 403 | 404 |
| Change a member's role | Yes | 403 | 403 | 404 |
| Remove member | Anyone* | Workers only | 403 | 404 |
| Leave the farm | Yes* | Yes | Yes | — |

\* Never the last owner: demoting, removing or leaving as the sole owner returns 400. Admin support access is not implemented.

### Implemented in Phase 2 (DEC-21; chosen by the product owner, pending stakeholder confirmation)
| Farm record operation | Owner | Manager | Worker | Non-member |
|---|---|---|---|---|
| Dashboard | Yes | Yes | Yes, without finance figures | 404 |
| List / read plots | Yes | Yes | Yes | 404 |
| Create / edit / archive plots | Yes | Yes | 403 | 404 |
| List / read activities | Yes | Yes | Yes | 404 |
| Create activities | Yes | Yes | Yes | 404 |
| Mark any activity done / planned | Yes | Yes | Yes | 404 |
| Edit / delete an activity | Any | Any | Only ones they created (403 otherwise) | 404 |
| Transactions and financial summary (read, create, correct, void) | Yes | Yes | 403 | 404 |

Record ids are always looked up inside the farm in the URL, so another farm's plot, activity or transaction id returns 404, and a plot id from another farm in a request body is rejected with 400. Crop record permissions are below (Phase 3a), followed by livestock (Phase 3b) and animal care (Phase 3c).

## Required authorization test cases
1. A user with access to Farm A cannot list or retrieve private records of Farm B.
2. A buyer cannot retrieve unlisted farm expenses, veterinary records or workers.
3. A worker cannot invite an owner or remove the last owner.
4. A seller cannot modify another seller's listing or inquiry.
5. Public APIs cannot expose contact or personally identifiable details beyond explicitly published fields.
6. Role changes revoke or grant access without requiring a user to create a second account.

### Implemented in Phase 3a (DEC-24; pending stakeholder confirmation)
| Crop operation | Owner | Manager | Worker | Non-member |
|---|---|---|---|---|
| List crop types (catalog + farm's own) | Yes | Yes | Yes | 404 |
| Add / rename / delete the farm's own crop types | Yes | Yes | 403 | 404 |
| Change catalog crop types | 403 (admin only) | 403 | 403 | 404 |
| List / read planting cycles | Yes, with money | Yes, with money | Yes, `finance` is null | 404 |
| Start / edit / delete planting cycles | Yes | Yes | 403 | 404 |
| Record inputs | Yes, with cost | Yes, with cost | Yes, without cost (403 if a cost is sent) | 404 |
| Edit / delete inputs | Any | Any | Own inputs without a cost only | 404 |
| Record harvests | Yes | Yes | Yes | 404 |
| Edit / delete harvests | Any | Any | Own only | 404 |
| Season summary (money) | Yes | Yes | 403 | 404 |

Cycle, input and harvest ids are looked up inside the farm (and the cycle) in the URL. A plot, crop type or planting cycle id from another farm in a request body is rejected with 400.

### Implemented in Phase 3b (DEC-27; pending stakeholder confirmation)
| Livestock operation | Owner | Manager | Worker | Non-member |
|---|---|---|---|---|
| List species (catalog + farm's own) | Yes | Yes | Yes | 404 |
| Add / rename / delete the farm's own species | Yes | Yes | 403 | 404 |
| List / read animals, batches, movements, livestock summary | Yes, with prices | Yes, with prices | Yes, prices omitted | 404 |
| Register / edit / delete animals and batches | Yes | Yes | 403 | 404 |
| Record births and deaths | Yes | Yes | Yes (no price) | 404 |
| Record purchases, sales, slaughter, transfers, corrections | Yes | Yes | 403 | 404 |
| Correct or remove a movement | Yes | Yes | 403 | 404 |

Animal, batch and movement ids are looked up inside the farm (and the animal or batch) in the URL. A mother or species from another farm in a request body is rejected with 400.

### Implemented in Phase 3c (DEC-30; pending stakeholder confirmation)
| Care operation | Owner | Manager | Worker | Non-member |
|---|---|---|---|---|
| List / read health, feeding, production, breeding records | Yes, with costs | Yes, with costs | Yes, costs omitted | 404 |
| Record care | Yes, with cost | Yes, with cost | Yes, without cost (403 if a cost is sent) | 404 |
| Change / delete care records | Any | Any | Own records without a cost only | 404 |
| See care reminders, dismiss a reminder | Yes | Yes | Yes | 404 |
| Care summary | With costs | With costs | `costs` is null | 404 |

Record ids are looked up inside the farm. An animal or batch from another farm in a request body is rejected with 400, and the animal or batch of a record cannot be changed after creation.

### Implemented in Phase 4: marketplace (DEC-33 to DEC-38)
| Marketplace operation | Visitor (signed out) | Signed-in user | Shop owner (own data) | Other users | Platform admin |
|---|---|---|---|---|---|
| Search listings, view a published listing or a shop page | Yes | Yes | Yes | Yes | Yes |
| Create a shop | No (403) | Confirmed email only | — | — | Django admin |
| Create / edit / publish / close / delete listings, add photos | No | Needs a shop that is not suspended | Own only | 404 | Close via admin (moderation) |
| See a listing's private farm-record link | No | No | Own only | Never | Admin only |
| Send an inquiry | No | Confirmed email, not on own listing | — | — | — |
| Read / reply / close an inquiry | No | Participants only | Participant (seller side) | 404 | **Not registered in the admin** (no audited support access yet) |
| Mark a shop reviewed, suspend a shop | No | No | No | No | Yes (badge: admin portal, Django admin as fallback; suspend: Django admin) |

A listing may only link to cycles, batches or animals of farms where the seller is an owner or manager. Workers' farm records can't be linked.

### Implemented in Phase 5: offers, orders and stock (DEC-39 to DEC-42)
| Operation | Buyer (inquiry/order party) | Seller (shop owner) | Other users | Platform admin |
|---|---|---|---|---|
| Make an offer in an inquiry | Yes (confirmed email) | Yes | 404 | — |
| Accept / decline an offer | Only the other side's offer | Only the other side's offer | 404 | — |
| Withdraw an offer | Own offer | Own offer | 404 | — |
| See an order and its history | Yes | Yes | 404 | Read-only in Django admin |
| Mark handed over | No (403) | Yes | 404 | No |
| Confirm receipt (complete) | Yes | No (403) | 404 | No |
| Cancel (before hand-over, not while marked paid) | Yes | Yes | 404 | No |
| Mark / unmark paid offline | No (403) | Yes | 404 | No |
| Record a completed order in farm finance | Own side, in a farm where they are owner/manager (other farms: 404, worker: 403) | Same | 404 | — |
| See the other side's finance entry | Never | Never | Never | — |
| Read / change a listing's stock ledger | No | Own listings (not while suspended) | 404 | Read-only in Django admin |

Offers, orders, events and stock movements can't be added, changed or deleted in the Django admin; they change only through the API rules.

### Implemented in Phase 6a: transport (DEC-44 to DEC-46)
| Operation | Visitor | Requester | Provider (own profile) | Other users | Platform admin |
|---|---|---|---|---|---|
| Browse providers, view a provider page | Yes | Yes | Yes | Yes | Yes |
| Create / edit a transport profile | No | Confirmed email | Own only (not while suspended) | — | Review badge (admin portal, Django admin as fallback), suspend (Django admin) |
| Send a request | No | Confirmed email, not to own profile, provider taking requests | — | — | — |
| Read a request (with pickup/drop-off details) | No | Own requests | Requests sent to them | 404 | Read-only in Django admin |
| Quote, decline, record pickup and delivery | No | No (403) | Yes | 404 | No |
| Accept the quote | No | Yes | No (403) | 404 | No |
| Cancel before pickup | No | Yes | Only once scheduled | 404 | No |
| See the linked marketplace order | No | If a party to it | Never | Never | — |
| Record a delivered job in farm finance | No | Own side, in an owned/managed farm | Same | 404 | — |

### Implemented in Phase 6b: community (DEC-47 to DEC-50)
| Operation | Visitor | Signed-in user (confirmed email) | Expert | Author (own post) | Moderator (`is_staff`) |
|---|---|---|---|---|---|
| Read published articles, questions, answers (not hidden) | Yes | Yes | Yes | Yes | Yes |
| Write / publish articles | No | No (403) | Yes | Edit own unless hidden | Only if also an expert |
| Ask, answer | No | Yes | Yes | Edit own unless hidden | Yes |
| Report content | No | Yes, not own content | Yes | — | Yes |
| See the report queue and moderation log | No | No (403) | No (403) | No | Yes |
| Hide / restore / dismiss / mark Kinyarwanda reviewed | No | No | No | No | Yes (logged) |
| Grant / revoke expert status | No | No | No | No | Django admin only |

### System administrator portal (DEC-60, DEC-61)
| Operation | Visitor | Signed-in user | Moderator (`is_staff`) | System admin (`is_superuser`) |
|---|---|---|---|---|
| Overview, system health, report | No (403) | No (403) | No (403) | Yes |
| List people (contact details, roles, farm names) | No | No | No | Yes |
| List registered farms (no finance or notes) | No | No | No | Yes, read-only |
| Approve / reject a registration | No | No | No | Yes (logged) |
| List shops and transport companies for review, with owner contact details and notes | No | No | No | Yes |
| Give / remove the review badge | No | No | No | Yes (recorded with who and when; DEC-64) |
| Sign in while pending or rejected | No (403 with the reason) | — | — | — |

### Transport company portal (DEC-62)
| Operation | Visitor | Signed-in user | Transport company (profile owner) |
|---|---|---|---|
| Company dashboard | No | 404 without a profile | Own jobs only |
| Transport requests for an order | No | Only the ones they sent | Not shown which order a job is for |

Chats (DEC-68): a signed-in user with a confirmed email can write to any company that isn't suspended; only the customer and the company can read or answer a chat, everyone else gets 404. They are not registered in the Django admin.

The `transporter` role only changes navigation; access depends on owning the profile or being a party to the request.

### Portals and finance across farms (DEC-63)
| Operation | Visitor | Farm worker | Farm owner / manager |
|---|---|---|---|
| Farm list with `farm_type` filter | No | Own memberships only | Own memberships only |
| `/finance/transactions/`, `/finance/summary/` | No | That farm is left out; 403 when asked for by id | Farms they own or manage |

Asking for the finance of a farm the user is not a member of answers 404. `portals` in `/auth/me/` is read-only and only decides which menu is shown; it grants no access. Administrators get only `system`.

### Cooperatives (DEC-65)
| Operation | Visitor | Signed-in user | Asked to join | Member | Manager | System admin |
|---|---|---|---|---|---|---|
| Search approved cooperatives (name, description, district) | No (403) | Yes | Yes | Yes | Yes | Yes |
| Apply to register one, ask to join | No | Confirmed email | — | — | — | — |
| Read address, collection centres and announcements | No | 404 | 404 | Yes | Yes | 404 |
| See members and join requests: name, phone number, district, role | No | 404 | 404 | 403 | Own cooperative | 404 |
| Accept or refuse requests, change roles, remove members | No | 404 | 404 | 403 | Own cooperative | 404 |
| Change details, collection centres and announcements | No | 404 | 404 | 403 | Own cooperative | 404 |
| List all cooperatives with totals (members, managers, centres), never names of members | No (403) | No (403) | No (403) | No (403) | No (403) | Yes |
| Suspend a cooperative or lift the suspension | No (403) | No (403) | No (403) | No (403) | No (403) | Yes (logged) |
| See applications with the applicant's contact details; approve or reject | No (403) | No (403) | No (403) | No (403) | No (403) | Yes (logged) |

- Managing a cooperative gives **no** access to a member's farms or finance (404, tested). Email addresses are never in a manager's response.
- When someone leaves, is refused or is removed, managers no longer see their details.
- A pending, rejected or suspended cooperative answers 404 to everyone, including its managers.
- The last manager can't leave, be removed or become an ordinary member.

### Platform roles (DEC-66)
| Operation | Visitor | Signed-in user | System admin |
|---|---|---|---|
| Choose roles | At registration, then approved (DEC-61) | No | — |
| Ask for one more role, see own requests | No | Yes | No (403) |
| Approve or reject a request | No | No (403) | Yes (logged) |
| Register a farm | No | Farmer role, or already owns a farm (else 403) | — |
| Open a shop | No | Farmer or Supplier role and confirmed email (else 403) | — |
| Create a transport profile | No | Transport company role and confirmed email (else 403) | — |

Existing farms, shops and transport profiles don't need the role to keep working. Roles never give access to another person's data.

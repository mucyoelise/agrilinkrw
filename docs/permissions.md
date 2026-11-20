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

\* Never the last owner: demoting, removing or leaving as the sole owner returns 400. Worker edit rights for crop/livestock records are decided in Phase 3. Admin support access is not implemented.

## Required authorization test cases
1. A user with access to Farm A cannot list or retrieve private records of Farm B.
2. A buyer cannot retrieve unlisted farm expenses, veterinary records or workers.
3. A worker cannot invite an owner or remove the last owner.
4. A seller cannot modify another seller's listing or inquiry.
5. Public APIs cannot expose contact or personally identifiable details beyond explicitly published fields.
6. Role changes revoke or grant access without requiring a user to create a second account.

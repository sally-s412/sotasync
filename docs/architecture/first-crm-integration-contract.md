# First real integration slice — CRM Lead

Status: **IMPLEMENTED + TESTED locally** (real PostgreSQL 16 behind PgBouncer in transaction mode, KimKim-ERP-API baseline run from a local copy). **Not** deployed; not Production-ready until verified on an approved Staging (Phase C).

Flow: Login → Select tenant → Create lead → Update lead → Reload → Verify persistence in PostgreSQL.

## Endpoints used (from `@sotasync/contracts`, unchanged)
| Step | Method & path | Contract | Headers | Server guarantees relied on |
|---|---|---|---|---|
| Login | `POST /api/v1/auth/login` | `platform.yaml` `Credentials` → `Session` | — | scrypt check, DB rate limit, opaque token (hash stored) |
| List workspaces | `GET /api/v1/workspaces` | `WorkspaceList` | Bearer | active memberships only |
| Select tenant | `POST /api/v1/workspaces/{id}/select` | `Session` (tenant-bound token) | Bearer | membership re-checked; 404 if not a member |
| Current actor | `GET /api/v1/me` | actor with `permissions` | Bearer | permissions from server role |
| List leads | `GET /api/v1/leads?limit=` | `LeadPage` (cursor) | Bearer | tenant-scoped, module entitlement `crm` |
| Read lead | `GET /api/v1/leads/{id}` | `Lead` + `ETag: "<version>"` | Bearer | 404 for other tenants |
| Create lead | `POST /api/v1/leads` | `LeadInput` → 201 `Lead` | Bearer, `Idempotency-Key` (UUID, one per user intent) | replay returns the original response; same key + different body → 409 |
| Update lead | `PATCH /api/v1/leads/{id}` | `LeadPatch` → `Lead` | Bearer, `If-Match: "<version>"` | 412 `VERSION_MISMATCH` on stale version |
| Logout | `POST /api/v1/auth/logout` | — | Bearer | token revoked |

## Frontend implementation (branch `claude/api-adapters`)
| Layer | File |
|---|---|
| Build-time mode (no runtime fallback) | `apps/web/src/services/data/mode.ts` |
| Ports (screen models) | `apps/web/src/services/data/ports.ts` |
| HTTP client (only place that calls `fetch`) | `apps/web/src/services/data/http/client.ts` |
| API adapters | `http/session.ts`, `http/leads.ts` (typed by generated contract types) |
| Mock adapter (Demo) | `mock/leads.ts` over the existing browser store |
| Errors | `errors.ts` — one `ApiError` with kinds unauthorized / forbidden / not_found / validation / conflict / precondition / rate_limited / network / timeout / server |
| Hooks | `hooks.ts` — cached queries, prefix invalidation, single-flight, mutations with duplicate-submit guard and Idempotency-Key reuse only when the outcome is unknown |
| Session | `session-store.ts` — Bearer token in `sessionStorage` (this tab) until cookie transport (ADR-004 rev 2) is enabled on a same-site domain |
| Screens | `apps/web/src/api-app/` — `ApiShell`, `LoginPage`, `WorkspacesPage`, `LeadsApiPage`, `LeadApiDetail`; reuse the app kit (Header, DataTable, FormDrawer, DL) |
| Demo isolation | `ApiApp` is code-split and rendered only when `VITE_DATA_MODE=api`; `/demo` role picker is unchanged and redirects to `/login` in api mode |

## Test evidence (`qa/e2e-lead-slice.mjs`, 13/13, run twice)
1. Unauthenticated `/app` → `/login`.
2. Wrong password → error, no session stored.
3. Login → select tenant → active tenant shown, empty state.
4. Client validation blocks invalid input; DB count stays 0.
5. Create with double click → exactly 1 row in PostgreSQL (`"Lead"` table, correct `tenantId`, version 1).
6. Update → version 2 in DB; values survive reload.
7. Concurrent modification → 412 message, stale write does not overwrite (DB checked).
8. Response lost after the server committed (connection reset injected) → user retry reuses the key → still 1 row.
9. Cross-tenant: another company's user gets the not-found state for the lead URL; list empty.
10. Viewer: no create button; API write → 403.
11. Revoked/expired token → back to login with explanation.
12. Logout → token rejected by the server (401).
13. No uncaught page errors.

Demo regression on the same build: `qa/run-qa.mjs` 63/63, `qa/verify-demo-runtime.mjs` 10/10.

## Contract gaps found (need contract change or PO decision before the Demo lead screens can move to the port)
| # | Gap | SotaSync Demo model | API contract today | Proposal |
|---|---|---|---|---|
| G1 | Lead qualification fields | `industry`, `city`, `estValue` (required in Demo form) | not present | Add optional `industry`, `city`, `estimatedValue: Money` to `LeadInput/LeadPatch/Lead` (non-breaking) |
| G2 | Status `contacted` | 5 states incl. `contacted` | 4 states (`new, qualified, converted, disqualified`) — PO decision D-W1-4 | PO: keep 4 states and model "contacted" as an activity, or add the state (Q7) |
| G3 | Lead score | `score` 0–100 | not present | Defer (AI/rules later) |
| G4 | Conversion result | Account + Contact + Opportunity | Customer only (create or link) | Extend `:convert` to optionally create contact + opportunity in the same transaction |
| G5 | Duplicate detection | rejects same email/phone | none on create | Add `409 LEAD_DUPLICATE` (tenant-scoped, normalised phone/email) |
| G6 | Owner selection | pick any CRM user | `ownerId` must be an employee; no employee list endpoint | Add `GET /employees?permission=lead:write` (lookup) |
| G7 | Delete lead | allowed before conversion | not in contract | Keep out (disqualify instead) unless PO wants delete |
| G8 | Lead history | audit timeline | audit stored, no read endpoint for leads | Add `GET /leads/{id}/history` (like quotations) |

Until G1–G6 are closed, the Demo keeps its current lead screens; api mode uses the slice screens above.

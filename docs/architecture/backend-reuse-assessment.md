# Backend reuse assessment — KimKim-ERP / KimKim-ERP-API

Status: **COMPLETE (read-only audit)** · 2026-12-10 · auditor: Full-stack Product Engineering Lead
Scope: PO decision D1 "inspect before rebuilding". Nothing in either repository was changed.

## 1. What exists

| Repository | Owner | What it is | Commit audited |
|---|---|---|---|
| `sally-s412/KimKim-ERP` | PO (transferred 10/12) | React/Vite FE prototype (hash router, 263 routes, mostly mock) **plus the OpenAPI contracts** (`contracts/openapi/*.yaml`) and an HTTP client layer (`src/api/`) | 8c952be |
| `continuity243/KimKim-ERP-API` | Tùng | **Working backend**: NestJS 11 (Express adapter), Prisma 7 + `@prisma/adapter-pg`, PostgreSQL 17, Node 24; ~2,000 lines TS; 5 migrations; deployed to Render (free plan, Singapore) with Neon | d8891df |

### 1.1 Implemented in KimKim-ERP-API (verified in source)

| Area | Endpoints (`/api/v1`) | Notes |
|---|---|---|
| Identity | `POST auth/register`, `auth/login`, `auth/logout`; `GET/POST workspaces`; `POST workspaces/{id}/select`; `GET/POST workspaces/{id}/members`; `PATCH workspaces/{id}/modules`; `GET me` | Accounts independent of employees; scrypt (N=32768); opaque `kk_` tokens, only SHA-256 stored; 5 h expiry; logout revokes; DB-persisted IP rate-limit (20/15 min); owner protected; self-change blocked |
| Authorization | global `AuthGuard` + `@Permit(permission)` | Membership, role → permission map, module entitlement (crm/sales/care) checked **every request**. Optional OIDC (JWKS) path |
| CRM | `customers` CRUD; `leads` CRUD + `:qualify` `:disqualify` `:convert`; `contacts`, `opportunities`, `activities` CRUD; `customers/{id}/timeline` | Cursor paging, ETag/If-Match, Idempotency-Key on creates/convert |
| Quotations (W2/W3) | CRUD + `:submit` `:approve` `:request-changes` `:mark-sent` `:record-response` `:expire` `:record-contract` `:create-order` | Line-level rounding (half-up, minor units), self-approval blocked, `allowedActions` + `postApprovalActions`, number `BG-YYYY-NNNN` via per-tenant sequence |
| Sales orders (W4) | `GET sales-orders`, `GET sales-orders/{id}`; create via quotation `:create-order` | One order per accepted quotation with recorded contract |
| Finance (Techfest) | `POST receivables/{id}/issue`, `GET receivables/{id}`, `POST receivables/{id}/payments` | Partial payment, overpayment rejected, duplicate reference rejected, version check, advisory lock |
| Care (Techfest) | `GET/POST tickets`, `GET tickets/{id}`, `PATCH tickets/{id}` (assign/resolve/reopen), `GET tickets/assignees` | SLA fixed at 24 elapsed hours (comment: "until policy approved") |
| Catalog | `GET catalog` (read only) | |
| Demo | `POST demo/sessions`, `POST demo/roles/{role}` | Synthetic tenants, expiring tokens |
| Cross-cutting | RFC 9457 problem+json with `code`; `pg_advisory_xact_lock` per resource; idempotency table storing original response (fingerprint incl. If-Match); `AuditEvent` table; Swagger from the contract snapshot; `Cache-Control: private, no-store` | |

Tests: `node:test` integration suite against real Postgres in GitHub Actions (6 scenario tests covering Swagger, W1 idempotency + concurrency + conversion + **tenant isolation**, W2 totals + approval permissions, W3/W4, CRM workspace, Techfest flows) + identity test (revoked sessions, multi-workspace, role change, disabled membership/module).

## 2. Assessment against the approved ADRs

| Requirement (ADR / D#) | KimKim-ERP-API today | Gap → action |
|---|---|---|
| tenant_id + composite FKs (ADR-003) | **Yes** — every business table keyed `(tenantId, id)`, FKs composite | Reuse |
| RLS (ADR-003) | **No** — isolation is application-level `where tenantId` only | **Add** RLS as defence-in-depth (migration + Prisma extension, see §4) |
| Server-side RBAC + entitlements (ADR-004) | Yes, coarse role→permission map in code | Adapt: move map to DB (`roles`, `role_permissions`) for configurable Sales Manager approval (D5) |
| Secure sessions (ADR-004) | Opaque token, hashed, revocable, 5 h; **sent as Bearer, kept in sessionStorage** | Adapt transport: HttpOnly cookie on same-site custom domain for browsers; keep Bearer for API clients (ADR-004 rev.) |
| CSRF / strict CORS | Not needed for Bearer; CORS via `CORS_ORIGINS` | Add CSRF (Origin check + custom header) once cookies are used |
| Rate limiting | Auth only, DB-backed | Extend to write endpoints per tenant/actor |
| Idempotency, optimistic concurrency | **Yes**, solid | Reuse; fix weak-ETag compare noted by FE (`ifMatchValue` shim) |
| Audit | `AuditEvent` (resource, action, from/to status) | Adapt: add `before/after` JSON diff, request id, IP/user-agent |
| Quote approval ≠ acceptance (D4) | Separate tracks (`status` vs `deliveryStatus`); response stores `evidenceUrl`, recorded by owner | Adapt: evidence type + independent verification (see quote-workflow.md) |
| Payments auditable, void/reversal (D6) | Record only; no void/reversal | **Add** reversal entry with reason; never delete |
| SLA configurable (D7) | Hard-coded 24 h | **Replace** with tenant SLA policy (sla-policy-proposal.md) |
| Background work | None (all synchronous) | Add outbox + jobs (ADR-007) |
| Hosting Vercel-first (D10) | Render Docker; migrations at container start; `max: 5` pg pool | Adapt: Vercel Function entrypoint, migrations in CI with `DIRECT_URL`, pooled Neon URL, `attachDatabasePool` |
| Platform Core breadth (D3) | Tenants, users, memberships, modules | Add notifications, org settings, API clients/keys, webhooks |
| CRM/ERP/Care/Mail/HRM/Education | CRM ✔, Quote→SO ✔, receivable ✔, tickets basic ✔; Mail/HRM/Education ✘ | Build missing modules on the same platform layer |

**Code quality:** compact, consistent and security-aware (timing-safe compare, constant-time dummy hash on unknown email, advisory locks, idempotent replays, problem+json). Weaknesses: request bodies typed `any` then validated by ajv against the contract (acceptable), JSON columns for lines/totals/history (fine for now, limits reporting), single-file modules (fine at this size).

## 3. Endpoint mapping to the SotaSync v1 contract

Convention decision: **adopt KimKim conventions as the SotaSync v1 baseline** — `:verb` action endpoints, cursor paging `{items, page:{nextCursor,hasMore}}`, problem+json with `code`, Idempotency-Key, ETag/If-Match, money in integer minor units + ISO currency, `allowedActions`. `api-contract-map.md` is aligned to this.

| SotaSync FE area (`useDb` consumer) | KimKim endpoint | Decision |
|---|---|---|
| Login / role picker (Production) | `auth/*`, `workspaces/*`, `me` | **Reuse** (transport adapt to cookie) |
| Platform → users/roles | `workspaces/{id}/members`, `…/modules` | **Adapt** (DB-driven roles, entitlements per plan) |
| CRM → leads list/detail/convert | `leads`, `leads/{id}:qualify|:disqualify|:convert` | **Reuse** |
| CRM → customers, Customer 360 | `customers`, `contacts`, `opportunities`, `activities`, `customers/{id}/timeline` | **Reuse** |
| ERP → quotations | `quotations` + actions | **Reuse + adapt** (evidence/verification, configurable approver, unified `allowedActions`) |
| ERP → sales orders | `quotations/{id}:create-order`, `sales-orders` | **Reuse** (contract prerequisite → PO decision Q4) |
| ERP → receivables / payments | `receivables/{id}…` | **Adapt** (allocation across invoices, reversal, list endpoint) |
| Care → tickets | `tickets` | **Adapt** (SLA policy, priorities, pause/resume, escalation) |
| Catalog / products | `catalog` (read) | **Adapt** (CRUD, price lists) |
| Dashboards | — | **Build** (read models over live data) |
| Mail automation | — | **Build** (BE-02b) |
| HRM Lite, Education | — | **Build** (BE-04/05; Education after privacy approval) |
| API & Integration (clients, keys, webhooks) | — (design in `backend-next.md`) | **Build** |
| AI | — | Tùng's AI service; platform exposes tool API + delegation (ai-integration-contract.md) |

## 4. Recommendation

**ADAPT — use KimKim-ERP-API as the backend baseline. Do not rebuild Identity, CRM, Quotations, Sales Orders, Receivables or Tickets.**

1. **Import, don't fork-and-diverge.** Bring the code into `sotasync/apps/api` with history (`git subtree add` of a tagged commit) and attribution, *after* PO + Tùng agree (Q1 below). Tùng's repository is not modified; it becomes read-only/archived at his discretion. Until agreement, SotaSync work continues on platform foundations that do not duplicate these modules.
2. **Keep Prisma 7** (revises ADR-002, which proposed Drizzle). Rewriting working, tested data access to Drizzle would cost a sprint for no product gain. Prisma 7 with `@prisma/adapter-pg` runs without the Rust query engine, which suits Vercel Functions. RLS is applied with a Prisma client extension that wraps each operation in a transaction beginning with `SELECT set_config('app.tenant_id', $1, true)` — transaction-scoped, so it is safe on Neon's PgBouncer transaction pooling (session `SET` is not).
3. **Keep the Express adapter** (revises ADR-002, which proposed Fastify). Vercel documents zero-config NestJS deployment; the existing code uses Express types and middleware. Fastify brings no measurable benefit for this workload on Functions.
4. **Contracts:** move `KimKim-ERP/contracts/openapi/*.yaml` into `packages/contracts` (they are the source the backend's Swagger, validation and types already read). FE types are generated from them; zod schemas for forms derive from the same source.
5. **FE client layer:** reuse `KimKim-ERP/src/api/{client,idempotency,session}.ts` patterns in `apps/web/src/services/api` (Bearer → cookie + CSRF header, ETag/If-Match, Idempotency-Key with double-submit guard, problem+json → typed errors, no mock fallback).
6. **Security fixes before Production:** add RLS; move role map to DB; cookie transport + CSRF; extend rate limiting; audit diffs; remove the staging token page from Production builds (already gated by `APP_ENV=staging`, keep gate and add test).

Risk if not reused: duplicate W1–W4 work (≈3–4 sprints), two divergent contracts, and the brief's explicit prohibition on duplicating Leads/Customers/Quotations.

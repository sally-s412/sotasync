# SotaSync — Technical Assessment (Architecture Audit)

Status: **PROPOSAL — awaiting PO approval** · Date: 2026-12-10 · Scope: brief "Full-stack Production Engineering" §5

Evidence levels used here: **Inspected** = read in source/docs this session. **Not accessible** = could not be read. **Proposed** = recommendation, nothing built.

## 1. Sources inspected

| Source | Result |
|---|---|
| `sally-s412/sotasync` (main @ f0b4518) | Inspected: domain types, rules, mock store, services, `services/api/*`, routes, seed, Vercel config, QA suite |
| Product & PoC SRS v1.4 (09/12/2026) | Inspected (Drive export) |
| Techfest PoC SRS v2.3 (09/12/2026) | Inspected (docx export) |
| Product SRS v1.3 (linked from v1.4) | Not read; v1.4 states it consolidates v1.3 without changing approved rules |
| `sally-s412/KimKim-ERP` (FE prototype + OpenAPI contracts) and `continuity243/KimKim-ERP-API` (backend) | **Audited read-only on 10/12/2026** — see [backend-reuse-assessment.md](backend-reuse-assessment.md). The backend implements identity, CRM, quotations W2/W3, sales orders W4, receivables, tickets, with integration tests |
| Figma `iYc0gxmwtVWzvcwIHZOc1M` | Known from previous work; not re-audited for backend purposes |

## 2. Current frontend — what exists

- Vite 5 + React 18 + TypeScript, react-router v6. Single SPA with landing (`/`), demo entry (`/demo`) and app (`/app/*`, ~70 routes).
- **Domain layer** `src/domain/types.ts` (≈35 entity types) and `src/domain/rules.ts` (pure rules: quote totals, approval policy, order guard, invoice balance/state/aging, working days, leave overlap, validators).
- **Mock adapter**: `src/services/store.ts` keeps the *whole tenant dataset* in memory, mirrored to `localStorage` (`ss-db-v3`). `src/services/{crm,erp,hrm,edu,ai,platform}.ts` mutate it **synchronously** inside `update()` with validation, FE permission checks, audit and notifications.
- **Reads**: screens call `useDb()` (76 call sites) and filter/aggregate the full dataset in the component (dashboards compute KPIs client-side).
- `src/services/api/contracts.ts` — proposed async adapter interfaces (CRM/ERP/HRM/EDU/AI) with endpoint names; `http.ts` — unused fetch skeleton. Neither is wired.
- Permissions: 22 permission keys, 9 seeded roles; `can()` is explicitly documented as **not** a security boundary.
- QA: Playwright suite `qa/run-qa.mjs` (63 checks: routes, forbidden labels, key flows) — all against the mock adapter.
- Deployment: Vercel, root `vercel.json`, SPA rewrite. Demo = production URL `sotasync.vercel.app`.

## 3. Reuse assessment

| Asset | Verdict | Notes |
|---|---|---|
| UI components, screens, design tokens, i18n | **Reuse unchanged** | Brief forbids FE rebuild |
| `domain/types.ts` | **Reuse, then move to `packages/domain`** | Good shape; some fields are view-model/mock-specific (e.g. `Employee.initials`, `Employee.leaveBalance`, `Quote.version` semantics, `Ticket.comments` embedded) — split DTO vs persistence model |
| `domain/rules.ts` | **Reuse on both sides** | Pure functions; the server must be authoritative, the FE keeps them for instant feedback |
| Validators in services (`validateLead` …) | **Refactor** → shared zod schemas in `packages/contracts` | One schema validates the form and the API request |
| Mock services + store | **Keep for Demo** | Wrap behind the new port interfaces; no behaviour change |
| `services/api/contracts.ts` | **Refactor** | Starting point for the port interface; must add reads, pagination, ETag/version, idempotency key, `allowedActions` |
| Screens reading `useDb()` | **Refactor (largest FE task)** | Screens assume the whole dataset is local and synchronous. Production needs per-use-case query hooks (`useLeads(query)`, `useQuote(id)`, `useSalesKpis()`) served by paginated API endpoints. Plan: introduce hooks module by module; mock implementation selects from `Db`, API implementation uses TanStack Query |
| Synchronous mutations | **Refactor** | Become `Promise`-returning commands; screens already show toasts/errors, need pending + double-submit guards |
| Client-side dashboard aggregation | **Replace in Production** | Server aggregation endpoints (DASH-01: KPI must match DB and role scope) |
| QA suite | **Keep for Demo**; add API/E2E suites | Mock tests are not evidence of backend readiness |

## 4. Backend assets

- No backend code exists in `sally-s412/sotasync`.
- **Update 10/12:** KimKim-ERP-API is a sound NestJS + Prisma + PostgreSQL backend. Decision: **ADAPT** — import into `apps/api` as the baseline (after PO + Tùng agreement), keep Prisma and Express, add RLS, DB-driven roles, cookie/CSRF, jobs. Details: [backend-reuse-assessment.md](backend-reuse-assessment.md). Nothing in either KimKim repository was changed.

## 5. Gaps

### API contract gaps (vs SRS)
- No read/list contracts with pagination, filtering, sorting.
- No concurrency token (`version`/ETag + `If-Match`) — required by REL-01.
- No idempotency keys on create/convert/send/payment — required by CRM-01, REL-01, MAIL-01.
- No `allowedActions` on stateful resources — required by ERP-01.
- Missing domains: auth/session, tenant/membership, entitlements (PLT-03), audit query, notifications, customer care (tickets/SLA), mail (template/message/job/delivery event), API clients + signed webhooks (API-01), dashboards.
- Error model not defined → propose RFC 9457 problem+json with stable `code`.

### Data model gaps
- No tenant id on any entity (mock is single-tenant per workspace).
- `Invoice` is used as "receivable"; SRS names Receivable + PaymentAllocation. Proposed: `receivables` + `payments` + `payment_allocations` (supports one payment over several receivables later; overpayment check is per allocation).
- Quote approval and customer acceptance are fields on `Quote`; SRS requires two independent events with actor/time/audit → `approval_requests` + `quote_acceptances` tables.
- No ticket SLA events (`SLAEvent` in SRS), no mail tables, no API client/webhook tables, no entitlement table.
- `Employee.leaveBalance` should be a `leave_balances` ledger per type/year.
- Education guardian is embedded; becomes `guardians` (PII, consent).

### Security risks (current state)
- Demo has no auth by design; role switcher is client-side. Acceptable for Demo only (OPEN-06).
- All data and permissions live in the browser → **nothing in the current FE can be reused as a security control**.
- `http.ts` uses `credentials: 'include'` with a configurable base URL → needs strict CORS allow-list + CSRF protection when cookies are used.
- PII in Education (minors' data, guardians) needs lawful basis/consent policy (OPEN-08) before Production.

## 6. Requirement conflicts / decisions

**PO decided D1–D10 on 10/12/2026** (official PO decision). Resolution: D1 Claude full-stack, Tùng AI (SRS amendment: `srs-v1.4-amendment.md`); D2 Techfest on Demo; D3 roadmap in `roadmap.md`; D4/D5 `quote-workflow.md` (evidence policy pending approval); D6 reversal, no deletion; D7 `sla-policy-proposal.md`; D8 `education-privacy-checklist.md`; D9 Demo stays browser-only; D10 Vercel-first + Neon (`adr/ADR-006`). Original analysis kept below for traceability.

| # | Issue | Source | Proposal |
|---|---|---|---|
| D1 | **Backend ownership.** SRS v1.4 §24 assigns contract, tenant guard, CRUD, approvals, mail, finance, care, audit and dashboard aggregation to **Tùng**. This brief assigns the backend to Claude and AI only to Tùng | SRS §24 vs brief §2 | Confirm the brief supersedes SRS §24; update SRS |
| D2 | **Techfest is 11/12/2026.** SRS P0 Done = UAT-01..12 with real backend evidence + real email. Not achievable by tomorrow | PoC SRS §14, B9 | Techfest runs on the existing Demo (mock adapter, labeled data) per SRS Gate E fallback. Backend work targets the commercial Production track |
| D3 | **Mail automation** (MAIL-01..03, P0) and **Customer Care** (CARE-01, P0), **Entitlements** (PLT-03), **API keys/webhooks** (API-01) have no sprint in the brief | SRS vs brief §11 | Add: Care into BE-02, Entitlements into BE-00/03, Mail as BE-02b, API-01 into BE-06 |
| D4 | Quote state machine: FE has 9 states (`draft, pending, changes, approved, rejected, sent, accepted, declined, expired`); SRS says detailed transitions are OPEN | OPEN-02 | PO approves the state table in `api-contract-map.md` §ERP |
| D5 | Who approves quotes: seeded "Trưởng nhóm kinh doanh" lacks `erp.approve` (only Owner has it); SRS persona "Sales Manager" approves | SRS §3 | Grant `erp.approve` to Sales Manager role template |
| D6 | Payment corrections/refunds/reversal policy | OPEN-03 | Phase 1: append-only payments + `void` with reason and permission; refund out of scope |
| D7 | Ticket SLA thresholds / business hours | OPEN-04 | Configurable per tenant; default values need PO |
| D8 | Education is "Demo Fixture" in SRS; brief has BE-05 for Production | SRS §13 vs brief | Confirm Education is now commercial scope + PII policy (OPEN-08) |
| D9 | Demo data model: SRS PLT-01/UAT-10 describes an isolated sandbox with persistence; brief says Demo = browser persistence | SRS vs brief §4 | Keep browser persistence (brief). A DB-backed sandbox tenant can come later on Staging if needed |
| D10 | Hosting provider, region, budget, domain | brief §4 | PO chooses from options in `ADR-002` |

## 7. Recommendation (summary)

- **Repository:** TypeScript monorepo in `sally-s412/sotasync` (`apps/web`, `apps/api`, `packages/domain`, `packages/contracts`, `packages/config`). Tùng's AI service stays a **separate deployable** (own repo, any language) talking to `apps/api` over a versioned contract. → `ADR-001`
- **Backend (rev 2):** Modular monolith on the **KimKim-ERP-API baseline**: NestJS 11 (Express) + **Prisma 7** + PostgreSQL on **Neon**, OpenAPI 3.1 contracts, deployed as a **Vercel Function**. → `ADR-002`, `ADR-006`, `ADR-007`
- **Tenancy:** shared schema, `tenant_id` on every business row, composite tenant FKs, **PostgreSQL RLS** as defence-in-depth under app-level scoping. → `ADR-003`
- **Auth (rev 2):** reuse KimKim opaque revocable sessions (scrypt, hashed tokens); browser transport moves to HttpOnly cookie + CSRF on a same-site domain; OIDC SSO later; RBAC permissions + entitlements enforced in API guards. → `ADR-004`
- **FE integration:** ports-and-adapters — `DataPort` interface with `mock` (Demo) and `api` (Staging/Production) adapters, chosen at build time; no runtime fallback. → `ADR-005`
- **Environments:** Demo (unchanged Vercel project), Staging (new web + API + DB), Production (separate everything). → `environments.md`

Supporting documents: `erd.md`, `api-contract-map.md`, `ai-integration-contract.md`, `sprint-be-00.md`.

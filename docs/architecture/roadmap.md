# Production roadmap (D3) and quality gates

Status: scope **APPROVED** (D3); dates are estimates. "Reuse" = from KimKim-ERP-API baseline.

| Sprint | Scope | Reuse vs build | Gate |
|---|---|---|---|
| **BE-00 Foundation** | Monorepo, `apps/api` import, Vercel Staging + Neon, RLS, cookie/CSRF, roles in DB, audit diff, outbox/jobs, CI | Reuse identity/platform; build RLS, jobs, Vercel entry | sprint-be-00.md |
| **BE-01 CRM** | Leads (qualify/convert), customers, contacts, opportunities, activities, Customer 360; FE CRM switched to API adapter | Reuse | E2E #1, #6, #7, #8, #9 |
| **BE-02 ERP Lite + Care** | Catalog CRUD; quotes with configurable approval + evidence/verification; Sales Orders; receivables, invoices, **payment allocation**, void/reversal; tickets with SLA policy, assignment, reopen, history | Reuse quotes/SO/receivable/tickets; build allocation, reversal, SLA | E2E #2–#5; Q4, Q5, D7 approved |
| **BE-02b Mail Automation** | Templates, drafts (human or AI), review/verify recipients, human approval, idempotent queue, provider send, delivery-status webhooks, suppression, audit | Build | Provider chosen (Q6) |
| **BE-03 Dashboard & Platform** | KPI read models (Sales/AR/Mail/Care); notifications; org settings; MFA; **API & Integration**: API clients, scoped keys, webhook subscriptions, signed delivery, retry, audit | Build | |
| **BE-04 HRM Lite** | Employees, departments, leave, attendance basics | Build | |
| **BE-05 Education** | Admissions inquiries, counselor assignment, programs, applications, guardians, consent | Build | **Privacy checklist approved** |
| **BE-06 AI readiness** | Tool API, delegation tokens, run/callback endpoints, outbox events for Tùng's service, human-confirmation records | Build (design starts in parallel now) | Contract agreed with Tùng |

## Definition of done per slice
Schema + reviewed migration · OpenAPI contract · server authorization · tenant isolation (RLS + test) · validation · problem+json errors · audit · unit + integration tests · FE screens on the API adapter with loading/error/empty/pending/403/409/412 states · deployed and verified on Staging. Status is reported as IMPLEMENTED → TESTED → DEPLOYED TO STAGING; never "complete" without real API + persistent data.

## 10 critical E2E tests (Playwright against Staging)
| # | Scenario | Sprint |
|---|---|---|
| 1 | Lead create → qualify → convert → customer + opportunity exist | BE-01 |
| 2 | Quote create → submit → approve by a different user | BE-02 |
| 3 | Mark sent → record acceptance with evidence → verify → Sales Order created once | BE-02 |
| 4 | Receivable issued → partial payment → balance correct → reversal with reason restores balance | BE-02 |
| 5 | Unauthorized action (Sales approving, Viewer editing) → 403, UI hides action | BE-01/02 |
| 6 | Cross-tenant: tenant B opens tenant A's lead/quote id → 404 | BE-00/01 |
| 7 | Reload persistence: data survives reload and new session | BE-01 |
| 8 | Concurrent modification: two tabs edit → second gets 412 and a refresh prompt | BE-01 |
| 9 | Duplicate submission: double-click create/convert → one record (Idempotency-Key) | BE-01 |
| 10 | Demo regression: sotasync.vercel.app QA suite (63 checks) still passes | every PR |

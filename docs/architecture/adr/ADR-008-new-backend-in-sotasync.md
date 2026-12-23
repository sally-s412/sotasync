# ADR-008 — New backend in `sotasync/apps/api`

Status: APPROVED by PO 23/12/2026 · IMPLEMENTED (foundation + CRM lead slice) · TESTED (integration + E2E, local and CI)
Supersedes: the `apps/api` import part of ADR-001 and PO register Q1.

## Decision
Write a new backend in this repository instead of importing KimKim-ERP-API. KimKim-ERP-API stays a read-only pattern
reference; no code is copied from it and Tùng's repository is not modified.

The stack and rules of ADR-002/003/004/005 apply unchanged: NestJS 11 (Express), Prisma 7 with the `pg` driver adapter,
PostgreSQL 16, the OpenAPI contracts in `packages/contracts` as the source of truth.

## What the foundation guarantees
| Concern | How | Proven by |
|---|---|---|
| Tenant isolation | `tenantId` on business rows, composite FKs `(tenantId, id)`, `ENABLE`+`FORCE` RLS, tenant set per transaction with `set_config(..., true)` | `api.test.mjs` "database guarantees", "authorization and tenant isolation"; E2E cross-tenant check |
| Least privilege | App connects as a `LOGIN NOSUPERUSER NOBYPASSRLS` role in `app_rw`; no DELETE on business tables; migrations run with the owner (`DIRECT_URL`) | "the app role cannot delete business records" |
| Audit | `AuditEvent` append-only: trigger rejects UPDATE/DELETE/TRUNCATE for every role, the app role can only INSERT; every write records before/after | "audit is append-only…" |
| Sessions | Opaque bearer token, only SHA-256 stored, 5 h expiry, revoked on logout, membership re-checked on every request | identity tests; E2E logout/revoked checks |
| Passwords | scrypt (N=16384), constant work for unknown emails, 10 failures / 15 min → 429 | "wrong password and unknown email look the same…" |
| RBAC | Role → permission map on the server; permission and module entitlement checked before body validation | viewer 403, module 403 tests |
| Writes | `Idempotency-Key` stored in the same transaction as the write (concurrent duplicates → one row), `If-Match` → 412, ETag | idempotency and If-Match tests |
| Errors | `application/problem+json` with stable `code` and field `errors[]`; no internals leaked | platform tests |
| Migrations | Own runner, one transaction per file, checksum guard; additive only | "an edited migration is refused" |

## Scope of this step
Identity (register/login/logout), workspaces (list, select, members, modules; self-service creation off unless
`ALLOW_WORKSPACE_CREATION=true`, matching the invitation-only decision), `/me`, leads (list/search/paging, read, create,
update, qualify, disqualify, convert to a new or existing customer), `/healthz`, `/readyz`.

**Added 24/12/2026 (ERP quotation-to-order):** customers (`crm.yaml`), quotations W2/W3 (`quotations.yaml`), draft sales
orders (`sales-orders.yaml`) and the additive extension `erp-controls.yaml` (second-person verification of acceptance
evidence, workspace controls for self-approval and verification). Quotation history and contracts are insert-only for
the app role; numbers come from a per-workspace sequence (`BG-YYYY-NNNN`, `DH-YYYY-NNNN`).

**Added 24/12/2026 (receivables):** invoices from sales orders and manually recorded payments (`invoices.yaml`, draft).
Payments are insert-only for the app role; a correction is a reversal entry, at most one per payment (unique index),
and the invoice row is locked while a payment is recorded so concurrent payments cannot exceed the balance.

Not yet: care, P2 (suppressions, API keys, webhooks, runs), outbox/jobs (ADR-007),
SSO providers (the endpoint returns an empty list), cookie mode (needs Q3 domain), Staging deploy.

## Consequences
- The Demo (`sotasync.vercel.app`, mock mode) does not use this backend and is unchanged.
- The web app's `api` mode now has a backend in the same repository; CI runs the API tests and the lead-slice E2E on PostgreSQL 16.
- Staging on Neon + Vercel free tiers is approved (Q2); it waits for the PO to enter credentials in the secure form.

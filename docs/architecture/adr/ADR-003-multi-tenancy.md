# ADR-003 — Multi-tenancy and isolation

Status: **Proposed** · 2026-12-10

## Decision (proposed)
1. **Shared database, shared schema.** Every tenant-owned table has `tenant_id uuid not null`.
2. **Tenant-scoped keys.** Business tables use `(tenant_id, id)` as a unique key; foreign keys between tenant tables are composite `(tenant_id, x_id) → (tenant_id, id)`, so a row can never reference another tenant's row even by a bug.
3. **Request tenant context.** Resolved from the authenticated session's *active membership* (never from a client-supplied header alone). A user with several memberships switches tenant via `POST /v1/session/tenant`, which re-checks membership.
4. **Application scoping.** All repository methods take a `TenantContext`; a lint rule/test forbids queries on tenant tables outside the scoped repository helpers.
5. **PostgreSQL RLS (defence in depth).** RLS enabled + forced on every tenant table with policy `tenant_id = current_setting('app.tenant_id')::uuid`. The API connects as a role **without** `BYPASSRLS`; each request runs in a transaction that does `SET LOCAL app.tenant_id = …`. Migrations run as a separate owner role. Platform-level jobs that must span tenants use a dedicated role and are audited.
6. **Unique constraints are per tenant** (e.g. `unique (tenant_id, lower(email))` on leads, `unique (tenant_id, number)` on quotes).
7. **No cross-tenant inference.** Lookups by id outside the tenant return 404 (not 403); list counts, search and dashboards are computed inside the RLS transaction; document numbers are per-tenant sequences.
8. **Tests:** every module ships a cross-tenant test (read, update, delete, reference) that must fail with 404; an RLS test runs raw SQL without `app.tenant_id` and expects zero rows.

## Why RLS in addition to app scoping
App scoping alone fails silently on one missing `where`. RLS turns that bug into "no rows". Cost: per-request transaction + `SET LOCAL`, careful pooling (transaction-mode poolers must keep the setting inside the transaction — using `SET LOCAL` inside the request transaction satisfies this).

## Demo
The Demo keeps its browser store and is not a tenant of the Production database.

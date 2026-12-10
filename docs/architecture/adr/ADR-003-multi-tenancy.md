# ADR-003 — Multi-tenancy and isolation

Status: **APPROVED** (PO 10/12/2026), revision 2 — validated for Neon transaction pooling and Prisma.

## Revision 2 — implementation under Neon pooling
- Tenant ids stay **text** (`org_<uuid>`, as in KimKim-ERP-API) — not converted to uuid, to avoid a destructive migration.
- Tenant context is set **only** with `SELECT set_config('app.tenant_id', $1, true)` as the first statement of an explicit transaction (transaction-scoped). Session `SET`/`SET LOCAL` outside a transaction is forbidden: Neon's PgBouncer transaction pooling would leak it to other clients.
- Prisma: a client extension (`forTenant(tenantId)`) wraps every operation in `$transaction([set_config, op])`; existing interactive transactions call `set_config` first. A lint/test forbids the unscoped client in module code.
- RLS policy: `USING (tenant_id = current_setting('app.tenant_id', true))` + `WITH CHECK` same; `FORCE ROW LEVEL SECURITY`; runtime role `app_rw` without `BYPASSRLS`; migrations as owner role via `DIRECT_URL`. Identity tables (`User`, `LoginSession`, `AuthAttempt`) are global and excluded; `Membership` reads by user go through a `SECURITY DEFINER` function.
- Tests: cross-tenant read/update/reference → 404; raw query without context → 0 rows; pooled-connection leak test (two tenants interleaved on one pooled connection).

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

# @sotasync/api

NestJS + Prisma + PostgreSQL backend for the SotaSync Production UI (`VITE_DATA_MODE=api`). Contracts:
`packages/contracts/openapi`. Decisions: `docs/architecture/adr/ADR-008-new-backend-in-sotasync.md`.

## Run locally
```bash
# 1. a PostgreSQL 16 database, then migrations as the owner (creates the least-privileged app login role)
DIRECT_URL=postgresql://postgres@localhost:5432/sotasync APP_DB_USER=sotasync_app APP_DB_PASSWORD=<local-only> npm run db:migrate -w @sotasync/api
# 2. the API as the app role (RLS applies)
npm run build -w @sotasync/api
DATABASE_URL=postgresql://sotasync_app:<local-only>@localhost:5432/sotasync ALLOW_WORKSPACE_CREATION=true npm start -w @sotasync/api
# 3. the web app in api mode
VITE_DATA_MODE=api API_PROXY_TARGET=http://127.0.0.1:3000 npm run dev
```

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | App role connection (pooled in hosted environments). Never the owner. |
| `DIRECT_URL` | Owner connection, migrations only. |
| `APP_DB_USER` / `APP_DB_PASSWORD` | Optional: migrator creates/updates this login role in `app_rw`. |
| `ALLOW_WORKSPACE_CREATION` | `true` allows self-service workspaces (local, CI, Staging tests). Off by default. |
| `PORT`, `HOST`, `DB_POOL_MAX` | Server and pool settings. |

## Test
```bash
TEST_ADMIN_URL=postgresql://postgres@localhost:5432/postgres npm test -w @sotasync/api
```
Each run creates and drops its own database. The lead-slice E2E (`qa/e2e-lead-slice.mjs`) runs against this API in CI.

## Rules
- Every tenant query runs inside `withTenant()` (transaction-local `app.tenant_id`); never a session-level `SET`.
- Migrations are additive; an applied migration is never edited (the runner refuses it).
- Audit events are append-only; corrections are new records.

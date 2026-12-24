# @sotasync/api

NestJS + Prisma + PostgreSQL backend for the SotaSync Production UI (`VITE_DATA_MODE=api`). Contracts:
`packages/contracts/openapi`. Decisions: `docs/architecture/adr/ADR-008-new-backend-in-sotasync.md`.

## Endpoints (under `/api/v1`)
| Area | Endpoints | Contract |
|---|---|---|
| Identity | `POST /auth/register`, `/auth/login`, `/auth/logout`, `GET /auth/sso/providers` | `platform.yaml` |
| Workspaces | `GET/POST /workspaces`, `POST /workspaces/{id}/select`, `GET/POST /workspaces/{id}/members`, `PATCH /workspaces/{id}/modules`, `GET/PATCH /workspace-settings` | `platform.yaml`, `erp-controls.yaml` |
| CRM | `GET /me`, `/customers`, `/leads` (+ `:qualify`, `:disqualify`, `:convert`), `/opportunities`, `/activities` | `crm.yaml`, `crm-workspace.yaml` |
| Catalogue | `GET/POST /products`, `GET/PATCH /products/{id}` | `products.yaml` |
| Sales | `/quotations` (+ `:submit`, `:approve`, `:request-changes`, `:mark-sent`, `:record-response`, `:verify-response`, `:expire`, `:record-contract`, `:create-order`), `GET /sales-orders` | `quotations.yaml`, `sales-orders.yaml`, `erp-controls.yaml` |
| Receivables | `GET/POST /invoices`, `GET /invoices/{id}`, `POST /invoices/{id}:cancel`, `POST /invoices/{id}/payments`, `POST /payments/{id}:reverse` | `invoices.yaml` |
| Care | `GET/POST /tickets`, `GET /tickets/{id}`, `POST /tickets/{id}:reply|:note|:transition|:assign|:reprioritize`, `GET/PATCH /care/sla-policy` | `care.yaml` |
| Email | `GET/POST /emails`, `GET /emails/{id}`, `POST /emails/{id}:retry`, `GET /email/settings`, `GET/POST /email/suppressions`, `POST /email/suppressions/{id}:lift`, `GET /internal/cron/email` (CRON_SECRET) | `email.yaml` |
| AI (platform side) | `GET/PATCH /ai/settings`, `GET/POST /ai/runs`, `GET /ai/runs/{id}`, `POST /ai/runs/{id}:cancel`, `POST /ai/callbacks/runs` (HMAC), `POST /ai/tools/{tool}` (tools token + delegation), `GET /ai/approvals`, `POST /ai/approvals/{id}:approve|:reject` | `ai.yaml` |
| Integrations | `GET/POST /integrations/api-keys`, `POST /integrations/api-keys/{id}:revoke`, `GET/POST /integrations/webhooks`, `PATCH /integrations/webhooks/{id}`, `POST /integrations/webhooks/{id}:test`, `GET /integrations/webhooks/{id}/deliveries`, `POST /integrations/deliveries/{id}:retry`, `GET /integrations/jobs`, `GET /internal/cron/webhooks` (CRON_SECRET). API keys: `Bearer ssk_…` | `integrations.yaml` |
| Dashboard | `GET /dashboard` | `dashboard.yaml` |
| Health | `GET /healthz`, `GET /readyz` | — |
| API docs | `GET /docs` (Swagger UI, Try it out), `GET /openapi.json` (bundled OpenAPI 3.1). No auth; `API_DOCS=off` hides both. Regenerate with `python3 docs/api/bundle.py` | all |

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
| `API_DOCS` | `off` hides `/docs` and `/openapi.json`. On by default (the spec is already public in the repo). |

## Operator: first workspace
Self-service workspace creation is off outside local/CI. After the owner registers:
```bash
DIRECT_URL=<owner connection> npm run workspace:create -w @sotasync/api -- --name "Công ty ABC" --owner owner@abc.vn
```
Deployment to its own Vercel link: `docs/architecture/deploy-app-vercel.md`.

## Test
```bash
TEST_ADMIN_URL=postgresql://postgres@localhost:5432/postgres npm test -w @sotasync/api
```
Each run creates and drops its own database. The lead-slice E2E (`qa/e2e-lead-slice.mjs`) runs against this API in CI.

## Rules
- Every tenant query runs inside `withTenant()` (transaction-local `app.tenant_id`); never a session-level `SET`.
- Migrations are additive; an applied migration is never edited (the runner refuses it).
- Audit events are append-only; corrections are new records.

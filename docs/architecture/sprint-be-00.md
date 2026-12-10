# Sprint BE-00 — Foundation (plan)

Status: **Planned — starts after PO approves ADR-001..005 and hosting (D10).** Estimated 2 weeks.

## Goal
A deployable, tested platform skeleton on **Staging**: monorepo, API with auth, tenants, RBAC, entitlements, audit, migrations, CI/CD, health checks; the Demo untouched.

## Deliverables & acceptance criteria
| # | Deliverable | Acceptance criteria |
|---|---|---|
| 1 | Monorepo move (`apps/web`, `apps/api`, `packages/*`) | Separate PR; Vercel preview of Demo serves the same UI; QA 63/63 on the preview; production Demo unchanged until merge approved |
| 2 | `packages/domain` + `packages/contracts` | `src/domain` moved without behaviour change; zod schemas for Platform + CRM lead; OpenAPI 3.1 generated in CI |
| 3 | `apps/api` skeleton (NestJS/Fastify) | `/healthz`, `/readyz` (DB check); request id, structured logs, problem+json errors, security headers, CORS allow-list, body limits |
| 4 | Database foundation | Postgres via Docker for dev; Drizzle schema for platform core; migrations as SQL in repo; owner vs app DB roles; **RLS enabled + forced** on tenant tables |
| 5 | Auth & sessions | login/logout/session/forgot/reset/invite; argon2id; cookie session; CSRF; rate limits; lockout. Spike decision on Better Auth recorded |
| 6 | Tenants, memberships, roles, permissions, entitlements | Seeded role templates (from FE roles, D5 fixed); `GET /v1/session` returns permissions + modules; guard decorators; disabled module → 403 |
| 7 | Audit + idempotency + optimistic concurrency middleware | Reusable for every module; unit + integration tests |
| 8 | Tests | Vitest unit; Testcontainers Postgres integration: **cross-tenant read/update denied (404)**, **RLS returns 0 rows without tenant setting**, permission denied (403), idempotent replay, `If-Match` 412 |
| 9 | CI (GitHub Actions) | typecheck, lint, unit, integration (Postgres service), build web (mock + api modes), build API image, OpenAPI diff; required on PRs |
| 10 | Staging deployment | API + Postgres on the chosen host; web Staging build (`VITE_DATA_MODE=api`) on a separate Vercel project; secrets in the host's secret store; automated migrations on deploy; health check green |
| 11 | FE data port groundwork | `DataPort` interface + mock adapter wrapping current services for the **session** and **leads** use-cases; Demo behaviour unchanged |
| 12 | Docs | ADRs accepted, environments, runbook (deploy/rollback/migrate/backup), threat model v1 |

## Out of scope for BE-00
Business modules beyond the lead schema; email provider; AI service calls; Production deployment.

## Inputs needed from the PO before start
1. Approve or change ADR-001..005.
2. Hosting provider + region + budget (ADR-002), and who creates the accounts/billing.
3. Access to `continuity243/KimKim-ERP` (read-only) for the reuse audit.
4. Decisions D1–D9 in `00-technical-assessment.md` (D1, D2, D3 block planning; D4–D9 block their sprints).
5. GitHub: permission for CI workflows and a `staging` environment with protected secrets.

## Sprint sequence (after BE-00)
BE-01 CRM → BE-02 ERP Lite + Care (+ BE-02b Mail if D3 approved) → BE-03 Dashboard & Platform → BE-04 HRM → BE-05 Education → BE-06 AI readiness (with Tùng). Each sprint ends with: APIs + migrations + FE screens switched to the API adapter for that module + E2E on Staging + report (Implemented / Tested / Deployed to Staging / Production Approved).

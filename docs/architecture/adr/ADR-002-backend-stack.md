# ADR-002 — Backend stack and hosting

Status: **Proposed** · 2026-12-10

## Decision (proposed)
| Concern | Choice | Why | Alternatives considered |
|---|---|---|---|
| Runtime | Node.js 22 LTS + TypeScript | Same language as FE; shared domain/contracts | Go/Java: no reuse of FE types |
| Framework | **NestJS 11 on the Fastify adapter** | Modules map 1:1 to bounded contexts (modular monolith); guards/interceptors give one place for auth, tenant context, RBAC, idempotency, audit; DI eases testing; well known for hiring | Plain Fastify + zod: lighter, but cross-cutting concerns would be hand-built |
| Validation & contracts | **zod** schemas in `packages/contracts` → OpenAPI 3.1 generated | One schema for FE forms and API; OpenAPI for Tùng and external clients | class-validator DTOs: duplicates FE validation |
| Database | **PostgreSQL 16** (managed) | Relational integrity, transactions, RLS, JSONB for audit diffs | MySQL: no RLS |
| Data access | **Drizzle ORM** + reviewed SQL migrations (drizzle-kit) | Typed SQL close to the metal; RLS session settings (`SET LOCAL`) per transaction are straightforward; migrations are plain SQL files in review | Prisma: great DX, but RLS needs interactive transactions/extensions and migrations are less transparent |
| Jobs/outbox | Postgres outbox table + **pg-boss** (Postgres-backed queue) | No extra infra in phase 1; retries, scheduling, dedupe for mail/AI/webhooks | Redis + BullMQ when volume requires |
| Auth | see ADR-004 | | |
| Observability | pino JSON logs + OpenTelemetry traces; Sentry for errors | Standard, vendor-neutral | |
| Packaging | Docker image (distroless/node) | Same artifact for Staging and Production | |
| Testing | Vitest (unit), Testcontainers Postgres (integration), supertest (API), Playwright (E2E against Staging) | Real Postgres in tests — required for RLS and transaction tests | SQLite: not faithful |

## Hosting options (PO decision, D10)
Region close to users: Singapore (ap-southeast-1) unless data-residency rules require Vietnam hosting.

| Option | API | DB | Notes |
|---|---|---|---|
| 1. Render | Web Service (Docker) | Render Postgres (PITR on paid plans) | Simplest; preview envs; cost-effective |
| 2. Fly.io / Railway | Machines/containers | Managed Postgres (or Neon) | Similar; check backup/PITR tiers |
| 3. GCP | Cloud Run | Cloud SQL Postgres | Strongest enterprise posture; more setup |
| 4. AWS | ECS Fargate / App Runner | RDS Postgres | Same; higher ops cost |

Web for Staging/Production: a **new** Vercel project (or the same project with separate env) building `apps/web` with `VITE_DATA_MODE=api`. The existing Demo project is not touched.

## Consequences
- One deployable for the core platform; modules can be extracted later if a real need appears.
- Postgres is the only stateful dependency in phase 1.

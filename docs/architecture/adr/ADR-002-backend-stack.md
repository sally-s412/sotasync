# ADR-002 — Backend stack

Status: **CONDITIONALLY APPROVED** (PO 10/12/2026), revision 2 — validated against Vercel-first (ADR-006) and the KimKim-ERP-API reuse audit.
Condition still open: cold-start / connection spike S1 (BE-00) must pass its thresholds.

## Revision 2 changes
| Item | Rev 1 (proposed) | Rev 2 | Reason |
|---|---|---|---|
| HTTP adapter | NestJS on Fastify | **NestJS 11 on Express** | Existing backend uses Express; Vercel documents zero-config NestJS; no measurable gain from Fastify inside a Function |
| Data access | Drizzle | **Prisma 7 + `@prisma/adapter-pg`** | Reuse ~2,000 lines of tested code; Prisma 7 runs without the Rust engine (smaller bundle, fits Functions); RLS solved with a transaction extension (ADR-003) |
| Contracts | zod → OpenAPI | **OpenAPI 3.1 YAML as source** (`packages/contracts`) → generated TS types (`openapi-typescript`) + ajv request validation (as in KimKim); zod form schemas derived for FE | Contract-first already works in both KimKim repos |
| Jobs | pg-boss | **Outbox + cron dispatcher + Vercel Queues, Postgres job table fallback** (ADR-007) | pg-boss needs a persistent worker process; Vercel Functions are not one |
| Packaging | Docker image | **Vercel Function** (entry `src/main.ts` exporting the Nest app handler); Docker kept for local/CI parity only | D10 Vercel-first |
| Runtime | Node 22 | **Node 24** (Vercel supported; matches KimKim) | |

## Decision
| Concern | Choice |
|---|---|
| Language/runtime | TypeScript, Node.js 24 |
| Framework | NestJS 11 modular monolith (Express adapter) — modules = bounded contexts |
| Database | PostgreSQL 17 on **Neon** (ADR-006), region `aws-ap-southeast-1` |
| Data access | Prisma 7, driver adapter `pg`, pooled URL at runtime, `DIRECT_URL` for migrations |
| Migrations | Prisma Migrate producing **reviewed SQL files**; RLS policies, grants and functions in hand-written SQL migrations; destructive migrations need PO approval and an expand/contract plan |
| Contracts | OpenAPI 3.1 in `packages/contracts`; Swagger served on Staging only |
| Errors | RFC 9457 problem+json with stable `code` |
| Observability | pino JSON logs → Vercel log drains; OpenTelemetry trace ids in responses; Sentry (errors) — plan tier REQUIRES PO APPROVAL if paid |
| Tests | `node:test`/Vitest unit; integration against real Postgres (CI service container, Neon branch per PR optional); Playwright E2E against Staging |

## Lighter alternative (kept ready, not chosen)
Hono on Vercel Functions with the same domain services and Prisma. Switch only if spike S1 shows NestJS cold start p95 > 1.5 s after mitigation (lazy module loading, slim bundle) or the bundle exceeds 150 MB of the 250 MB limit. Domain services are framework-agnostic to keep this option cheap.

## Consequences
- One deployable (one Vercel Function) per environment; long work is moved out of the request path (ADR-007).
- AI orchestration runs in Tùng's AI service, not inside the platform function.

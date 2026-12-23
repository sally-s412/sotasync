# ADR register

Status vocabulary: APPROVED · CONDITIONALLY APPROVED · PROPOSED · REQUIRES PO APPROVAL · IMPLEMENTED · TESTED · DEPLOYED TO STAGING · BLOCKED

| ADR | Title | Status (10/12/2026) | Open condition |
|---|---|---|---|
| [001](ADR-001-repository-strategy.md) | Monorepo in `sotasync` | CONDITIONALLY APPROVED | Migration PR gates (build, QA, Preview, rollback, PO merge approval); `apps/api` import needs PO + Tùng agreement |
| [002](ADR-002-backend-stack.md) | NestJS (Express) · Prisma 7 · PostgreSQL · OpenAPI 3.1 | CONDITIONALLY APPROVED (rev 2) | Spike S1 cold start/connection thresholds |
| [003](ADR-003-multi-tenancy.md) | tenant_id + composite FKs + RLS | APPROVED (rev 2) | — |
| [004](ADR-004-auth-rbac.md) | Sessions, cookie/CSRF, RBAC, entitlements | APPROVED (rev 2) | Cookie mode needs custom domain (Q3) |
| [005](ADR-005-fe-data-adapters.md) | Ports & adapters, no mock fallback | APPROVED (rev 2) | — |
| [006](ADR-006-hosting-vercel-neon.md) | Vercel-first + Neon | APPROVED direction; paid plans REQUIRE PO APPROVAL | Q2 plans/budget |
| [007](ADR-007-background-work.md) | Outbox, cron, queues, jobs | PROPOSED | Accept with BE-00 |
| [008](ADR-008-new-backend-in-sotasync.md) | New backend in `apps/api` (no KimKim import) | APPROVED 23/12/2026 · IMPLEMENTED (foundation + CRM lead slice) · TESTED locally/CI | Staging deploy (Q2 credentials) |

Revision 1 → 2 changes: Fastify → Express, Drizzle → Prisma, zod-first → OpenAPI-first, pg-boss → outbox + cron + jobs, Render/Fly/GCP options → Vercel + Neon, Better Auth spike → reuse KimKim identity.

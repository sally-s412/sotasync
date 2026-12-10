# SotaSync — Production architecture (proposal)

Status: **awaiting PO approval** (brief §6 approval gate). Nothing here is implemented yet.

| Doc | Content |
|---|---|
| [00-technical-assessment.md](00-technical-assessment.md) | Audit: reuse/refactor, gaps, risks, **PO decisions D1–D10** |
| [adr/ADR-001](adr/ADR-001-repository-strategy.md) | Monorepo in `sotasync`; AI service separate |
| [adr/ADR-002](adr/ADR-002-backend-stack.md) | NestJS/Fastify · PostgreSQL · Drizzle · zod/OpenAPI · hosting options |
| [adr/ADR-003](adr/ADR-003-multi-tenancy.md) | Shared schema + composite tenant FKs + RLS |
| [adr/ADR-004](adr/ADR-004-auth-rbac.md) | Cookie sessions, RBAC, entitlements, audit |
| [adr/ADR-005](adr/ADR-005-fe-data-adapters.md) | Demo mock adapter vs Production API adapter |
| [erd.md](erd.md) | Database ERD by domain |
| [api-contract-map.md](api-contract-map.md) | v1 endpoints, conventions, quote state machine |
| [ai-integration-contract.md](ai-integration-contract.md) | Platform ↔ Tùng's AI service |
| [environments.md](environments.md) | Demo / Staging / Production |
| [sprint-be-00.md](sprint-be-00.md) | Foundation sprint deliverables + acceptance criteria |

## System architecture
```mermaid
flowchart LR
  subgraph Clients
    D[Demo web<br/>sotasync.vercel.app<br/>mock adapter + browser store]
    W[Staging / Production web<br/>same source, API adapter]
  end
  subgraph Platform["SotaSync API — modular monolith (apps/api)"]
    G[Gateway layer<br/>auth · tenant context · RBAC · entitlements<br/>rate limit · idempotency · audit]
    M1[CRM] --- M2[ERP Lite · Finance · Care]
    M3[HRM Lite] --- M4[Education]
    M5[Dashboards] --- M6[Mail · AI gateway · Webhooks]
    J[Jobs / outbox<br/>pg-boss]
  end
  DB[(PostgreSQL<br/>RLS per tenant)]
  AI[AI service — Tùng<br/>models · agents · RAG]
  MP[Email provider]
  W -->|HTTPS, session cookie| G
  G --> M1 & M3 & M5
  Platform --> DB
  J --> MP
  M6 <-->|service token + delegation<br/>tool API| AI
```
The Demo never calls the API; Staging and Production never use the mock adapter.

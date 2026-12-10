# SotaSync — Production architecture (proposal)

Status: **revision 2 after PO decision 10/12/2026** — see the [ADR register](adr/README.md). Backend baseline = KimKim-ERP-API (reuse audit). Nothing new is deployed.

| Doc | Content |
|---|---|
| [00-technical-assessment.md](00-technical-assessment.md) | Audit: reuse/refactor, gaps, risks, **PO decisions D1–D10** |
| [adr/ADR-001](adr/ADR-001-repository-strategy.md) | Monorepo in `sotasync`; AI service separate |
| [adr/README.md](adr/README.md) | **ADR register with statuses** |
| [adr/ADR-002](adr/ADR-002-backend-stack.md) | NestJS (Express) · Prisma 7 · PostgreSQL · OpenAPI 3.1 |
| [adr/ADR-003](adr/ADR-003-multi-tenancy.md) | Shared schema + composite tenant FKs + RLS |
| [adr/ADR-004](adr/ADR-004-auth-rbac.md) | Cookie sessions, RBAC, entitlements, audit |
| [adr/ADR-005](adr/ADR-005-fe-data-adapters.md) | Demo mock adapter vs Production API adapter |
| [adr/ADR-006](adr/ADR-006-hosting-vercel-neon.md) | Vercel-first hosting + Neon |
| [adr/ADR-007](adr/ADR-007-background-work.md) | Background work: outbox, cron, queues, jobs |
| [backend-reuse-assessment.md](backend-reuse-assessment.md) | KimKim-ERP / KimKim-ERP-API audit, endpoint mapping, reuse decision |
| [hosting-cost.md](hosting-cost.md) | Cost: low-cost dev vs initial commercial |
| [quote-workflow.md](quote-workflow.md) | Revised quote state machine + acceptance evidence policy |
| [sla-policy-proposal.md](sla-policy-proposal.md) | Care SLA defaults (per tenant) |
| [education-privacy-checklist.md](education-privacy-checklist.md) | Vietnam privacy checklist for Education |
| [srs-v1.4-amendment.md](srs-v1.4-amendment.md) | SRS §24 ownership amendment text |
| [roadmap.md](roadmap.md) | Sprints BE-00..06, definition of done, 10 critical E2E |
| [erd.md](erd.md) | Database ERD by domain |
| [api-contract-map.md](api-contract-map.md) | v1 endpoints, conventions, quote state machine |
| [ai-integration-contract.md](ai-integration-contract.md) | Platform ↔ Tùng's AI service |
| [environments.md](environments.md) | Demo / Staging / Production |
| [sprint-be-00.md](sprint-be-00.md) | Foundation sprint deliverables + acceptance criteria |

## System architecture (Vercel-first)
```mermaid
flowchart LR
  subgraph Demo["Vercel project: sotasync (existing, unchanged)"]
    D[Demo web<br/>sotasync.vercel.app<br/>mock adapter + browser storage]
  end
  subgraph Stg["Staging (separate Vercel projects + Neon project)"]
    SW[web-staging<br/>apps/web, VITE_DATA_MODE=api]
    SA[api-staging<br/>Vercel Function: NestJS + Prisma]
    SC[Vercel Cron<br/>outbox / jobs / SLA]
    SDB[(Neon staging<br/>pooled + direct URL)]
  end
  subgraph Prod["Production (separate Vercel projects + Neon project)"]
    PW[web-prod<br/>app.domain]
    PA[api-prod<br/>api.domain<br/>auth · tenant · RBAC · entitlements<br/>CRM · ERP · Care · Mail · HRM · Edu]
    PC[Vercel Cron + Queues<br/>jobs, webhooks, mail]
    PDB[(Neon prod<br/>RLS, PITR)]
    BL[(Vercel Blob<br/>evidence, files)]
  end
  AI[AI service — Tùng<br/>own runtime]
  MP[Email provider]
  SW -->|HTTPS| SA --> SDB
  SC --> SA
  PW -->|same-site cookie + CSRF| PA --> PDB
  PA --> BL
  PC --> PA
  PA -->|jobs| MP
  MP -->|signed webhooks| PA
  PA <-->|service token + delegation<br/>tool API, signed callbacks| AI
```
The Demo never calls the API; Staging and Production never use the mock adapter.

## Phase 02 documents
| Document | Status |
|---|---|
| [PR #4/#5 review](pr-review-4-5.md) | #5 MERGE READY (PO approval + dashboard check); #4 MERGE READY after review |
| [Backend reuse assessment §5–6](backend-reuse-assessment.md) — compatibility matrix, import strategy | REPORTED; import BLOCKED on Q1 |
| [Spike S1 results](spike-s1-results.md) | Local REPORTED; Vercel half BLOCKED on Q2 |
| [PO decision register](po-decision-register.md) — Q1–Q9, Q4/Q5 analysis | OPEN items |
| [Infrastructure, cost & domain sheet](infra-domain-decision-sheet.md) | REQUIRES PO APPROVAL |
| [BE-00A/B/C plan](sprint-be-00.md#revision-3-phase-02--be-00a--be-00b--be-00c-with-dependencies) | REPORTED |
| [First CRM integration contract](../architecture/first-crm-integration-contract.md) | on PR #6 branch |
| [Design ↔ FE gap matrix](../product/design-frontend-gap-matrix.md) · [Figma/FE backlog](../product/figma-fe-p0-backlog.md) | REPORTED |

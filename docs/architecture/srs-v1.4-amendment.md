# Product SRS v1.4 — proposed amendment (D1 ownership)

Status: **REQUIRES PO APPROVAL**. The SRS Google Doc is read-only for the engineering account (`canEdit: false`), so this is the exact replacement text for the PO to paste or approve.

## §24 "FE/BE implementation and handoff" — replace the "Backend (Tùng)" paragraph with:

> **Full-stack Product Engineering (Claude, Product Engineering Lead):** frontend, backend, database, authentication, tenancy, RBAC, entitlements, audit, business modules (Platform Core, CRM, ERP Lite, Customer Care, Mail Automation, HRM Lite, Education, Dashboards, API & Integration), FE–BE integration, automated tests, CI/CD, Staging/Production preparation and technical documentation. Each endpoint ships with contract, authorization, tenant isolation, validation, audit, integration test and Staging evidence. The existing KimKim-ERP-API implementation (identity, CRM, quotations, sales orders, receivables, tickets) is reused as the backend baseline subject to the reuse assessment.
>
> **AI Engineering (Tùng, AI Engineering Lead):** LLM integration, agents, retrieval (RAG), tool calling, prompt/eval suites, AI safety controls and the AI service runtime. The AI service accesses business data only through the platform's tool API under a delegated user + tenant identity and never through database credentials (see `ai-integration-contract.md`).
>
> **Shared interface:** AI run API, tool API, callbacks and outbox events are versioned contracts agreed by both leads; changes go through PR review by both.

## §24 ownership matrix (new table)
| Area | Responsible | Consulted |
|---|---|---|
| FE (Landing, Demo, Product UI) | Claude | PO |
| BE platform & business modules | Claude | Tùng (for reused code history) |
| Database, migrations, tenancy, security | Claude | — |
| CI/CD, Staging, Production prep | Claude | PO (approvals) |
| AI service, agents, RAG, eval | Tùng | Claude (tool API) |
| AI tool API & delegation on the platform | Claude | Tùng |
| Business rules, approvals, releases | PO | Claude, Tùng |

## Also update
- Part II requirement owner columns: backend items currently attributed to Tùng → Claude, except AI-01/AI-02 AI engine work → Tùng (platform confirmation/audit parts → Claude).
- Part V evidence: reference `docs/architecture/backend-reuse-assessment.md` for what is already implemented in KimKim-ERP-API.

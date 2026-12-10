# SotaSync — API contract map (v1, proposed)

Status: **APPROVED conventions (rev 2)**; endpoints beyond the KimKim-ERP-API baseline are PROPOSED. Rev 2 aligns with the implemented KimKim contracts (`KimKim-ERP/contracts/openapi/*.yaml`) — see `backend-reuse-assessment.md` §3 for the mapping. Where this file and the OpenAPI files differ, **the OpenAPI files win**.

## Conventions
- Base: `/api/v1`. Actions use `POST /resource/{id}:verb` (e.g. `/leads/{id}:convert`, `/quotations/{id}:approve`). JSON. Resources are tenant-scoped by the session; tenant id is never a path/query parameter for business APIs.
- Lists: cursor paging `?limit=&cursor=&q=&<filters>` → `{ items, page: { nextCursor, hasMore } }` (KimKim convention).
- Concurrency: resources expose `version`; `ETag: "<version>"`; updates require `If-Match` → `412 precondition_failed` on mismatch.
- Idempotency: `Idempotency-Key` header **required** on create/convert/submit/decide/accept/order/payment/send; replay returns the original response; same key + different body → `409 idempotency_conflict`. Keys kept 24 h.
- Stateful resources return `allowedActions: string[]` computed server-side from role + state.
- Errors: RFC 9457 `application/problem+json` `{ type, title, status, code, detail, errors?: {field: msg} }`. Cross-tenant/not-visible → 404.
- Auth: opaque session token — HttpOnly cookie + CSRF header for browsers on a same-site domain; Bearer for API clients and Staging until a domain exists (ADR-004 rev 2). Service clients: bearer service token (AI, integrations).
- Money: integer minor units + ISO 4217 currency. Paths below written as `/v1/...` are illustrative; final names follow the OpenAPI files (e.g. `/quotations`, not `/erp/quotes`).
- Permission column = required permission key (ADR-004). All mutations write audit.

## Platform (BE-00 / BE-03)
| Method & path | Permission | FE today |
|---|---|---|
| `POST /v1/auth/login`, `POST /v1/auth/logout`, `POST /v1/auth/password/forgot`, `POST /v1/auth/password/reset`, `POST /v1/auth/invitations/:token/accept` | public / rate-limited | demo role picker (Demo only) |
| `GET /v1/session` → user, active tenant, memberships, permissions, enabled modules | auth | `me()`, `can()` |
| `POST /v1/session/tenant` (switch tenant) | membership | `switchWorkspace` |
| `GET/PATCH /v1/tenant` | `admin.settings` | admin/tenant |
| `GET/POST/PATCH /v1/users`, `POST /v1/users/:id/disable` | `admin.users` | admin/users |
| `GET/POST/PATCH/DELETE /v1/roles` | `admin.roles` | admin/roles |
| `GET/PATCH /v1/modules` (entitlements) | `admin.settings` (+ platform owner) | — (gap) |
| `GET /v1/audit-events` | `admin.audit` | admin/audit |
| `GET /v1/notifications`, `POST /v1/notifications/read` | auth | notifications |
| `GET/PATCH /v1/me/preferences` | auth | preferences |
| `GET /healthz`, `GET /readyz` | public (no data) | — |

## CRM (BE-01)
| Method & path | Permission | Notes |
|---|---|---|
| `GET/POST /v1/crm/leads`, `GET/PATCH/DELETE /v1/crm/leads/:id` | `crm.view` / `crm.edit` | duplicate email/phone → `409 duplicate_lead` with existing id |
| `POST /v1/crm/leads/:id/qualify`, `/disqualify` | `crm.edit` | |
| `POST /v1/crm/leads/:id/convert` | `crm.edit` | **one transaction**: reuse/create account, create contact + opportunity, mark converted; idempotent |
| `GET/POST /v1/crm/accounts`, `GET/PATCH /v1/crm/accounts/:id` | | |
| `GET /v1/crm/accounts/:id/overview` | `crm.view` (+ erp.view for financial blocks) | Customer 360: contacts, opps, quotes, orders, receivables, tickets, timeline |
| `GET/POST /v1/crm/contacts`, `GET/PATCH /v1/crm/contacts/:id` | | |
| `GET/POST /v1/crm/opportunities`, `GET/PATCH /v1/crm/opportunities/:id` | | |
| `POST /v1/crm/opportunities/:id/stage` `{stage, reason?}` | `crm.edit` | lost requires reason; writes stage history |
| `POST /v1/crm/opportunities/:id/assign`, `/v1/crm/leads/:id/assign` | `crm.assign` | |
| `GET /v1/crm/pipeline?pipeline=sales` | `crm.view` | stages + aggregates for Kanban |
| `GET/POST /v1/crm/activities`, `PATCH /v1/crm/activities/:id` | | |

## ERP Lite & Care (BE-02)
Quote state machine: **see [quote-workflow.md](quote-workflow.md)** (rev 2 — approval track and delivery/acceptance track, evidence + independent verification, single `allowedActions`).

| Method & path | Permission |
|---|---|
| `GET/POST /v1/erp/products`, `PATCH /v1/erp/products/:id` | `erp.view` / `erp.edit` |
| `GET/POST /v1/erp/quotes`, `GET/PATCH /v1/erp/quotes/:id` (draft/changes only) | `erp.view` / `erp.edit` |
| `POST /v1/erp/quotes/:id/submit` · `/mark-sent` · `/acceptance` · `/decline` | `erp.edit` |
| `GET /v1/erp/approvals?status=pending&mine=1`, `POST /v1/erp/approvals/:id/decision` `{decision, note}` | `erp.approve` |
| `POST /v1/erp/orders` `{quoteId}` · `GET /v1/erp/orders`, `GET /v1/erp/orders/:id`, `POST /v1/erp/orders/:id/status` | `erp.edit` / `erp.view` |
| `GET /v1/finance/receivables` (aging filters), `GET /v1/finance/receivables/:id` | `erp.view` |
| `POST /v1/finance/payments` `{accountId, amount, paidOn, method, reference, allocations:[{receivableId, amount}]}` | `erp.payment` |
| `POST /v1/finance/payments/:id:reverse` `{reason}` (creates a reversal entry; nothing deleted) | `erp.payment` (+ policy D6) |
| `GET/POST /v1/care/tickets`, `GET/PATCH /v1/care/tickets/:id`, `POST …/assign`, `…/status`, `…/comments`, `…/reopen` | `erp.view` / `erp.edit` (care permissions to split: `care.view`, `care.edit`) |

## Dashboards (BE-03)
`GET /v1/dashboards/{executive|sales|finance|operations|admissions}?from=&to=` — server-side aggregates inside the tenant transaction, filtered by the caller's scope; each KPI returns `{ value, asOf, source }` for provenance (DASH-01).

## HRM Lite (BE-04)
`/v1/hrm/employees`, `/v1/hrm/departments`, `/v1/hrm/positions`, `GET /v1/hrm/org-chart`, `/v1/hrm/leave-requests` (+ `POST …/:id/decision`, `…/cancel`), `GET /v1/hrm/leave-balances?employeeId=` — `hrm.view` / `hrm.edit` / `hrm.approve`.

## Education (BE-05)
`/v1/edu/inquiries` (+ `/assign`, `/stage`, `/close`), `/v1/edu/programs`, `/v1/edu/applications` (+ `/submit`, `/documents/:docId`, `/status`), `GET /v1/edu/pipeline`, `GET /v1/edu/counselors` (capacity/load), `GET /v1/dashboards/admissions` — `edu.view` / `edu.edit` / `edu.assign`.

## Mail, AI & integration (BE-02b / BE-06)
See `ai-integration-contract.md`. Platform-side endpoints: `/v1/mail/templates`, `/v1/mail/messages` (+ `/review`, `/verify-recipient`, `/confirm-send`), `POST /v1/webhooks/mail/:provider` (signature verified), `/v1/ai/requests`, `/v1/ai/approvals/:id/decision`, `/v1/api-clients`, `/v1/webhook-subscriptions`.

## FE coverage today
Interfaces already in `src/services/api/contracts.ts`: listLeads, createLead, updateLead, convertLead, listAccounts, listContacts, listOpportunities, moveOpportunity, listActivities, listProducts, saveQuote, submitQuote, decideQuote, recordAcceptance, createOrder, recordPayment, listInvoices, updateTicket, HRM (4), EDU (4), AI (3). Everything else in the tables above is new.

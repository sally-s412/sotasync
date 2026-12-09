# API readiness

The UI calls synchronous services in `src/services/*.ts` that read/write the browser store and enforce business rules (`src/domain/rules.ts`). A backend adapter replaces each service body with an HTTP call; screens do not change. Proposed contracts: `src/services/api/contracts.ts`; HTTP skeleton: `src/services/api/http.ts` (`VITE_API_BASE`).
**These are proposals.** Existing backend contracts must not be changed without approval — map these to Tùng's API first and record gaps.

| Service | FE function(s) | Proposed endpoint | Server must own |
|---|---|---|---|
| CRM | `createLead`, `updateLead`, `deleteLead` | `GET/POST /crm/leads`, `PATCH/DELETE /crm/leads/:id` | Duplicate detection, ownership |
| CRM | `convertLead` | `POST /crm/leads/:id/convert` | Atomic account+contact+opportunity creation |
| CRM | `saveAccount`, `saveContact`, `saveOpportunity`, `moveOpportunity`, activities | `/crm/accounts`, `/crm/contacts`, `/crm/opportunities/:id/stage`, `/crm/activities` | Stage rules (lost reason, won → customer) |
| ERP | `saveQuote`, `submitQuote` | `POST/PATCH /erp/quotes`, `POST /erp/quotes/:id/submit` | Totals, versioning, approval policy (10% discount / 1 tỷ) |
| ERP | `decideQuote` | `POST /erp/approvals/:id/decision` | Approver permission, no self-approval |
| ERP | `recordAcceptance`, `markQuoteSent` | `POST /erp/quotes/:id/acceptance`, `/sent` | Evidence of acceptance |
| ERP | `createOrder`, `issueMilestoneInvoice` | `POST /erp/orders`, `POST /erp/orders/:id/invoices` | Numbering (SO/INV), milestone schedule |
| ERP | `recordPayment`, `voidPayment` | `POST /erp/payments`, `POST /erp/payments/:id/void` | Manual record only; overpayment guard; audit |
| ERP | tickets | `/care/tickets` | SLA clock |
| HRM | employees, departments, positions | `/hrm/*` | PII access control |
| HRM | `requestLeave`, `decideLeave`, `cancelLeave` | `POST /hrm/leave`, `/hrm/leave/:id/decision` | Working days, balance, overlap, approver |
| Education | inquiries, assignment, stage, applications, docs, programs | `/edu/*` | Consent, counselor-only visibility |
| AI | `createDraft`, `editDraft`, `markReviewed`, `verifyRecipient`, `confirmSend` | `POST /ai/drafts`, `/ai/messages/:id/{review,verify,send}` | Recipient checks, delivery via email integration, delivery status webhooks |
| AI | `evaluateRules`, `answer` | `POST /ai/automations/evaluate`, `POST /ai/ask` | Scheduled jobs, data-scope enforcement, model provider |
| Platform | tenant, users, roles, permissions, audit, integrations | `/admin/*` | AuthN/AuthZ, tenant isolation, immutable audit log |
| Landing | consultation form | `VITE_CONSULT_ENDPOINT` (POST JSON) | Lead intake, dedupe, consent record |

Security note: `can()`/`Guard` only control what the UI shows. Every endpoint must check permissions and tenant on the server.

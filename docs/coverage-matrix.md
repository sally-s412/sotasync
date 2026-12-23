# Coverage matrix (internal)

Internal status only — never shown in the product UI. "FE Complete" means the screen is built on the shared domain model, all its actions work against the browser store with business-rule validation, and it passes `qa/run-qa.mjs`. It does **not** mean backend-connected.

Design status legend: **Figma** = frame exists in file `iYc0gxmwtVWzvcwIHZOc1M` · **Figma (PoC)** = covered by the earlier PoC frame set under node `210:5213`, FE has since gone further · **Pending** = FE built from the design system; Figma frame still to be produced. Frames added 09/12 live in section `405:26249` (“12 — FULL PRODUCT · MÀN HÌNH MỚI”, Desktop 1440 · Light · VI; landing module block also Dark).

| Module | Feature | Figma Frame | FE Route | Design Status | FE Status | Interaction Status | Priority |
|---|---|---|---|---|---|---|---|
| Landing | Header + Products dropdown (5 modules) | 371:11803 | `/` | Figma | FE Complete | Keyboard + Esc tested | P0 |
| Landing | Hero, explorer, workflows, AI section | 364:11355 / 400:23092 | `/` | Figma | FE Complete | Tested | P0 |
| Landing | Five-module overview | 410:28207 (Light) / 410:28329 (Dark) | `/#modules` | Figma | FE Complete | Links to demo tested | P0 |
| Landing | Demo selector | 400:23579 | `/#demo` | Figma | FE Complete | Tested | P0 |
| Landing | Inline consultation form | 400:23672 | `/#demo-booking` | Figma | FE Complete (endpoint pending) | Validation tested; honest "not sent" state without endpoint | P0 |
| Shared | Demo entry (workspace + role picker) | 210:5213 | `/demo` | Figma (PoC) | FE Complete | Tested | P0 |
| Shared | App shell: sidebar, ⌘K search, notifications, user menu, Ask panel | 210:5213 | `/app/*` | Figma (PoC) | FE Complete | Tested | P0 |
| Shared | Personal home | 210:5213 | `/app` | Figma (PoC) | FE Complete | Tested | P0 |
| Shared | Profile, preferences, notifications | 405:26253 / 405:26702 / 405:27141 | `/app/profile`, `/app/preferences`, `/app/notifications` | Figma | FE Complete | Tested | P1 |
| CRM | Leads list/board, create, classify, assign, convert, delete | 210:5213 | `/app/crm/leads`, `/:id` | Figma (PoC) | FE Complete | Tested | P0 |
| CRM | Opportunities board/list, stage moves with rules | 210:5213 | `/app/crm/opportunities`, `/:id` | Figma (PoC) | FE Complete | Drag + keyboard move | P0 |
| CRM | Accounts + Customer 360 | 210:5213 | `/app/crm/accounts`, `/:id` | Figma (PoC) | FE Complete | Tested | P0 |
| CRM | Contacts | 406:26404 / 406:26965 | `/app/crm/contacts`, `/:id` | Figma | FE Complete | Tested | P1 |
| CRM | Activities & calendar | 406:27444 / 406:28015 | `/app/crm/activities`, `/app/crm/calendar` | Figma | FE Complete | Tested | P1 |
| CRM | CRM reports | 406:28582 | `/app/crm/reports` | Figma | FE Complete | Tested | P1 |
| ERP Lite | Products & services | 407:26711 | `/app/erp/products` | Figma | FE Complete | Tested | P1 |
| ERP Lite | Quotes list, builder, detail, acceptance | 210:5213 | `/app/erp/quotes`, `/new`, `/:id`, `/:id/edit` | Figma (PoC) | FE Complete | Approval → email → queued flow tested | P0 |
| ERP Lite | Acceptance evidence + independent verification, contract record, Sales Order prerequisite checklist, approval history (Demo) | — | `/app/erp/quotes/:id` | **Pending Figma** | FE Complete (Demo) | Evidence required, self-verify blocked, reject → resubmit, contract gate tested | P1 |
| ERP Lite | Quote approvals | 407:27273 / 407:27773 | `/app/erp/approvals`, `/:id` | Figma | FE Complete | Tested | P0 |
| ERP Lite | Sales orders + milestone invoices | 210:5213 | `/app/erp/orders`, `/:id` | Figma (PoC) | FE Complete | Tested | P0 |
| ERP Lite | Receivables + invoice detail + manual payment | 210:5213 | `/app/erp/receivables`, `/:id` | Figma (PoC) | FE Complete | Partial payment tested | P0 |
| ERP Lite | Payment reversal (negative entry, original kept; replaces delete) | — | `/app/erp/receivables/:id`, `/app/erp/payments` | **Pending Figma** | FE Complete (Demo) | Reversal + balance restore + no double reversal tested | P1 |
| ERP Lite | Payment history | 407:28289 | `/app/erp/payments` | Figma | FE Complete | Tested | P1 |
| ERP Lite | Customer care tickets with SLA | 210:5213 | `/app/erp/tickets`, `/:id` | Figma (PoC) | FE Complete | Tested | P1 |
| ERP Lite | SLA settings (targets per priority, business hours, pause when waiting); new tickets use them | — | `/app/erp/sla` | **Pending Figma** | FE Complete (Demo) | Edit + validation tested | P2 |
| AI | Email suppression list enforced at recipient verification | — | `/app/ai/settings` | **Pending Figma** | FE Complete (Demo) | Suppressed address fails verification | P2 |
| AI | Automation runs: steps, approval of sensitive steps, cancel, retry as new run | — | `/app/ai/runs`, `/:id` | **Pending Figma** | FE Complete (Demo, no engine) | Approve → queued (no delivery claim), retry tested | P2 |
| Admin | Developers: API keys (shown once, last 4 stored, scopes, revoke), webhooks (https only, events, honest empty delivery log) | — | `/app/admin/developers` | **Pending Figma** | FE Complete (Demo, keys do not authenticate) | Tested | P2 |
| Dashboard | Executive, sales, finance, operations | 407:28828 / 407:29373 / 407:29908 / 407:30441 | `/app/dash/*` | Figma | FE Complete | Drill-down links tested | P0 |
| HRM Lite | Overview, directory, profile | 408:27159 / 408:27683 / 408:28258 | `/app/hrm`, `/app/hrm/employees`, `/:id` | Figma | FE Complete | Tested | P1 |
| HRM Lite | Departments & positions, org chart | 408:28742 / 408:29243 | `/app/hrm/departments`, `/app/hrm/org` | Figma | FE Complete | Tested | P1 |
| HRM Lite | Leave requests & approval | 408:29695 | `/app/hrm/leave` | Figma | FE Complete | Rules enforced (no self-approval, overlap, balance) | P1 |
| AI & Automation | Assistant (Q&A on scoped data) | 210:5213 | `/app/ai` | Figma (PoC) | FE Complete (rule-based answers) | Tested | P0 |
| AI & Automation | Compose → review → verify → queue | 210:5213 | `/app/ai/compose`, `/:id` | Figma (PoC) | FE Complete (no delivery) | Tested; never shows "sent" | P0 |
| AI & Automation | Review queue, outbox, history | 210:5213 | `/app/ai/review`, `/outbox`, `/history` | Figma (PoC) | FE Complete | Tested | P0 |
| AI & Automation | Automation rules (on-demand evaluation) | 408:30219 | `/app/ai/automations` | Figma | FE Complete | Tested | P1 |
| AI & Automation | AI settings (tone, signature, data scopes) | 408:30710 | `/app/ai/settings` | Figma | FE Complete | Scopes enforced | P1 |
| Education | Counselor workspace | 409:27603 | `/app/edu/workspace` | Figma | FE Complete | Tested | P0 |
| Education | Inquiries list + applicant profile | 210:5213 | `/app/edu/inquiries`, `/:id` | Figma (PoC) | FE Complete | Tested | P0 |
| Education | Admissions pipeline | 210:5213 | `/app/edu/pipeline` | Figma (PoC) | FE Complete | Drag + rules | P0 |
| Education | Applications + documents | 210:5213 | `/app/edu/applications`, `/:id` | Figma (PoC) | FE Complete | Tested | P0 |
| Education | Follow-ups, programs, dashboard, reports | 409:28090 / 409:28610 / 210:5213 (dashboard) / 409:29118 | `/app/edu/follow-ups`, `/programs`, `/dashboard`, `/reports` | Figma | FE Complete | Tested | P1 |
| Platform Admin | Organization, users, roles matrix, audit, integrations, settings | 409:29625 / 409:30094 / 409:30678 / 409:31298 / 409:31826 / 409:32296 | `/app/admin/*` | Figma | FE Complete | Permission toggle + audit tested | P1 |

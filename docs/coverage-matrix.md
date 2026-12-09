# Coverage matrix (internal)

Internal status only — never shown in the product UI. "FE Complete" means the screen is built on the shared domain model, all its actions work against the browser store with business-rule validation, and it passes `qa/run-qa.mjs`. It does **not** mean backend-connected.

Design status legend: **Figma** = frame exists in file `iYc0gxmwtVWzvcwIHZOc1M` · **Figma (PoC)** = covered by the earlier PoC frame set under node `210:5213`, FE has since gone further · **Pending** = FE built from the design system; Figma frame still to be produced (see backlog B-01).

| Module | Feature | Figma Frame | FE Route | Design Status | FE Status | Interaction Status | Priority |
|---|---|---|---|---|---|---|---|
| Landing | Header + Products dropdown (5 modules) | 371:11803 | `/` | Figma | FE Complete | Keyboard + Esc tested | P0 |
| Landing | Hero, explorer, workflows, AI section | 364:11355 / 400:23092 | `/` | Figma | FE Complete | Tested | P0 |
| Landing | Five-module overview | — | `/#modules` | Pending | FE Complete | Links to demo tested | P0 |
| Landing | Demo selector | 400:23579 | `/#demo` | Figma | FE Complete | Tested | P0 |
| Landing | Inline consultation form | 400:23672 | `/#demo-booking` | Figma | FE Complete (endpoint pending) | Validation tested; honest "not sent" state without endpoint | P0 |
| Shared | Demo entry (workspace + role picker) | 210:5213 | `/demo` | Figma (PoC) | FE Complete | Tested | P0 |
| Shared | App shell: sidebar, ⌘K search, notifications, user menu, Ask panel | 210:5213 | `/app/*` | Figma (PoC) | FE Complete | Tested | P0 |
| Shared | Personal home | 210:5213 | `/app` | Figma (PoC) | FE Complete | Tested | P0 |
| Shared | Profile, preferences, notifications | — | `/app/profile`, `/app/preferences`, `/app/notifications` | Pending | FE Complete | Tested | P1 |
| CRM | Leads list/board, create, classify, assign, convert, delete | 210:5213 | `/app/crm/leads`, `/:id` | Figma (PoC) | FE Complete | Tested | P0 |
| CRM | Opportunities board/list, stage moves with rules | 210:5213 | `/app/crm/opportunities`, `/:id` | Figma (PoC) | FE Complete | Drag + keyboard move | P0 |
| CRM | Accounts + Customer 360 | 210:5213 | `/app/crm/accounts`, `/:id` | Figma (PoC) | FE Complete | Tested | P0 |
| CRM | Contacts | — | `/app/crm/contacts`, `/:id` | Pending | FE Complete | Tested | P1 |
| CRM | Activities & calendar | — | `/app/crm/activities`, `/app/crm/calendar` | Pending | FE Complete | Tested | P1 |
| CRM | CRM reports | — | `/app/crm/reports` | Pending | FE Complete | Tested | P1 |
| ERP Lite | Products & services | — | `/app/erp/products` | Pending | FE Complete | Tested | P1 |
| ERP Lite | Quotes list, builder, detail, acceptance | 210:5213 | `/app/erp/quotes`, `/new`, `/:id`, `/:id/edit` | Figma (PoC) | FE Complete | Approval → email → queued flow tested | P0 |
| ERP Lite | Quote approvals | — | `/app/erp/approvals`, `/:id` | Pending | FE Complete | Tested | P0 |
| ERP Lite | Sales orders + milestone invoices | 210:5213 | `/app/erp/orders`, `/:id` | Figma (PoC) | FE Complete | Tested | P0 |
| ERP Lite | Receivables + invoice detail + manual payment | 210:5213 | `/app/erp/receivables`, `/:id` | Figma (PoC) | FE Complete | Partial payment tested | P0 |
| ERP Lite | Payment history | — | `/app/erp/payments` | Pending | FE Complete | Tested | P1 |
| ERP Lite | Customer care tickets with SLA | 210:5213 | `/app/erp/tickets`, `/:id` | Figma (PoC) | FE Complete | Tested | P1 |
| Dashboard | Executive, sales, finance, operations | — | `/app/dash/*` | Pending | FE Complete | Drill-down links tested | P0 |
| HRM Lite | Overview, directory, profile | 210:5213 (preview only) | `/app/hrm`, `/app/hrm/employees`, `/:id` | Pending | FE Complete | Tested | P1 |
| HRM Lite | Departments & positions, org chart | — | `/app/hrm/departments`, `/app/hrm/org` | Pending | FE Complete | Tested | P1 |
| HRM Lite | Leave requests & approval | — | `/app/hrm/leave` | Pending | FE Complete | Rules enforced (no self-approval, overlap, balance) | P1 |
| AI & Automation | Assistant (Q&A on scoped data) | 210:5213 | `/app/ai` | Figma (PoC) | FE Complete (rule-based answers) | Tested | P0 |
| AI & Automation | Compose → review → verify → queue | 210:5213 | `/app/ai/compose`, `/:id` | Figma (PoC) | FE Complete (no delivery) | Tested; never shows "sent" | P0 |
| AI & Automation | Review queue, outbox, history | 210:5213 | `/app/ai/review`, `/outbox`, `/history` | Figma (PoC) | FE Complete | Tested | P0 |
| AI & Automation | Automation rules (on-demand evaluation) | — | `/app/ai/automations` | Pending | FE Complete | Tested | P1 |
| AI & Automation | AI settings (tone, signature, data scopes) | — | `/app/ai/settings` | Pending | FE Complete | Scopes enforced | P1 |
| Education | Counselor workspace | — | `/app/edu/workspace` | Pending | FE Complete | Tested | P0 |
| Education | Inquiries list + applicant profile | 210:5213 | `/app/edu/inquiries`, `/:id` | Figma (PoC) | FE Complete | Tested | P0 |
| Education | Admissions pipeline | 210:5213 | `/app/edu/pipeline` | Figma (PoC) | FE Complete | Drag + rules | P0 |
| Education | Applications + documents | 210:5213 | `/app/edu/applications`, `/:id` | Figma (PoC) | FE Complete | Tested | P0 |
| Education | Follow-ups, programs, dashboard, reports | 210:5213 (dashboard) | `/app/edu/follow-ups`, `/programs`, `/dashboard`, `/reports` | Partial | FE Complete | Tested | P1 |
| Platform Admin | Organization, users, roles matrix, audit, integrations, settings | — | `/app/admin/*` | Pending | FE Complete | Permission toggle + audit tested | P1 |

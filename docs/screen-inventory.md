# Screen inventory (internal)

58 routed screens plus redirects. Every screen supports Light/Dark and VI/EN (app chrome, labels, statuses; sample records stay in Vietnamese) and is checked at 1440, 834 and 390 px by `qa/run-qa.mjs`.

## Public
| Route | Screen |
|---|---|
| `/` | Landing: header, hero, five modules, explorer, workflows, AI, admissions, demo selector, consultation form, footer |
| `/demo` | Demo entry: choose Business or Admissions workspace and a role |
| `*` | Not found |

## App (`/app`)
| Area | Routes |
|---|---|
| Personal | `/app` (home; Admissions workspace redirects to `/app/edu/workspace`), `/app/profile`, `/app/preferences`, `/app/notifications` |
| CRM | `crm/leads`, `crm/leads/:id`, `crm/opportunities`, `crm/opportunities/:id`, `crm/accounts`, `crm/accounts/:id`, `crm/contacts`, `crm/contacts/:id`, `crm/activities`, `crm/calendar`, `crm/reports` |
| ERP Lite | `erp/products`, `erp/quotes`, `erp/quotes/new`, `erp/quotes/:id`, `erp/quotes/:id/edit`, `erp/approvals`, `erp/approvals/:id`, `erp/orders`, `erp/orders/:id`, `erp/receivables`, `erp/receivables/:id`, `erp/payments`, `erp/tickets`, `erp/tickets/:id` |
| Dashboard | `dash/executive`, `dash/sales`, `dash/finance`, `dash/operations` |
| HRM Lite | `hrm`, `hrm/employees`, `hrm/employees/:id`, `hrm/departments`, `hrm/org`, `hrm/leave` |
| AI & Automation | `ai`, `ai/compose`, `ai/compose/:id`, `ai/review`, `ai/outbox`, `ai/automations`, `ai/history`, `ai/settings` |
| Admissions | `edu/workspace`, `edu/inquiries`, `edu/inquiries/:id`, `edu/pipeline`, `edu/applications`, `edu/applications/:id`, `edu/follow-ups`, `edu/programs`, `edu/dashboard`, `edu/reports` |
| Admin | `admin/tenant`, `admin/users`, `admin/roles`, `admin/roles/:id`, `admin/audit`, `admin/integrations`, `admin/settings` |

## Redirects (old prototype links keep working)
`/#/…` → same path · `/app/home` → `/app` · `crm/pipeline` → `crm/opportunities` · `crm/deals/:id` → `crm/opportunities/:id` · `crm/customers/:id` → `crm/accounts/:id` · `erp/care` → `erp/tickets` · `ai/audit` → `ai/history` · `ai/email/:id` → `ai/compose` · `ai/outbox/:id` → `ai/compose/:id`

## Overlays
Form drawers (create/edit for every entity), confirm dialogs with reason/selection input, global search (⌘K), Ask SotaSync panel, notifications menu, user menu (profile, preferences, switch account in trial workspace, reset data).

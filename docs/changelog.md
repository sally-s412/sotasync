# Changelog

## 2026-12-25 — OpenAPI bundle and Swagger UI
- `docs/api/openapi.json`: all contracts bundled into one valid OpenAPI 3.1 file (import into Swagger Editor or SwaggerHub); `docs/api/swagger.html` renders it with Swagger UI. Regenerate with `python3 docs/api/bundle.py`.
- Fixed two unquoted descriptions in `integrations.yaml` that YAML parsed as extra keys.

## 2026-12-25 — API reference page
- `docs/api/index.html`: browsable API reference generated from the OpenAPI contracts and `rbac.ts` (`python3 docs/api/build.py`). Marks the five contract operations not served yet (contacts, customer timeline).

## 2026-12-25 — Readiness documents
- Feature inventory matrix (Demo vs real app, per feature: FE/BE/DB/API/permission/tests/deployment/limits): `docs/product/feature-inventory-matrix.md`.
- Vercel Preview readiness review with local evidence for the function entry: `docs/architecture/vercel-preview-readiness.md`. Deploy guide adds `NODEJS_HELPERS=0`.
- Proposals for PO decision: Field Operations (`docs/proposals/field-operations.md`) and Ulearn LMS integration (`docs/proposals/ulearn-lms-integration.md`).
- Delivery report: `docs/reports/delivery-2026-12-25.md`.

## 2026-12-25 — Real app: developer integrations (P2)
- API keys per workspace (owners/admins): scoped, shown once, stored as a hash, optional expiry, last-used time, revocation. A key acts as the member who created it within its scopes; it never gets admin rights and stops working if that member is removed.
- Outbound webhooks: https only with a private-network guard, signing secret shown once and encrypted at rest, HMAC-signed deliveries with ids-only payloads, retries with backoff, manual retry, "Gửi thử", and auto-disable after 410 or 20 consecutive failures. Events: new lead, opportunity stage change, new ticket, payment recorded.
- Background jobs page: email, webhook and AI queues with recent problems.
- Draft contract `integrations.yaml`; 84 API tests; new E2E `qa/e2e-integrations-slice.mjs` (7 checks).

## 2026-12-25 — Real app: AI assistant (platform side)
- Per-workspace switch and daily limit (Cài đặt AI). Assistant panel on the customer page: summary, email draft, follow-up suggestions. Each request is recorded and sent to the separate AI service; status and output appear when it calls back.
- The AI service reads data only through permission-checked tools, acting for the user who asked. Every read is logged, and contact details are never handed over. Emails it proposes wait on "Duyệt email AI" until that user approves; then they go through the outbox.
- Without the AI service configured, the panel says "Chưa kết nối dịch vụ AI" and nothing is simulated. No AI engine in this repository.
- Draft contract `ai.yaml`; 81 API tests; new E2E `qa/e2e-ai-slice.mjs` (6 checks, with a protocol stand-in for the AI service).

## 2026-12-25 — Real app: email outbox
- Send email from the customer page, or with a ticket reply to the customer's main contact. Each message is written to an outbox in the same transaction, handed to the provider right after, and retried with backoff (5 attempts) by a scheduled job.
- Honest states: waiting to send, provider accepted (with its message id), failed (with the reason, manual retry), blocked by the suppression list, or not allowed in a test environment. Without a configured provider nothing is sent and the screens say so.
- Suppression list per workspace (owners/admins): blocking an address also withholds queued mail; lifting keeps the history.
- Provider adapter configured by environment only (`EMAIL_PROVIDER=resend`, key, sender); key never returned or logged. Draft contract `email.yaml`. 77 API tests (against a local provider stand-in); new E2E `qa/e2e-email-slice.mjs` (6 checks).

## 2026-12-25 — Real app: dashboard and customer care
- Dashboard on the workspace home: open pipeline, receivables (outstanding, overdue, collected per month for 6 months), quotations awaiting approval, overdue activities, tickets past SLA. Computed from the database on each request; each section appears only when the module is on and the member may read that data.
- Customer care: tickets (TK- numbers) with first-response and resolution clocks, public replies and internal notes, waiting-for-customer pause, resolve with a note, reopen within the workspace window, close (final), take/release, priority change. Insert-only event log, RLS, audit.
- SLA policy per workspace, editable by owners/admins with version checks. Defaults are the proposal values (`sla-policy-proposal.md`), labelled as proposals until the PO approves. Clocks use elapsed time; business-hours calendars come later.
- RBAC: everyone reads tickets and the dashboard; support, owners and admins work tickets.
- Draft contracts `care.yaml`, `dashboard.yaml`. 72 API tests; new browser E2E `qa/e2e-care-slice.mjs` (8 checks) in CI.

## 2026-12-25 — Real app: product catalogue, opportunities, activities
- Backend: products (SKU unique per workspace, VND price excl. tax, deactivate instead of delete), opportunities (`crm-workspace.yaml`; won/lost closes the record, 409 `OPPORTUNITY_CLOSED`), activities (planned → done with a result, or cancelled; 409 `ACTIVITY_CLOSED`; the linked opportunity must belong to the same customer). RLS, no DELETE for the app role, audit events for every change.
- RBAC: everyone reads; sellers write opportunities and activities; only owners/admins change the price list (`product:write`).
- Quotation lines can reference a catalogue product; unknown or inactive products are refused (422 `unknown_product`).
- Web (api builds only): Products, Opportunities (KPIs, stage flow, won/lost), Activities (to-do / all, overdue banner), Customer 360 page, product picker in the quotation editor.
- New draft contract `products.yaml`. 66 API tests; new browser E2E `qa/e2e-crm-slice.mjs` (9 checks) added to CI.

## 2026-12-24 — Real app: ERP screens (api mode)
- New screens on the real backend: Customers (CRM), Quotations (list, editor, detail with the whole workflow), Sales orders, Receivables (invoices, payments, reversal, cancellation).
- Buttons follow what the server says the signed-in person may do now, so approvers, sellers and finance see different actions; every change uses version checks and shows the conflict banner when someone else changed the record.
- These screens exist only in `api` builds. The Demo and the `api-mock` UI build are unchanged; there is no fallback to sample data.
- New browser E2E `qa/e2e-sales-slice.mjs` (13 checks, three accounts: seller, approver, finance), added to CI.

## 2026-12-24 — Deploy configuration for the real app
- `deploy/app`: a separate Vercel project config that serves the web app in api mode and the API as one Node function on the same domain. The Demo project is unchanged. Not deployed yet.
- Operator script `workspace:create` to create a customer's first workspace (self-service creation stays off).
- Steps: `docs/architecture/deploy-app-vercel.md`.

## 2026-12-24 — Backend: invoices and payments
- Invoices raised against a sales order (total at most the order value), computed status (open, due soon, partial, overdue, paid, cancelled), list filters for outstanding / overdue / paid / cancelled.
- Payments recorded by finance after confirmation (bank transfer or cash), never more than the remaining balance, never dated in the future. SotaSync does not move money.
- Corrections by reversal only: a negative entry pointing at the original, once per payment; the original stays. Invoices can be cancelled only with no net payments.
- New draft contract `invoices.yaml`. 60 API tests pass.

## 2026-12-24 — Backend: quotation to sales order
- Customers API (list, search, create, update; tax code unique per workspace until D-W1-2).
- Quotations: draft with server-calculated totals, edit by the owner, submit, approve / request changes (no self-approval by default), mark sent, customer response with an https evidence link, second-person verification of acceptance, expiry, contract record, history of every step.
- Draft sales order from an accepted, verified quotation with its contract; one order per quotation, idempotent creation.
- New draft contract `erp-controls.yaml` for the additions; existing contracts unchanged. Workspace controls (self-approval, verification) are PO proposals and can be changed by owners/admins.
- Fixed: lead search combined with paging dropped the search filter on page 2+.

## 2026-12-23 — Backend foundation (`apps/api`)
- New NestJS + Prisma + PostgreSQL backend in this repository (ADR-008; PO register Q1 superseded, Q2 free tiers approved).
- Identity, workspaces, members, modules, `/me`, and the CRM lead slice (list, create, update, qualify, disqualify, convert) on the existing contracts.
- Row-level security per transaction, least-privileged app role, append-only audit, idempotent creates, If-Match/412, problem+json errors.
- 34 integration tests and the 13-step lead-slice E2E (web in api mode) pass on PostgreSQL 16; both run in CI. The Demo is unchanged.

## 2026-12-23 — Figma P1/P2
- Seven Desktop · Light · VI frames for the P1/P2 screens in Figma section `481:37198`, built on the existing app shell, Button and Status Badge components and the KK / Direction colour variables.

## 2026-12-23 — Code-splitting
- Feature modules (CRM, ERP, dashboards, HRM, AI, Education, Admin, P2 pages) load per route behind a skeleton; main bundle 726 → 478 kB.

## 2026-12-23 — Demo P2
- SLA settings page (ERP → Cài đặt SLA): response/resolve targets per priority, business hours, pause-when-waiting. New tickets compute their due time in business hours.
- Email suppression list in AI settings (bounce, complaint, unsubscribe, manual). A suppressed address fails recipient verification; complaint entries cannot be removed.
- Automation runs (AI → Lượt chạy tự động): steps per run, sensitive steps wait for a person, cancel, retry as a new linked run. Queued email is never shown as delivered. No AI engine is added.
- Admin → Nhà phát triển: API keys shown once (only prefix + last 4 stored), scopes, revoke; webhooks with https/public-host validation, events, enable/disable, signing secret shown once, empty delivery log (the Demo does not call external URLs).
- Demo data version 5.

## 2026-12-23 — Demo P1 (ERP controls)
- Customer acceptance now needs evidence (signed document, customer email, PO, or authorised confirmation with a note) and starts as "awaiting verification".
- A different user with the new `erp.verify` permission (default: Sales Manager, Finance, Owner), who is neither the recorder nor the quote owner, verifies or rejects the evidence; rejected evidence is replaced by new evidence, the history keeps both.
- Contract record on accepted quotes. Sales Order creation shows a prerequisite checklist: approval, accepted with evidence, verified, contract when required by the setting, no existing order.
- Contract rule is an editable Demo setting (Admin → Settings), default "required from 50,000,000 ₫" — the PO register Q4/Q5 proposal, not an approved policy.
- Approval history card lists every approval round of a quote with decision, approver and reason.
- Payments are no longer deleted: "Reverse entry" adds a negative entry linked to the original; the original stays, marked reversed. Balances and completed orders update.
- Demo data version 4 (stored demo data resets once).

## 2026-12-09 — branch `claude/fe-full-product`
- Source build replaces the static `dist` commit; Vercel builds with `npm run build` (`vercel.json`).
- BrowserRouter with path URLs; old `/#/…` links redirect.
- Shared domain model, seed and services; CRM, ERP Lite, Dashboards, HRM Lite, AI & Automation, Admissions CRM, Platform Admin, profile/preferences/notifications.
- Honest states: emails stop at "queued"; payments are manual records; integrations show "not connected" with a request action; automation runs on demand.
- Demo entry with workspace + role picker; AI suggestions scoped by role.
- EN coverage for app chrome, tables, buttons, statuses, dialogs.
- Landing: five-module overview; production copy edits ported to source (status badges hidden, no PoC/Techfest wording); consultation form posts to `VITE_CONSULT_ENDPOINT` and no longer fakes success.
- QA suite rewritten for path routes (63 checks).
- Dark mode re-based on the landing hero blue (page `#0e2561`, surfaces `#14307a`–`#16357f`) for landing and app; dark hero now uses the same gradient as light (as in Figma). New `--kk-link` / Figma `color/link` for text links; dark muted, danger and viz violet lightened after contrast checks. Figma dark-mode variables (V5.1 Semantic, KK / Direction D Dark, Marketing Color) updated to the same values.
- Figma: section `405:26249` “12 — FULL PRODUCT · MÀN HÌNH MỚI” adds 34 Desktop 1440 · Light · VI app frames (account, CRM, ERP Lite, dashboards, HRM Lite, AI settings/automations, admissions, platform admin) plus the landing five-module block in Light and Dark. Built from Nav Item / Button / Status Badge / Command Search components and KK / Direction (mode D) and V5.1 Semantic variables; sidebar follows `src/app/nav.ts`. Content is demo data.

## Responsive & contrast pass (light + dark)
- Automated audit: 55 routes × 390/768/1440 × light/dark, checking page overflow, text clipped or spilling out of its box, and WCAG AA text contrast.
- Fixed: Education inquiry list/detail overflowing at 390px (toolbar select, header actions now wrap).
- Fixed: quote line items now stack as labelled cards on phones instead of scrolling sideways.
- Fixed: hero title line-height on phones (Vietnamese diacritics no longer touch).
- Contrast tokens raised to ≥4.5:1: light muted text #64748f, warning #925708, edu accent #0f766e, AI text #6a45ee (new `--kk-ai-text`); dark primary button #2f62e8, accent text #9cc0ff, AI #b3a1ff/#bba7fc; edu solid buttons in dark #0f766e; bell badge text in dark; app skip link colour.
- Remaining by design: decorative icon glyphs (≥3:1, non-text).

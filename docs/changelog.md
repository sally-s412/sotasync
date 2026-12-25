# Changelog

## 2026-12-27 — PDF quotations and payment requests, sent as email attachments
- **Tải PDF** on a quotation and on an invoice: A4, Vietnamese font (Noto Sans, SIL Open Font License, subset to Latin + Vietnamese), lines, discounts, totals, payment terms and validity. A quotation that is not approved yet is stamped "Bản nháp".
- The invoice document is titled **Đề nghị thanh toán** and states that it does not replace a VAT invoice / e-invoice (hoá đơn điện tử). Issuing legal e-invoices needs a certified provider and is not part of this change.
- **Gửi email** from a quotation or invoice: the customer's contact and a greeting are prefilled; "Đính kèm … (PDF)" is ticked by default. The PDF is snapshotted when the email is queued (a later edit does not change what is sent) and delivered as an attachment through the existing outbox; the outbox list shows the attachment name.
- API: `GET /quotations/{id}/pdf`, `GET /invoices/{id}/pdf`; `POST /emails` accepts `attachPdf` (quotation or invoice only); emails carry `attachment {name, size}`. Migration `202612270004_email_attachment` (two nullable columns, 5 MB cap). The compose button now reads "Gửi email" instead of "Lưu".

## 2026-12-27 — Public holidays and team leave calendar
- **Nghỉ phép → Lịch nghỉ** (every HR member): a month grid with one row per colleague — approved leave solid, pending dashed, weekends and holidays shaded, today marked, plus "Hôm nay nghỉ: …". HR managers see everyone; others see their department and direct reports. The leave type shows only to the person, their manager and HR managers; reasons never show here.
- **Ngày lễ**: HR managers add or remove holidays; one click adds the four fixed-date national holidays of a year (1/1, 30/4, 1/5, 2/9). Tết, Giỗ Tổ, the day next to 2/9 and make-up days change every year and are added by hand from the official notice — the preset is a convenience, not legal advice.
- Leave days now skip holidays as well as non-working weekdays; a request that only covers holidays is refused. Requests sent before a holiday was added keep their day count.
- API: `GET/POST /hr/holidays`, `POST /hr/holidays/{year}/preset`, `DELETE /hr/holidays/{id}`, `GET /hr/calendar?month=`. Migration `202612270003_holidays` (new `Holiday` table, RLS).

## 2026-12-27 — Comments and @mentions
- **Bình luận** on quotations, customers, opportunities and tickets. Type **@** to pick a colleague (arrow keys + Enter, or click); Ctrl + Enter sends. Anyone who can see the record can read and add comments; authors can withdraw theirs (shown as "Bình luận đã được xoá", never removed silently).
- Mentioned colleagues see "… đã nhắc đến bạn ở …" in the bell and get an email (item + link only, not the comment text; they can turn emails off). Only members who can see the record can be mentioned. The record's owner also sees new comments in the bell feed; the feed now covers the member's own customers and opportunities too.
- API: `GET/POST /comments`, `DELETE /comments/{id}`, `GET /comments/people`. Migration `202612270002_comments`: new `Comment` table (RLS) and the outbox may relate a message to an opportunity (check widened, no data change).

## 2026-12-27 — Excel import
- **Nhập Excel** on Khách hàng, Sản phẩm and Nhân sự → Nhân viên: download the template, fill one record per row, choose the file (.xlsx or .csv, up to 1,000 rows). Every row is checked with the same rules as adding one by hand; problems are listed by row and column, and nothing is saved until every row is valid (no half-imported files).
- Columns are matched by name (Vietnamese labels, common synonyms, any order); unknown columns are ignored and listed. Product types can be written in Vietnamese; prices like "50.000.000" are understood; dates may be dd/mm/yyyy.
- Customers: duplicate tax codes are refused (against the workspace and within the file); the owner is chosen by member email, otherwise the importer. Employees: departments named in the file are created if missing; the line manager is matched by email; emails already used by a profile (including members' own) are refused.
- API: `POST /imports/{kind}` (`customers`, `products`, `employees`) with `dryRun`; real runs need `Idempotency-Key` and are all-or-nothing. One audit event per created record (`source: import`). No migration.

## 2026-12-27 — Pipeline board, win probability, lost reasons, Excel export
- Cơ hội opens as a **pipeline board**: one column per stage with its total; drag a card (or use the move menu on the card) to change stage. Won asks for confirmation; Lost asks why (giá, chọn đối thủ, không có ngân sách, không ra quyết định, chưa đúng thời điểm, khác) plus an optional note. Closed cards cannot be moved. The list view is still there (Pipeline / Danh sách).
- **Win probability**: each stage has a default (Mới 10 %, Tìm hiểu 25 %, Đề xuất 50 %, Đàm phán 75 %, Thắng 100 %, Thua 0 %; proposal, the PO may tune it). It can be set by hand on the opportunity page; moving to another stage returns it to the default. New KPI **Dự báo có trọng số** = Σ value × probability over open deals.
- **Xuất Excel** on the lists of customers, leads, opportunities, products, quotations, sales orders, invoices, tickets, employees, leave requests and members: exports every row matching the current search and filters as .xlsx (generated in the browser; nothing leaves the app).
- API: `Opportunity` adds `probability`, `probabilityManual`, `lostReason`, `lostNote`; `PATCH /opportunities/{id}` accepts `probability` (0–100 or null) and requires `lostReason` with `stage: lost`. Migration `202612270001_opportunity_forecast` (additive: three nullable columns and their checks).

## 2026-12-26 — Email notifications
- Members are emailed when they have to act or their item was decided: approvers when a quotation is submitted (never the submitter), the owner when it is approved or sent back, the line manager (or HR managers when there is none) when leave is requested, the requester when leave is approved or rejected, and the assignee when a ticket is assigned. Emails carry the item and a link only; amounts, leave reasons and notes stay in the app.
- Each member can turn emails off under the bell ("Gửi cho tôi qua email"); on by default. The bell keeps working either way.
- Emails go through the existing outbox (suppressions, Staging allowlist, retries). Nothing is sent until an email provider is configured on the environment (`EMAIL_PROVIDER`, `EMAIL_API_KEY`, `EMAIL_FROM`); until then they wait as queued.
- API: `PATCH /notifications/settings`; `GET /notifications` adds `email: { enabled, configured }`. Migration `202612260006_notification_email`: `NotificationState.emailEnabled` and the outbox may relate a message to a leave request (check widened, no data change).

## 2026-12-26 — Notification bell
- Real app: a bell in the top bar. **Việc cần làm** groups what is waiting on the member — quotations to approve, leave to approve, their planned activities, tickets assigned to them — as Quá hạn / Hôm nay / Sắp tới; each row opens the right page. **Cập nhật gần đây** lists what others changed on the member's records in the last 30 days (quotation approved or sent back, leave approved or rejected, ticket assigned or replied…), with unread highlighted.
- The badge counts approvals waiting, own work due today or overdue, and unread updates. Opening the bell marks updates read. It refreshes every minute and when the tab regains focus. No email or push yet.
- API: `GET /notifications`, `POST /notifications/seen`; migration `202612260005_notifications` adds `NotificationState` (one row per member, last seen time). Notifications are computed from existing data and the audit log; nothing is copied.

## 2026-12-26 — HR open to every member
- Every active member of a workspace with Nhân sự turned on has an employee profile automatically (name and email from the account), including members who join later. Everyone can check in, check out and request leave straight away; admins only add department, job title and line manager.
- A profile linked to an account stays linked; someone who leaves is marked "Đã nghỉ việc" and does not get a new profile.

## 2026-12-26 — ERP Lite naming and the "Chờ duyệt" inbox
- Real app: the sales group (products, quotations, orders, receivables) is named **ERP Lite**, as in the Demo and on the landing page. Routes and permissions are unchanged.
- New **Chờ duyệt** page under Tổng quan: quotations waiting for internal approval (for members with `quotation:approve`) and pending leave requests of the member's team (line managers and HR managers), with approve / reject for leave and a link to each quotation. Shown in the menu for owners, admins and approvers with ERP Lite, and for everyone when Nhân sự is on.
- E2E: the approver reaches the quotation through Chờ duyệt (`qa/e2e-sales-slice.mjs`); the manager approves leave there (`qa/e2e-hrm-slice.mjs`).

## 2026-12-26 — HRM Lite: employees, attendance, leave
- New module **Nhân sự** (`hrm`), off by default; owners turn it on in **Quản trị → Phân hệ**.
- **Chấm công**: check-in / check-out once a day on web or phone (only times and the device kind; no location, no photo). Own history by month; line managers see their direct reports; owners/admins see everyone, correct a day or add a missing day with a required reason, set work hours (default 08:30–17:30, Mon–Fri, 5 minutes' grace: a proposal, not an approved policy) and export the timesheet to CSV (opens in Excel). Late / early minutes computed in the workspace time zone.
- **Nghỉ phép**: annual / sick / unpaid / other, whole or half day, counted in working days; annual leave cannot exceed the remaining allowance (default 12 days, per employee); no overlapping requests. The line manager or an owner/admin approves or rejects (reason required); nobody decides their own request; the requester can cancel while pending.
- **Nhân viên**: directory with departments and line managers (no cycles); profiles linked to member accounts; phone, start date and leave allowance visible only to HR managers and the person; leavers are marked, never deleted.
- `apps/api`: `/hr/*` endpoints (24 operations in Swagger), permissions `hr:self` (every role) and `hr:manage` (owner, admin). Additive migration `202612260004_hrm` with RLS. `GET /workspaces/{id}/members` also returns `memberId`.
- Tests: `test/hrm.test.mjs` (3), E2E `qa/e2e-hrm-slice.mjs` (7 checks). Guide: `docs/huong-dan-nhan-su.md`.

## 2026-12-26 — Members page and invitation links
- Web (real app): **Quản trị → Thành viên** for owners and admins: member list, change role, deactivate / reactivate, invite by email + role (creates a copyable link), pending invitations with "re-create link" and "revoke". Only the owner grants the admin role.
- `apps/api`: `GET/POST /workspaces/{id}/invitations`, `POST /workspaces/{id}/invitations/{id}:revoke`, public `GET /invitations/{token}` and `POST /invitations/{token}:accept` (new email: creates the account and a session; existing account: must be signed in as the invited email). Link valid 7 days, single use, only its SHA-256 stored; a new link for the same email revokes the old one. `GET /workspaces` now returns pending invitations for the signed-in email. Additive migration `202612260003_invitations`.
- No email is sent yet (no email provider approved): the inviter sends the link themselves.
- Password minimum in the web forms is now 12 characters, matching the server.
- Guide: `docs/huong-dan-moi-thanh-vien.md`. E2E: `qa/e2e-members-slice.mjs` (6 checks).

## 2026-12-26 — Contacts and Customer 360 timeline (API complete against the contracts)
- `apps/api`: `GET/POST /contacts`, `GET/PATCH /contacts/{id}` (archive instead of delete, Idempotency-Key, If-Match, RLS) and `GET /customers/{id}/timeline` (audit events of the customer and its contacts, opportunities, activities, quotations, orders, invoices and tickets; newest first; status transitions). Permissions `customer:read` / `customer:write`, module CRM. Additive migration `202612260002_contacts`.
- API reference and Swagger: all 107 operations implemented; Google/Microsoft sign-in endpoints (`start`, `callback`, `exchange`) documented in Swagger.

## 2026-12-26 — Sign in with Google and Microsoft
- `apps/api`: OpenID Connect sign-in (authorization code + PKCE, state, nonce in an httpOnly cookie), verified email only (Microsoft work accounts need `xms_edov`), link to an existing account by email or create one, single-use code traded for a session at `POST /auth/sso/exchange`. Providers appear when `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` or `MICROSOFT_CLIENT_ID`/`MICROSOFT_CLIENT_SECRET` are set. Additive migration `202612260001_sso` (`UserIdentity`, `SsoLoginCode`).
- The web app's existing provider buttons and callback screen are used unchanged. Apple is not offered (paid developer account needs PO approval).
- Guide: `docs/huong-dan-dang-nhap-google-microsoft.md`.

## 2026-12-25 — Staging on Vercel
- Nested `/api/v1/...` paths are rewritten to one function (`deploy/app/api/index.mjs`); the catch-all file name only matched one segment, so staging returned NOT_FOUND. The CI smoke test checks the routing table.
- A first visit to `/app` shows the login page without the "session ended" notice; the notice stays for an expired or revoked session.

## 2026-12-25 — Fix: Vercel build of the real app
- `deploy/app/package.json` marks the function as ES modules; without it Vercel transpiled the API to CommonJS and failed on the Prisma client (`export * as`). Reproduced and verified with `vercel build` locally.
- CI runs `vercel build` for `deploy/app` and smoke-tests the bundled function (`qa/vercel-fn-smoke.mjs`).

## 2026-12-25 — Vercel deployment without a terminal
- Build runs migrations with the Neon integration's owner connection (`deploy/app/migrate-on-build.mjs`); skipped when no database is connected.
- Runtime switches the integration's owner `DATABASE_URL` to the least-privileged `sotasync_app` role (password derived from the owner's unless `APP_DB_PASSWORD` is set).
- On Vercel, an empty database lets the first account create the first workspace (serialised with an advisory lock); then invitation-only. `ALLOW_WORKSPACE_CREATION=false` disables it.
- `DB_POOL_MAX` defaults to 1 on Vercel. The migrator no longer alters SUPERUSER/BYPASSRLS on an existing app role (managed Postgres owners may not), and refuses a role that has them.
- Click-by-click guide: `docs/huong-dan-deploy-vercel.md`.

## 2026-12-25 — Swagger UI served by the API
- `GET /api/v1/docs` serves Swagger UI with Try it out (Authorize with a session token or `ssk_…` key); `GET /api/v1/openapi.json` serves the bundled spec. No auth; `API_DOCS=off` hides both. The spec is compiled into the API (`apps/api/src/docs/openapi.ts`, generated by `docs/api/bundle.py`); CI fails if it is stale.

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

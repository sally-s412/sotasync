# Deploying the real app (web + API) to its own Vercel link

Status: configuration ready and checked locally; **not deployed**. The Demo project (`sotasync.vercel.app`) is not
touched: it keeps the root `vercel.json` and mock mode.

## Shape
One new Vercel project, Root Directory `deploy/app`:
- The web app built with `VITE_DATA_MODE=api` is served as static files.
- `deploy/app/api/index.mjs` is a Node function that runs the NestJS app from `apps/api` for every `/api/*`
  request. Web and API share one domain, so the browser calls `/api/v1` with no CORS and no third-party cookies.
- PostgreSQL on Neon (free tier approved, PO register Q2).

## Easiest path (no terminal)
Import the repo with Root Directory `deploy/app`, add Neon from the project's Storage tab, redeploy, then register and
create the first workspace. Step-by-step in Vietnamese: `docs/huong-dan-deploy-vercel.md`. How it works:
- `deploy/app/migrate-on-build.mjs` runs in the build and migrates with the owner connection from the Neon integration
  (`DATABASE_URL_UNPOOLED`; `DIRECT_URL` wins). No database yet: it skips, so the first deploy still succeeds.
- At runtime, when the Neon integration's owner `DATABASE_URL` is present, the API connects as `sotasync_app` on the
  same pooled host (`platform/app-role.ts`). Its password is `APP_DB_PASSWORD`, or derived from the owner password.
- On Vercel (`VERCEL=1`) with no workspace in the database, the first account may create the first workspace; then it is
  invitation-only. `ALLOW_WORKSPACE_CREATION=false` disables this.
- `DB_POOL_MAX` defaults to 1 on Vercel.

Trade-off accepted by the PO: the owner connection string sits in the Vercel project's environment (used only by the
build). The manual path below keeps it off Vercel.

## One-time setup, manual (PO / operator)
1. **Neon:** create a project (region close to Vietnam, e.g. Singapore). Keep the owner connection string for
   migrations (`DIRECT_URL`, the *direct* host) and never put it in Vercel.
2. **Migrations and app role** (from any machine with Node 22 and the repo):
   ```bash
   DIRECT_URL='<neon owner, direct>' APP_DB_USER=sotasync_app APP_DB_PASSWORD='<new strong password>' npm run db:migrate -w @sotasync/api
   ```
   This creates the least-privileged `sotasync_app` role (no BYPASSRLS, no DELETE on business data).
3. **Vercel project:** Add New → Project → this repository → Root Directory `deploy/app` (leave "Include files outside
   the Root Directory" on). Framework preset: Other. The build/install commands come from `deploy/app/vercel.json`.
4. **Environment variables** (Vercel → Settings → Environment Variables), entered by the PO:
   | Name | Value |
   |---|---|
   | `DATABASE_URL` | Neon **pooled** connection string for `sotasync_app` (host contains `-pooler`), `?sslmode=require` |
   | `DB_POOL_MAX` | `1` |
   | `API_DOCS` | optional: `off` hides Swagger UI at `/api/v1/docs` |
   | `NODEJS_HELPERS` | `0` (Express parses bodies itself; needed for signed callbacks) |
   | `ALLOW_WORKSPACE_CREATION` | leave unset (invitation-only); set `true` only on a test deployment |
   | `CRON_SECRET` | long random string; Vercel Cron sends it to `/api/v1/internal/cron/email` (retries of queued email) |
   | `EMAIL_PROVIDER`, `EMAIL_API_KEY`, `EMAIL_FROM` | optional. Unset = email stays **queued, never sent**, and the app says so. `resend` is the only adapter today; the key is a secret, the sender domain must be verified with the provider. Choosing a provider and sending customer data to it needs PO approval |
   | `AI_SERVICE_URL`, `AI_SERVICE_KEY`, `AI_TOOLS_TOKEN`, `AI_CALLBACK_SECRET`, `AI_DELEGATION_SECRET` | optional; all five or the assistant shows "Chưa kết nối dịch vụ AI". Values agreed with the AI service owner per environment (Staging AI for Preview). `PUBLIC_API_URL` = this link, used for callbacks |
   | `INTEGRATIONS_SECRET` | long random string; encrypts webhook signing secrets at rest. Unset = webhooks cannot be created (the page says so). Never set `WEBHOOK_ALLOW_PRIVATE` outside tests |
   | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | optional; Google sign-in. Redirect URI `https://<domain>/api/v1/auth/sso/google/callback`. See `docs/huong-dan-dang-nhap-google-microsoft.md` |
   | `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET` | optional; Microsoft sign-in (personal and work accounts; add optional ID claims `email`, `xms_edov`). Redirect URI `.../auth/sso/microsoft/callback` |
   | `APP_URL` | optional; public origin used for sign-in redirects. Default: the project's Vercel production domain |
   | `EMAIL_ALLOWED_DOMAINS` | Preview/Staging only: comma list of recipient domains; anything else is recorded as `blocked` |
5. **Deploy**, then check `https://<new-link>/api/v1/readyz` returns `{"status":"ok"}`.
6. **First organisation:** the customer's owner registers on the new link, then the operator runs
   ```bash
   DIRECT_URL='<neon owner, direct>' npm run workspace:create -w @sotasync/api -- --name "Công ty ABC" --owner owner@abc.vn
   ```
   The owner then invites members from the app (Workspace → Members).

Vercel Hobby runs cron jobs at most once a day (`deploy/app/vercel.json` schedules 02:00 UTC). Each send is
also attempted immediately when the user presses send, so the daily run only matters for retries after a provider
outage. Webhook deliveries are retried by a second daily cron (`/internal/cron/webhooks`). Events wait for that run unless
someone presses "Gửi thử" or "Gửi lại", so on Hobby a webhook can arrive up to a day late. On a paid plan both schedules can be
every 5 minutes.

## Every release
- Run `npm run db:migrate -w @sotasync/api` with `DIRECT_URL` **before** promoting a build that contains a new
  migration. Migrations are additive and checksum-guarded; the function never migrates on boot.
- A customer-facing Production release needs explicit PO approval (environments.md).

## What works in api mode today
Login / register, workspace selection, members, modules, CRM leads (create, edit, qualify, disqualify, convert),
dashboard, customers (with a 360 page), product catalogue, opportunities, activities, quotations (approval by another person, sent, customer response with https evidence, second-person
verification, contract), draft sales orders, invoices, payments, payment reversal and invoice cancellation.
Dashboard (live figures), customer care (tickets with SLA) and the email outbox (sends only when a provider is
configured; otherwise queued) too.
AI assistant platform side (runs, signed callbacks, permission-checked tools, human approval of emails), working once the AI service is connected.
Developer integrations: scoped API keys, signed webhooks with retries, background jobs overview.

## Not verified yet
See `vercel-preview-readiness.md` for the full checklist and what to run on the first Preview.

- The function has been run locally behind a plain Node server (health, readiness, 401, 404 checks), not on Vercel.
  The first deploy should be a Preview: check `/api/v1/readyz`, register, and run `qa/e2e-lead-slice.mjs` with
  `BASE=<preview url>` and a read-only `DATABASE_URL`.
- Cold start time and connection behaviour on Neon's pooler (ADR-002 condition, spike S1).

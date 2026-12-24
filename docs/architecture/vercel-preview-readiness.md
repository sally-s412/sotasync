# Real app on Vercel: Preview readiness review (25/12/2026)

Scope: the separate Vercel project for the real app (Vite web in api mode + NestJS function + Neon), Root Directory
`deploy/app`. The Demo project (`sotasync.vercel.app`, root `vercel.json`, mock mode) is out of scope and unchanged.
Reviewed against `deploy-app-vercel.md`, ADR-002, ADR-003, ADR-004, ADR-006, ADR-007, ADR-008 and `environments.md`.

**Verdict: ready for a first Preview deployment. Not deployed.** Nothing below has run on Vercel or Neon yet. This
session has no Vercel or Neon access: the credential request was declined, and paid provisioning needs PO approval.
A successful Vercel build will not prove runtime correctness, so the checks in "On the Preview" stay open until they
are run against the Preview URL.

## Checklist

| Area | Requirement | Evidence today | Status |
|---|---|---|---|
| Separation | Demo untouched; separate project, own URL | Root `vercel.json` unchanged; new project uses `deploy/app/vercel.json`. Demo deploy checks green on every merge (e.g. `dc14b38`) | ✅ |
| Build | One build: API (`tsc`) + web (`VITE_DATA_MODE=api`) copied to `public/` | `buildCommand` in `deploy/app/vercel.json`; same commands green in CI | ✅ locally, ⏳ on Vercel |
| Function | `/api/*` served by NestJS in one Node function; app instance reused across warm invocations | `deploy/app/api/[...path].mjs`, run locally behind a plain Node server (table below) | ✅ locally |
| Raw body | HMAC callbacks need the exact request bytes | `rawBody: true`; signed callback verified through the function entry locally. On Vercel set `NODEJS_HELPERS=0` so the platform does not parse the body before Express | ⏳ verify on Preview |
| Migrations | Additive, checksum-guarded, run with the owner (`DIRECT_URL`), never on boot | `scripts/migrate.mjs`; 8 migrations (init → integrations) applied in CI and locally from an empty database; no DROP/DELETE | ✅ |
| Least privilege | App connects as `sotasync_app` (no BYPASSRLS, no DELETE on business data; insert-only for evidence/audit tables) | Created by the migrate script; tests assert `permission denied` on DELETE/UPDATE where required (emails, AI tool calls, webhook deliveries, payments) | ✅ |
| RLS | Every tenant table: ENABLE + FORCE RLS, `tenant_isolation` policy; app sets `app.tenant_id` per transaction | Each migration's policy loop; cross-workspace tests in every suite (404 on another workspace's ids, including via API keys and AI tools) | ✅ |
| Cross-tenant work | Cron and callbacks must not bypass RLS | Dispatch/route tables hold ids and times only (`EmailDispatch`, `WebhookDispatch`, `AiRunRef`, `ApiKeyRef`); the work itself runs under `withTenant` | ✅ |
| Env vars | Only the pooled app URL in Vercel; owner URL stays with the operator | Table in `deploy-app-vercel.md` (DATABASE_URL pooled + `sslmode=require`, `DB_POOL_MAX=1`, `CRON_SECRET`, optional EMAIL_*, AI_*, `INTEGRATIONS_SECRET`) | ✅ documented |
| Secrets | Never in code, logs or reports | No secret values in the repo; CI uses `ci-only-*` placeholders; settings endpoints return flags, not keys; API keys stored as SHA-256, webhook secrets AES-GCM encrypted | ✅ |
| Auth | Invitation-only workspaces; workspace creation off unless `ALLOW_WORKSPACE_CREATION=true` (test deployments only) | Identity tests; first workspace via `npm run workspace:create` | ✅ |
| Demo isolation | Role picker and SSO simulator not in the api build | `VITE_DATA_MODE=api` routes; api-mock suites stay separate | ✅ |
| No mock fallback | API errors surface as error states, never mock data | api-mode screens use `ErrorState`; email/AI/webhooks show "not connected" instead of simulating | ✅ |
| Pooling | One connection per function instance against Neon's pooler | `DB_POOL_MAX=1` read by `platform/db.ts`; pooled host required | ⏳ verify on Preview (spike S1 condition) |
| Cold start | Acceptable first-request latency | Local: app init + first request ≈ 0.1 s after module load. Vercel adds runtime boot and Neon wake-up (free tier suspends when idle) | ⏳ measure on Preview |
| Health/readiness | `healthz` (process) and `readyz` (database) | Both checked through the function entry locally | ✅ locally |
| Background work | Retries for email and webhooks | Two daily Vercel Cron jobs (Hobby limit), `Bearer CRON_SECRET`; sends also happen immediately on user action | ✅ with documented limit |
| E2E | Browser flows against the real URL | 7 E2E suites green locally and in CI (lead, sales, CRM, care, email, AI, integrations) | ⏳ run against Preview URL |
| Production | No promotion without PO approval | `environments.md`; nothing promoted | 🔒 PO |

### Function entry, checked locally (25/12)
`deploy/app/api/[...path].mjs` behind `node:http`, database = local PostgreSQL 16 with the app role, `DB_POOL_MAX=1`:

| Request | Result |
|---|---|
| `GET /api/v1/healthz` (first / warm) | 200 (103 ms / 2 ms) |
| `GET /api/v1/readyz` | 200 `{"status":"ok"}` |
| `GET /api/v1/customers` without token | 401 |
| `GET /api/v1/internal/cron/email` without / with `CRON_SECRET` | 401 / 200 (`not_configured`: no provider, nothing sent) |
| Signed AI callback for an unknown run | 404 (signature over raw body accepted) |
| Callback with a bad signature | 401 |
| Unknown API key | 401 |

## On the Preview (who does what)
1. **PO/operator:** create the Neon project (free tier), then run migrations with `DIRECT_URL` + `APP_DB_USER`/`APP_DB_PASSWORD` (deploy guide step 2).
2. **PO/operator:** create the Vercel project with Root Directory `deploy/app`, and enter env vars for the **Preview** environment only: `DATABASE_URL` (pooled), `DB_POOL_MAX=1`, `CRON_SECRET`, `NODEJS_HELPERS=0`, `ALLOW_WORKSPACE_CREATION=true` (Preview only), and optionally `INTEGRATIONS_SECRET`. Leave EMAIL_* and AI_* unset until the provider and the AI service are approved.
3. Deploy a Preview from the branch. Then check, in this order:
   - `/api/v1/healthz`, then `/api/v1/readyz`; record the first-request time.
   - Register and create a workspace.
   - Run, with `BASE=<preview url>` and a read-only `DATABASE_URL` (owner URL, only on the operator's machine):
     - `qa/e2e-lead-slice.mjs`
     - `qa/e2e-sales-slice.mjs`
     - `qa/e2e-crm-slice.mjs`
     - `qa/e2e-care-slice.mjs`
     - `qa/e2e-email-slice.mjs`
   - Skip `qa/e2e-ai-slice.mjs` and `qa/e2e-integrations-slice.mjs` there: they need a local protocol stand-in and `WEBHOOK_ALLOW_PRIVATE`, which must never be set on a shared deployment.
   - Note Neon connection counts during the run, to confirm pooling.
4. Record results in the delivery report. Production promotion needs explicit PO approval.

## Known limits to accept or fund
- Vercel Hobby runs cron once a day, so retries of email and webhooks wait up to 24 h. The fix is a paid plan or an external scheduler (PO).
- Neon free tier suspends when idle, so the first request after a pause is slow. The fix is a paid tier (PO).
- The webhook SSRF guard checks DNS before sending, but DNS rebinding between check and connect is not prevented.
- Email: no provider chosen. Messages stay queued and the UI says so. The provider and its processor agreement need PO approval.
- AI: the platform side is done; the AI service (Tùng) and contract v0.1 confirmation are pending.

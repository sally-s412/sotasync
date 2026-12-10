# Production UI — P0 (access, workspace, entitlements, shared states)

Status: **implemented in FE on mock adapters + designed in Figma — awaiting PO review.**

> **Visual redesign:** the v1 visuals described in §5 were rejected by the PO and are superseded by [prod-ui-p0-redesign.md](prod-ui-p0-redesign.md) (P0 v2, Figma section 14). Scope, data modes, fixtures and backend contracts below are unchanged.
Real backend endpoints for password reset and invitations do not exist yet (see §4); in `api` mode those screens show an honest "not available on the server" error, never a fake success.

## 1. Scope and coverage check

| # | Screen / state | Existing coverage before this PR | Delivered |
|---|---|---|---|
| P0-1 | Login (+ session expired, wrong password, rate limited) | `LoginPage` from the CRM slice, no states | Extended: expired banner, reset-success banner, 401/429 messages, forgot link, `next` redirect |
| P0-2 | Forgot / reset password | none | `/forgot-password` (neutral confirmation), `/reset-password?token=` (invalid / expired / validation / success) |
| P0-3 | Invitation acceptance | none | `/invite/:token`: pending summary, new-account form, existing account, wrong account, expired, used, revoked, not found |
| P0-4 | Organization onboarding | none | `/onboarding`: 3 steps (workspace → modules → invite, skippable), draft kept on reload, single create via Idempotency-Key |
| P0-5 | Workspace switching | picker page only | `/workspaces` (+ no-workspace state) and topbar switcher (keyboard: Escape, outside click, `menuitemradio`) |
| P0-6 | Module entitlements | none | `/app/admin/modules`: owner/admin edit with confirm-on-disable, other roles read-only, viewer 403; nav and routes gated by `RequireModule` |
| P0-7 | Session expired | none | timer-based expiry → `/login?expired=1&next=…` |
| P0-8 | 403 / 404 / not enabled + Loading / Error / Offline / Empty / Conflict / Outcome-unknown | ad-hoc text | `api-app/states.tsx`, each with `data-state`; Lead detail shows `ConflictBanner` on 409/412 |

The Demo (`mock` mode, role picker) is untouched and isolated: the api-app route tree is a separate lazy chunk and real auth never reads Demo data.

## 2. Data modes

| Mode | Used for | Session/account ports | Leads port |
|---|---|---|---|
| `mock` | Public Demo | — (Demo role picker) | Demo store |
| `api` | Real backend | HTTP | HTTP |
| `api-mock` | Dev/QA of Production UI only | in-memory mock (`mock/platform.ts`) | mock |

`vite.config.ts` refuses to build `api-mock` when `VERCEL_ENV=production` (verified) — no silent mock fallback in Production.

## 3. Synthetic fixtures (`api-mock` only, no real data)

Password for all accounts: `Sotasync-2026`. Accounts: `an@example.com` (owner of *Sao Mai Trading*, sales in *Hạ Long Logistics*), `viewer@example.com`, `new@example.com` (no workspace). Reset tokens: `rst-valid`, `rst-expired`. Invitations: `inv-new`, `inv-existing`, `inv-expired`, `inv-used`. Five failed logins → 429.

## 4. Proposed backend contracts (gaps for BE-00)

| Id | Endpoint | Notes |
|---|---|---|
| P0-G1 | `POST /auth/password-resets` `{email}` → 202 always | neutral response, rate-limited, 30-min single-use token |
| P0-G1 | `GET /auth/password-resets/{token}` → `{emailMasked}` / 404 / 410 | |
| P0-G1 | `POST /auth/password-resets/{token}:complete` `{password}` | revokes other sessions |
| P0-G2 | `GET /invitations/{token}` → `{workspaceName, inviterName, email, role, status, expiresAt}` | statuses: pending / accepted / expired / revoked |
| P0-G2 | `POST /invitations/{token}:accept` `{name?, password?}` | existing account must match invited email |
| P0-G3 | `POST /workspaces` (Idempotency-Key), `PATCH /workspaces/{id}/modules`, `POST /workspaces/{id}/members` | modules: `crm`, `sales`, `care` (KimKim keys) |
| P0-G8 | Third-party sign-in (Google, Microsoft, Apple), auto-linking by verified email | see [prod-ui-p0-sso.md](prod-ui-p0-sso.md) |
| P0-G9 | Self sign-up, email verification, `invitations` + `canCreateWorkspace` on `GET /workspaces` | see [prod-ui-p0-sso.md §3](prod-ui-p0-sso.md) |

Email delivery for resets/invitations depends on the mail provider decision (PO register) and is not claimed as working.

## 5. Figma (v1 — before, superseded)

File `iYc0gxmwtVWzvcwIHZOc1M`, page *SOTASYNC - TechFest PoC*, section **`420:28237` "13 — PRODUCTION UI · P0"**. All layers editable, bound to the *KK / Direction* variables (Light/Dark modes), font Be Vietnam Pro, no raster screenshots.

Local components (board `420:28238`): Text Field `420:28249`, State Banner `420:28259`, Switch `420:28264`, Workspace Option `420:28279`, Step `420:28292`; reused: Button `3:100`, Nav Item `3:127`, Status Badge `3:116`, Brand `400:22390`, Avatar `3:128`.

| Row | Frames |
|---|---|
| A — access | `421:28238` login/session expired · `421:28276` forgot · `421:28304` forgot neutral confirmation · `421:28329` reset errors · `421:28361` link expired · `421:28386` invitation new account |
| B — invite / workspace / onboarding | `423:28344` invitation expired · `423:28368` wrong account · `423:28393` workspace picker · `423:28429` no workspace · `423:28454` onboarding step 1 error · `423:28493` step 2 modules |
| C — variants | `423:28550` step 3 invite · `423:28597` login Dark · `423:28633` sign in EN · `423:28669` login mobile 390 · `423:28703` forgot EN Dark mobile · `423:28727` invalid link Dark |
| D — app shell | `424:28577` home + workspace menu · `424:28653` modules owner + confirm · `424:28729` modules read-only · `424:28800` 403 · `424:28845` 404 · `424:28895` module not enabled |
| E — responsive + states | `424:28942` modules tablet 834 Dark · `424:28989` modules mobile 390 · `424:29033` shared states kit · `424:29094` lead version conflict |

## 6. QA evidence (local, this branch)

| Check | Result |
|---|---|
| `npm run typecheck` | pass |
| Demo build: `qa/run-qa.mjs` | 63/63 |
| Demo build: `qa/verify-demo-runtime.mjs` | 10/10 |
| `api-mock` build: `qa/prod-ui-p0.mjs` (flows + Dark, EN, 390/834 px, no horizontal overflow, no untranslated VI in EN) | 23/23 |
| `api` build against local KimKim API + Postgres: `qa/e2e-lead-slice.mjs` | 13/13 |
| `api-mock` build with `VERCEL_ENV=production` | refused (expected) |

Not verified: real email delivery, real reset/invitation endpoints, Vercel preview runtime (blocked on infra decision Q2).

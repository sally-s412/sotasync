# Sprint BE-00 — Foundation (backlog, revision 2)

Status: **APPROVED to start** (PO 10/12/2026) for code preparation on isolated branches. Items marked ⛔ need a PO decision before they can finish. Estimate: 2 weeks.

Goal: a tested platform on **Vercel Staging + Neon**, built on the KimKim-ERP-API baseline, with the Demo untouched.

| # | Item | Acceptance criteria | Depends on |
|---|---|---|---|
| 00-1 | **Monorepo migration PR** (`apps/web`, `packages/domain|contracts|config`, `docs`, `qa`) | Separate PR; routes/UI identical; root Vercel config builds `apps/web`; build + typecheck + QA 63/63; Preview status green; rollback documented; **merge only with PO approval** | — |
| 00-2 | Import `apps/api` from KimKim-ERP-API (history kept via `git subtree`, attribution) | Tests pass unchanged in sotasync CI; Tùng's repo untouched | ⛔ Q1 |
| 00-3 | `packages/contracts` from KimKim-ERP OpenAPI files; generated TS types for web + api; contract lint and breaking-change diff in CI | Same Swagger as today | 00-1 |
| 00-4 | Spike S1: NestJS on Vercel Functions + Neon pooled | Cold start p95 ≤ 1.5 s, warm p95 ≤ 200 ms for `GET /me`; 50 concurrent requests without pool exhaustion; bundle < 150 MB; decision recorded in ADR-002 | Vercel/Neon staging accounts ⛔ Q2 (free tiers are enough for the spike) |
| 00-5 | Vercel entrypoint + `attachDatabasePool`; migrations in CI via `DIRECT_URL`; remove migrate-on-boot | Deploy from `main` to Staging; `/health` green | 00-2, 00-4 |
| 00-6 | **RLS** migration on all tenant tables; `app_rw` role; Prisma `forTenant` extension | Raw query without context → 0 rows; pooled-connection leak test passes | 00-2 |
| 00-7 | Roles/permissions in DB + seeded templates incl. Sales Manager; entitlement per tenant | Role edit audited; privilege-escalation tests | 00-2 |
| 00-8 | Cookie session + CSRF + strict CORS (feature-flagged; Bearer kept) | Cookie-mode tests on a same-site domain; CSRF reject tests | ⛔ Q3 for the real domain |
| 00-9 | Audit v2 (before/after diff, request id, IP/UA hash) | Every write in W1–W4 produces a diffed audit row | 00-2 |
| 00-10 | Outbox + Postgres jobs + cron dispatcher (ADR-007) | Retry/backoff/dead-letter tests; idempotent handlers | 00-5 |
| 00-11 | Rate limiting on writes (per tenant/actor) | 429 problem+json; test | 00-2 |
| 00-12 | FE API client (`apps/web/src/services/api`) from KimKim `src/api` patterns; `VITE_DATA_MODE`; session port | No mock fallback in api mode (test); Demo unchanged | 00-1 |
| 00-13 | CI: typecheck, lint, unit, integration (Postgres service), web build (mock + api), contract diff, Demo QA regression | Required checks on PRs | 00-1 |
| 00-14 | Docs: runbook (deploy, rollback, migrate, restore), threat model v1 | Reviewed | — |

Out of scope: new business modules, email provider, AI calls, Production deployment.

## First implementation PR plan (order)
1. **PR-A Monorepo migration** (00-1) — branch `claude/monorepo`, draft; no merge without PO approval. *Prepared now.*
2. **PR-B Contracts package + FE API client skeleton** (00-3, 00-12) — no runtime change for the Demo.
3. **PR-C apps/api import** (00-2) — after Q1.
4. **PR-D RLS + roles in DB + audit v2** (00-6, 00-7, 00-9) with tests.
5. **PR-E Vercel entry + CI migrations + Staging deploy** (00-4, 00-5) — after Q2.
6. **PR-F Jobs/outbox, rate limits, cookie/CSRF** (00-10, 00-11, 00-8).

## Revision 3 (Phase 02) — BE-00A / BE-00B / BE-00C with dependencies

Status: plan **REPORTED**; execution of B/C on real API code is **BLOCKED on Q1** (import). Items already done are marked with their PR.

| Stage | Items | Done so far | Blocked by |
|---|---|---|---|
| **BE-00 prep** (no approval needed) | 00-1 monorepo (PR #5), 00-3 contracts package + 00-12 FE adapters + first lead slice (PR #6), 00-13 CI (PR #6), spike S1 local (`spike-s1-results.md`) | ✅ PR #5, PR #6 (drafts) | PO review/merge |
| **BE-00A — Tenancy hardening** | 00-2 import; 00-6 RLS on all tenant tables + `app_rw` role + Prisma `forTenant`; pooled-connection leak test in CI; 00-5 migrations in CI via `DIRECT_URL`, remove migrate-on-boot | Pattern proven locally (S1 checks 3–8) | Q1 (import) |
| **BE-00B — Permissions** | 00-7 roles/permissions in DB + seeded templates (Owner, Sales Manager, Sales, Finance, Support, Viewer); entitlement per tenant; privilege-escalation tests; 00-9 audit v2 | — | BE-00A |
| **BE-00C — Auth & abuse** | Password reset + invitation tokens (needed by P0 UI); 00-8 cookie + CSRF (feature flag; Bearer kept); 00-11 write rate limits; idle session timeout; 00-10 outbox/jobs | P0 UI screens built against mock ports (PR P0 UI) | BE-00A; cookie mode needs Q3; jobs need Staging (Q2) |
| **S1-Vercel** | 00-4 cold/warm latency on Vercel `sin1` + Neon pooled | Local half done | Q2 |
| **Staging deploy** | 00-5 deploy from `main` to Staging, `/health`, E2E #6–#10 against Staging | — | Q1, Q2 |

Dependency order: `prep → A → B → C`; `S1-Vercel` and `Staging deploy` run as soon as Q2 is approved and can overlap with B/C.

First CRM slice after BE-00A: `first-crm-integration-contract.md` (FE side already implemented and tested against the local KimKim API, PR #6).

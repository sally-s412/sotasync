# Spike S1 — NestJS API + Postgres under transaction pooling (local results)

Status: **REPORTED — local evidence only.** The Vercel Functions and Neon half of S1 is **BLOCKED** until Staging accounts exist (Q2 in `po-decision-register.md`). These numbers are about the code and the pooling pattern, not about Vercel cold starts.
Date: 2026-12-10 · Baseline: `continuity243/KimKim-ERP-API` @ d8891df (read-only clone, nothing pushed) · Scripts: `spikes/s1/`.

## Setup
| Item | Value |
|---|---|
| Database | PostgreSQL 16 (local); KimKim targets 17. Migrations applied cleanly on 16 |
| Pooler | PgBouncer 1.22, `pool_mode = transaction` (the mode Neon's pooled endpoint uses), `max_prepared_statements = 200` |
| Runtime | Node 22 (KimKim `engines` asks for 24.x; Node 24 must be confirmed on Vercel Staging) |
| API | `npm ci && npm run build`, `node dist/main.js`, pg pool `max: 5` |

## Results
| # | Check | Result | Verdict |
|---|---|---|---|
| 1 | KimKim integration suite (`node:test`, 7 tests incl. tenant isolation, idempotency, concurrency) — direct connection | 7/7 pass | ✅ |
| 2 | Same suite through PgBouncer transaction mode | 7/7 pass | ✅ No prepared-statement or session-state breakage |
| 3 | **Anti-pattern:** session-level `SET app.tenant_id` on client 1, client 2 (no tenant) queries | client 2 sees **50 rows** of `org_a` | ❌ Leak — confirms session `SET` is forbidden with pooling |
| 4 | **Approved pattern:** `BEGIN; SELECT set_config('app.tenant_id', $1, true); …; COMMIT` — 20 clients × 25 interleaved transactions over **one** server connection | 500 transactions, **0 wrong**; unscoped query afterwards sees 0 rows | ✅ |
| 5 | Cross-tenant insert with tenant `org_b` writing `org_a` | Rejected by RLS `WITH CHECK` | ✅ |
| 6 | Prisma 7 + adapter-pg, batch `$transaction([set_config, query])`, 300 concurrent | **0 wrong** | ✅ Pattern for the `forTenant` extension |
| 7 | Prisma interactive transaction (KimKim write paths) | sees exactly its tenant's 50 rows | ✅ |
| 8 | Prisma bare query, no tenant context | 0 rows | ✅ Fail-closed |
| 9 | Cold-start proxy: process spawn → first `/health` 200 (includes DB connect) | p50 ≈ **500 ms** (direct 498 ms, via PgBouncer 502 ms) | ✅ well under the 1.5 s target; Vercel adds its own init time |
| 10 | Warm `GET /me` sequential (100 requests) | p50 ≈ 2 ms, p95 ≈ 3 ms | ✅ |
| 11 | Warm `GET /me` 50 concurrent | p95 ≈ 57–61 ms, no pool exhaustion (pool max 5) | ✅ |
| 12 | Production install size (`npm ci --omit=dev`) | **371 MB** — `prisma` CLI, `@prisma/studio`, `typescript` are pulled in by `dependencies` | ⚠ irrelevant on Vercel (see 13) but wasteful in Docker |
| 13 | Files a function would ship (`@vercel/nft` trace from `dist/main.js`) | **10.1 MB** (`@prisma/client` 4.6 MB is the largest) | ✅ far below the 250 MB unzipped limit |

## Conclusions
1. **RLS is compatible with Neon-style transaction pooling** provided the tenant is set with `set_config(..., true)` as the first statement of every transaction. This is the rule for BE-00A (RLS) and goes into the coding guidelines and a CI test (pooled-connection leak test = check 3 must fail, checks 4–8 must pass).
2. Prisma 7 needs no special build mode: the batch-transaction wrapper is enough for reads; writes already use interactive transactions.
3. Move `prisma` (CLI) to `devDependencies` and run migrations in CI with `DIRECT_URL` (removes migrate-on-boot; also fixes check 12).
4. Bundle size and warm latency are not risks. Remaining unknowns are **Vercel-specific**: real cold start with Fluid compute in `sin1`, `attachDatabasePool` behaviour on Neon, Node 24 runtime. They are measured in Staging after Q2.

## Not verified (needs Staging)
- Vercel cold start p95 ≤ 1.5 s, warm p95 ≤ 200 ms over the network from Vietnam.
- Neon pooled endpoint (PgBouncer version and `max_prepared_statements` on Neon's side).
- Function concurrency vs. Neon connection limits on the Free plan.

# Spike S1 — scripts (local evidence)

Results and interpretation: `docs/architecture/spike-s1-results.md`.

These scripts run **inside a checkout of KimKim-ERP-API** (they import its build output and its `pg` / `@prisma/*` dependencies). They were run against a local Postgres 16 and PgBouncer 1.22 in transaction mode (`pool_mode = transaction`, the alias used by S1b/S1c has `pool_size = 1`, which is the worst case for context leaks). No Vercel or Neon resource was used.

| Script | What it measures | Env |
|---|---|---|
| `setup.sql` | RLS fixture: table `spike_items`, forced RLS, policy on `app.tenant_id`, role `spike_app` | run as superuser |
| `spike-rls-pooling.mjs` | A: session `SET` leaks across pooled clients; B: `set_config(..., true)` inside a transaction never leaks; C: `WITH CHECK` blocks cross-tenant insert | `POOLED_URL` (as `spike_app`, via PgBouncer) |
| `spike-prisma-rls.mjs` | Same guarantees through Prisma 7 + `@prisma/adapter-pg` (batch and interactive transactions) | `POOLED_URL`; run after `npm run build` |
| `spike-coldstart.mjs` | Process spawn → first `/health` 200 (cold start proxy); warm `GET /me` sequential and 50 concurrent | API `.env` |
| `nft-trace.mjs` | Size of the files a Vercel Function would actually ship (`@vercel/nft` trace from `dist/main.js`) | `node nft-trace.mjs <api-dir>` |

Exit code is non-zero when an isolation expectation fails.

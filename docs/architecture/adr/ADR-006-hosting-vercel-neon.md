# ADR-006 — Hosting: Vercel-first + Neon

Status: **APPROVED direction (D10)**; provider plans and paid resources **REQUIRE PO APPROVAL** before provisioning. Facts verified from vercel.com / neon.com docs on 10/12/2026.

## Topology
| Environment | Web | API | Database | Secrets |
|---|---|---|---|---|
| Demo | **existing** Vercel project `sotasync` (unchanged; mock adapter, browser storage) | none | none | none |
| Staging | new Vercel project `sotasync-web-staging` (`apps/web`, `VITE_DATA_MODE=api`) | new Vercel project `sotasync-api-staging` (`apps/api`) | Neon project `sotasync-staging` (branch per PR optional) | Vercel env of the staging projects only |
| Production | new Vercel project `sotasync-web-prod` | new Vercel project `sotasync-api-prod` | Neon project `sotasync-prod` (separate project, not a branch) | Vercel env of the prod projects only; no shared secrets |

Separate Neon **projects** (not branches) for Staging and Production give separate credentials, compute and billing.

## Vercel Functions fit (NestJS)
| Concern | Fact | Implication |
|---|---|---|
| Deployment | NestJS zero-config, whole app = **one Vercel Function** on Fluid compute | Single entry, shared warm instances |
| Duration | Pro: 300 s default, up to 800 s | Fine for API; long jobs chunked (ADR-007) |
| Memory/CPU | 2 GB / 1 vCPU default, up to 4 GB / 2 vCPU (Pro) | Enough for scrypt hashing (64 MB maxmem) |
| Bundle | 250 MB limit | Prisma 7 without Rust engine keeps it small |
| Cold start | Not published; Fluid reuses instances | **Spike S1** measures p50/p95 |
| Persistent workers | Not available | No pg-boss / BullMQ worker; use cron + queues |
| Cron | 100 per project; Hobby once/day only | Staging/Prod on **Pro** for per-minute dispatch |

## Neon fit
| Concern | Fact | Implication |
|---|---|---|
| Pooling | PgBouncer **transaction mode**; `SET`/`RESET` and SQL `PREPARE` not supported; session state leaks across clients | RLS context only via `set_config(..., true)` inside a transaction (ADR-003). Protocol prepared statements OK |
| Migrations | Use the direct (unpooled) URL | `DIRECT_URL` used only by CI migrate step |
| Region | `aws-ap-southeast-1` Singapore | Same region as Vercel `sin1` functions |
| Backup/restore | Instant restore window: Free 6 h, Launch ≤ 7 days, Scale ≤ 30 days; snapshots $0.09/GB-month | Production needs Launch at minimum; Scale if 30-day restore / SLA / SOC 2 is required |
| Scale-to-zero | Free: after 5 min | First query after idle adds latency on Staging; acceptable |
| Env separation | Projects, roles, branches | One project per environment |
| Connections | Pool per function instance | `max` 3–5 per instance + `attachDatabasePool` from `@vercel/functions` to release idle clients before suspension |

## Browser auth across projects (ADR-004)
`*.vercel.app` is on the Public Suffix List, so `web-x.vercel.app` → `api-x.vercel.app` is **cross-site**: SameSite cookies are not sent and third-party cookies are blocked by Safari/Chrome. Therefore:
- **Production and Staging need a custom domain** with web and API on the same site, e.g. `app.<domain>` + `api.<domain>` (or the web project proxying `/api/*` to the API project with a rewrite, which makes the cookie first-party). → Domain is a PO decision (Q3).
- Until a domain exists, Staging uses Bearer tokens kept in the tab (current KimKim model) behind a feature flag; Production does not launch on Bearer-in-browser.

## Rollback
Vercel instant rollback to the previous deployment per project; Neon point-in-time restore within the plan window; migrations are expand/contract so the previous deployment runs against the new schema.

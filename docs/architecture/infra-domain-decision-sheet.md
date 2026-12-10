# Infrastructure, cost & domain decision sheet

Status: **REQUIRES PO APPROVAL** for every paid item. Nothing has been provisioned. Prices are list prices read on 10/12/2026 (detail and sources: `hosting-cost.md`); they are **estimates of monthly spend, not actual charges** — real charges are only known from the providers' invoices.

## 1. Environments and what each needs
| Environment | Purpose | Minimum | Can be free? |
|---|---|---|---|
| Local | Development, spikes | Node 22/24, Postgres 16/17 (Docker or native), optional PgBouncer | ✅ $0 (proved in spike S1) |
| Preview (per PR) | Review FE changes | Vercel preview deployments, mock mode | ✅ $0 on current plan |
| Staging | Real API + DB, E2E, PO review | Vercel project(s) for web + API, Neon project, protected access | ✅ Free tiers are enough to start (Neon Free, Vercel Hobby/current team); cron limited to daily on Hobby |
| Production | Customers | Vercel Pro (commercial use), Neon Launch (7-day restore), custom domain, error tracking, email provider | ❌ Paid |

## 2. Free development options (no approval needed beyond Q2)
- Neon **Free**: 0.5 GB, 100 CU-h/month, scale-to-zero, 6 h restore — enough for Staging data.
- Vercel: preview deployments with **Vercel Authentication** (included) keep Staging private without the paid password feature.
- Local Postgres + PgBouncer for anything performance/pooling related (already used).

## 3. Monthly estimates (not charges)
| Scenario | Items | Est. USD / month |
|---|---|---|
| A — Development (now) | Vercel Pro 1 seat (needed only if per-minute cron or commercial use), Neon Free | $0–20 |
| B — Pilot / initial commercial | Vercel Pro 2 seats, Neon Launch (Prod) + Free (Staging), Blob, Queues, error tracking | ≈ $65–120 (+ email provider, TBD) |
| C — Enterprise requirement | Neon Scale (30-day restore, SLA) | + $44–163 |

## 4. Domain requirement
**Why a custom domain is required for Staging and Production:** the approved auth design (ADR-004 rev 2) uses an HttpOnly session cookie with `SameSite=Lax` and CSRF checks. Browsers treat `*.vercel.app` as a public suffix, so `web.vercel.app` and `api.vercel.app` are *different sites*; a first-party cookie between them is impossible without `SameSite=None` third-party cookies, which browsers increasingly block and which weaken CSRF protection.

Recommended setup (once Q3 is approved):
- `app.<domain>` → web project; `/api/*` → rewrite to the API project (one site, first-party cookie, no CORS).
- `staging.app.<domain>` for Staging, protected by Vercel Authentication.
- Cost: domain registration only (≈ $10–40/year for a `.com`/`.vn`, registrar dependent — estimate).

**Secure alternatives until a domain exists (no insecure workaround):**
1. Staging keeps **Bearer tokens in `sessionStorage`** (KimKim's current transport, implemented in PR #6), behind Vercel Authentication, with strict CORS allow-list and short token expiry. Acceptable for Staging with synthetic data only.
2. Single Vercel project serving both web and `/api` (same origin on `*.vercel.app`) — valid for Staging, but still not for Production branding.
- **Not acceptable:** `SameSite=None` cookies across `vercel.app` subdomains, wildcard CORS with credentials, tokens in `localStorage` for Production, disabling CSRF.

## 5. Risks
| Risk | Mitigation |
|---|---|
| Hobby plan terms (non-commercial) | Use Pro for anything company-run (PO to confirm against Vercel terms) |
| Neon Free scale-to-zero cold start adds latency on first request | Acceptable in Staging; Launch in Production |
| Singapore hosting = cross-border transfer of Vietnamese personal data | Legal review (Q8); no real customer/student data before it |
| Cost drift from Function usage | Spend alerts on Vercel; monthly review |

## 6. Approvals needed
| # | Approval | Recommended answer |
|---|---|---|
| Q2 | Create free-tier Staging (Vercel project + Neon Free) | Yes |
| Q2b | Paid plans at pilot | Yes, when the first pilot is signed |
| Q3 | Domain name and owner (company account) | Register under the company, DNS managed by IT |
| Q6 | Email provider | After DPA/region review |

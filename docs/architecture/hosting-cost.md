# Hosting & database cost comparison (USD / month)

Prices from vercel.com and neon.com pricing docs, read 10/12/2026 (Neon pricing page updated 08/12/2026). Usage is estimated, not measured. **Nothing is provisioned. Paid plans need PO approval.**

## Unit prices used
| Item | Price |
|---|---|
| Vercel Pro | $20 per developer seat, includes $20 usage credit; viewer seats free |
| Vercel Functions (Singapore `sin1`) | Active CPU $0.160/h · provisioned memory $0.0133/GB-h · invocations $0.60/M |
| Vercel Hobby included | 4 h CPU, 360 GB-h, 1 M invocations, 100 GB transfer; cron once/day only |
| Vercel Queues (Beta) | $0.60 / M operations (Hobby includes 1 M) |
| Vercel Blob | 1 GB included, then $0.023/GB-month |
| Deployment password protection | $20 / project / month (optional; Vercel Authentication on previews is included) |
| Neon Free | 100 CU-h/project, 0.5 GB/project, 6 h restore |
| Neon Launch | $0.106/CU-h, $0.35/GB-month, ≤ 7 days restore; typical low workload ≈ $22 |
| Neon Scale | $0.222/CU-h, ≤ 30 days restore, SLA, SOC 2/HIPAA options; typical low workload ≈ $44, medium ≈ $163 |

## Scenario A — low-cost development (now → first pilot)
| Item | Choice | Est. |
|---|---|---|
| Demo | existing Vercel project (unchanged) | $0 (current plan) |
| Staging web + API | Vercel **Pro**, 1 developer seat (per-minute cron needed for jobs) | $20 |
| Staging DB | Neon Free (scale-to-zero) | $0 |
| Production | not created | $0 |
| Background | Postgres jobs + cron | $0 |
| Storage / logs | Blob < 1 GB; Vercel runtime logs; Sentry free tier | $0 |
| **Total** | | **≈ $20** |

Hobby could cost $0 but allows cron only once per day, and Vercel positions Hobby for personal/non-commercial use (to be confirmed by the PO against Vercel's terms), so Pro is recommended for anything company-run.

## Scenario B — initial commercial (pilot customers, Production live)
| Item | Choice | Est. |
|---|---|---|
| Vercel | Pro, 2 developer seats (Staging + Prod projects in one team) | $40 |
| Function usage (Prod) | ~2 M invocations, 25 h CPU, 300 GB-h → $1.2 + $4 + $4 ≈ $9, inside the $40 credit | $0–10 |
| Production DB | Neon **Launch**, low workload, 7-day restore | ≈ $22 |
| Staging DB | Neon Free (or Launch intermittent ≈ $15) | $0–15 |
| Queues | ≤ 2 M ops | ≈ $1 |
| Blob (attachments) | 20 GB | ≈ $0.5 |
| Error tracking / logs | Sentry Team or log drain — **price to confirm** | $0–30 |
| Transactional email provider | to choose in BE-02b — **price to confirm** | TBD |
| **Total (excl. email)** | | **≈ $65–120** |

Upgrade trigger to Neon **Scale** (≈ $44–163): an enterprise customer needs 30-day restore, an uptime SLA or SOC 2 evidence.

## Render comparison (current KimKim staging)
KimKim-ERP-API staging runs on Render **free** (spins down when idle) with Neon. Not the default per D10; listed only so the PO knows that environment exists and will be retired once Vercel Staging passes.

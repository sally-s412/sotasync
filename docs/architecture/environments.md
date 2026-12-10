# Environments (rev 2 — Vercel-first, ADR-006)

| | Demo | Staging | Production |
|---|---|---|---|
| URL | https://sotasync.vercel.app (unchanged) | Vercel projects `sotasync-web-staging` + `sotasync-api-staging` (custom `staging` subdomain when domain exists) | `app.<domain>` + `api.<domain>` (domain pending, Q3) |
| Hosting | existing Vercel project | Vercel (Pro) + Neon project `sotasync-staging` | Vercel (Pro) + Neon project `sotasync-prod` (Launch or Scale) |
| Web build | `VITE_DATA_MODE=mock` (default) | `VITE_DATA_MODE=api`, `VITE_API_BASE=<staging api>` | `api`, prod API |
| Data | Browser store, seeded fixtures, reset button | Neon staging, synthetic seed, resettable | Neon prod, real tenants, point-in-time restore |
| Auth | Demo role picker (no credentials) | Real auth, test accounts | Real auth |
| Side effects | None (no email, payment, integration) | Email only to allowlisted test recipients; sandbox providers | Real providers after PO approval |
| AI | Labelled simulated assistant UI | Tùng's Staging AI service | Tùng's Production AI service |
| Deploy | Vercel on merge to `main` (as today) | Auto on merge to `main` after CI | Manual promotion of a Staging-verified build, **PO approval required** |
| Migrations | n/a | CI step with `DIRECT_URL` before deploy (not on function boot) | Reviewed; CI release step after Staging run + Neon restore point |
| Secrets | none | Vercel env of staging projects only | Vercel env of prod projects only; never shared with Staging |

Rules
- The three environments never share a database, secret or provider account.
- The Demo Vercel project keeps its current settings; Staging/Production web use separate Vercel projects (or separate environments) so a Staging change can't alter the Demo.
- Destructive migrations, environment deletion and Production releases require explicit PO approval.

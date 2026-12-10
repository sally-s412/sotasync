# Environments (proposed)

| | Demo | Staging | Production |
|---|---|---|---|
| URL | https://sotasync.vercel.app (unchanged) | TBD (e.g. `staging.<domain>` / Vercel + API host) | TBD (domain pending) |
| Web build | `VITE_DATA_MODE=mock` (default) | `VITE_DATA_MODE=api`, `VITE_API_BASE=<staging api>` | `api`, prod API |
| Data | Browser store, seeded fixtures, reset button | Dedicated Postgres, synthetic seed, resettable | Dedicated Postgres, real tenants, PITR backups |
| Auth | Demo role picker (no credentials) | Real auth, test accounts | Real auth |
| Side effects | None (no email, payment, integration) | Email only to allowlisted test recipients; sandbox providers | Real providers after PO approval |
| AI | Labelled simulated assistant UI | Tùng's Staging AI service | Tùng's Production AI service |
| Deploy | Vercel on merge to `main` (as today) | Auto on merge to `main` after CI | Manual promotion of a Staging-verified build, **PO approval required** |
| Migrations | n/a | Auto on deploy | Reviewed, run in a release step after Staging run + backup |
| Secrets | none | Host secret store, staging-only | Host secret store, prod-only; never shared with Staging |

Rules
- The three environments never share a database, secret or provider account.
- The Demo Vercel project keeps its current settings; Staging/Production web use separate Vercel projects (or separate environments) so a Staging change can't alter the Demo.
- Destructive migrations, environment deletion and Production releases require explicit PO approval.

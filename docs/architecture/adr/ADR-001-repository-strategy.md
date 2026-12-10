# ADR-001 — Repository strategy

Status: **CONDITIONALLY APPROVED** (PO 10/12/2026), revision 2.

## Revision 2 (PO decision 10/12)
- Monorepo layout approved: `apps/web`, `apps/api`, `packages/domain`, `packages/contracts`, `packages/config`, `docs`, `qa`.
- Migration ships as a **separate PR** and is merged only after: routes/UI unchanged, Demo Vercel config preserved, build + typecheck + QA regression pass, Vercel Preview verified, rollback documented, PO approval.
- `apps/api` baseline = import of `continuity243/KimKim-ERP-API` with history (see backend-reuse-assessment.md), **only after PO + Tùng agree**; Tùng's repository is never modified. `packages/contracts` = OpenAPI files from `sally-s412/KimKim-ERP/contracts/openapi`.
- The frontend stays in `sotasync`; it is not moved to Tùng's repository.

## Context
- `sally-s412/sotasync` is the canonical FE (single Vite app at repo root, deployed by Vercel as the Demo).
- No backend in this repo; `KimKim-ERP` holds earlier backend work but is not accessible yet and must not be modified.
- FE and API must share domain types, validation schemas and API contracts.
- Tùng's AI service is a separately owned system with its own release cadence and likely a different runtime (e.g. Python).

## Options
| | A. Monorepo in `sotasync` | B. Separate backend repo |
|---|---|---|
| Shared contracts | Direct workspace import, one PR changes FE+API+contract atomically | Published package or codegen from OpenAPI; version skew possible |
| Deployment independence | Kept: Vercel builds `apps/web`, API image built from `apps/api`; path-filtered CI | Natural |
| CI/CD complexity | One pipeline with path filters | Two pipelines + contract publishing |
| Existing assets | KimKim-ERP code can be imported into `apps/api` after review | KimKim-ERP could become the backend repo, but it is labelled as a prototype not to overwrite the current app |
| Collaboration | One place for FE/BE engineers; Tùng integrates via contract | Clear ownership split but more coordination |
| Risk to Demo | Moving FE into `apps/web` touches the Vercel build → mitigated (below) | None |

## Decision (proposed)
**Option A** — npm workspaces monorepo in `sally-s412/sotasync`:
```
apps/web            existing React FE (moved, no code changes)
apps/api            NestJS modular monolith
packages/domain     entity types + pure rules (from src/domain)
packages/contracts  zod request/response schemas → OpenAPI 3.1, error model
packages/config     tsconfig/eslint presets, env schema
```
Tùng's AI service remains **its own repo/deployable**, integrated through `packages/contracts/ai` (published as OpenAPI) — see `ai-integration-contract.md`.

## Demo safety for the move
- The move is a separate PR, done only after approval, with a root `vercel.json` that builds `apps/web` (`buildCommand: npm run build -w apps/web`, `outputDirectory: apps/web/dist`) so the Vercel project settings need no change.
- Verified on a Vercel preview deployment (bundle served, 63/63 QA on preview) before merge.
- Rollback = revert the PR.

## Consequences
- Contract changes are reviewed with both sides in one diff.
- Need workspace-aware tooling (npm workspaces; Turborepo optional later).
- If KimKim-ERP turns out to be a substantial, sound backend, this ADR is revisited (it might become `apps/api` via import with history).

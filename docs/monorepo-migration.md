# Monorepo migration — verification and rollback

Branch `claude/monorepo` · ADR-001 (conditionally approved). **Merge requires PO approval.**

## What moved
| Before | After |
|---|---|
| `index.html`, `public/`, `src/`, `vite.config.ts`, `tsconfig.json` | `apps/web/…` (unchanged content) |
| `src/domain/types.ts`, `src/domain/rules.ts` | `packages/domain/src/…`; `apps/web/src/domain/{types,rules}.ts` re-export them, so no import path changed |
| — | `packages/config` (shared tsconfig), `packages/contracts` (placeholder for PR-B) |
| `package.json` | root = npm workspaces; `apps/web/package.json` holds the web dependencies |
| `vercel.json` | same rewrites; `installCommand: npm ci`, `buildCommand: npm run build`, `outputDirectory: apps/web/dist` |

No route, component, style, copy or data change.

## Verification
| Check | Result |
|---|---|
| `npm run typecheck` (web + domain) | pass |
| `npm run build` | pass (same Vite chunk-size warning as `main`) |
| QA `node qa/run-qa.mjs` against `apps/web` preview | **63/63** |
| Deep link `/crm/leads` and `/brand/*` on preview | 200 |
| Vercel Preview for this PR | see the PR's Vercel status check (the preview URL is behind Vercel Authentication) |

The Vercel project keeps its settings: root directory = repository root, framework Vite. Everything else comes from `vercel.json` in the repo, so the Demo project needs no dashboard change.

## Rollback
1. **Before merge:** close the PR. Nothing else changes.
2. **After merge, if Production Demo misbehaves:** in Vercel → project `sotasync` → Deployments, promote the last deployment built from the previous `main` commit (Instant Rollback, about 1 minute). Then revert the merge commit on `main` (`git revert -m 1 <merge sha>`) so the next deploy is also correct.
3. No data migration is involved; the Demo's browser storage key (`ss-db-v3`) is unchanged.

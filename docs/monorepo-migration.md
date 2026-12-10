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

## Verification (re-run 10/12/2026 against `main` f0b4518)
| Check | Result | Evidence |
|---|---|---|
| Merge with latest `main` | clean (branch is 0 commits behind) | `git merge-tree` |
| Conflicts with PR #4 | none (PR #4 only adds `docs/architecture/**`) | `git merge-tree claude/monorepo claude/be-architecture` |
| Diff review | 122 files: 110 pure renames (100% similarity), 1 config rename (`tsconfig.json` → `packages/config/tsconfig.base.json` + `apps/web/tsconfig.json` extends it), 2 re-export shims, package/workspace files, `vercel.json` (install command + output dir), README, this doc | `git diff -M --summary` |
| Clean install as on Vercel (`npm ci` from the lockfile) | pass | fresh worktree |
| `npm run typecheck` | pass | |
| `npm run build` | pass | |
| **Build output vs `main`** | **byte-identical**: same 95 files and sizes, identical `index.html`, identical JS bundle (`index-fpYI06gn.js`), identical CSS | `cmp` |
| QA suite `qa/run-qa.mjs` | **63/63** on PR build; 63/63 on `main` build | |
| Runtime checks `qa/verify-demo-runtime.mjs` (new) | **10/10** on PR build and 10/10 on `main`: hard-reload deep links (5 routes), static asset served as file, unknown route → not-found page, role switching + persistence of active demo user across reload, payment mutation persists across reload, Demo data reset restores seed | |
| Screenshot parity (13 QA screenshots, main vs PR) | 11 byte-identical; `mobile_app` 0 differing pixels (PNG encoding only); `ai-queued` 87 pixels in the bottom toast/time band (non-deterministic toast timing — the bundles are identical) | pixel diff |
| Vercel Preview build for e1c4ef9 | `success` | GitHub commit status |
| Vercel Preview runtime | **not verified** — the preview URL is protected by Vercel Authentication and no Vercel credential is available to this session. Covered instead by the byte-identical output + same `rewrites` | — |

The Vercel project keeps its settings: root directory = repository root, framework Vite. Install, build and output come from `vercel.json`, so the Demo project needs no dashboard change. **Check before merge:** if the Vercel dashboard has an *Output Directory* or *Build Command* override, it wins over `vercel.json` and must be cleared or set to `apps/web/dist` / `npm run build`.

## Rollback
1. **Before merge:** close the PR. Nothing else changes.
2. **After merge, if Production Demo misbehaves:** in Vercel → project `sotasync` → Deployments, promote the last deployment built from the previous `main` commit (Instant Rollback, about 1 minute). Then revert the merge commit on `main` (`git revert -m 1 <merge sha>`) so the next deploy is also correct.
3. No data migration is involved; the Demo's browser storage key (`ss-db-v3`) is unchanged.

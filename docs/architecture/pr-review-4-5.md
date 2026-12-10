# Review — PR #4 (architecture docs) and PR #5 (monorepo migration)

Date: 2026-12-10 · Reviewer: Full-stack Product Engineering Lead · Base: `main` @ f0b4518 (Production = https://sotasync.vercel.app)

## Recommendation
| PR | Recommendation | Conditions |
|---|---|---|
| **#5 Monorepo migration** | **MERGE READY** | PO approval; before merging, confirm the Vercel project has **no dashboard override** for Build Command / Output Directory / Install Command (an override beats `vercel.json` and would publish the wrong folder). After merge, run `qa/verify-demo-runtime.mjs` against Production. |
| **#4 Architecture docs** | **MERGE READY after PO review** (docs only, no runtime effect) | Statuses below are accurate; open items are labelled OPEN / REQUIRES PO APPROVAL, none is presented as approved |
| #6 Contracts + adapters + lead slice | Not part of this review; draft, stacked on #5 | Review after #5 merges |

## Evidence — PR #5
| Check | Result |
|---|---|
| Behind `main` | 0 commits; `git merge-tree` with main: clean; #4 + #5 together: no conflict |
| Diff | 122 files: 110 pure renames, tsconfig moved to `packages/config`, workspace package files, `vercel.json`, docs |
| Fresh `npm ci` + typecheck + build | pass |
| Build output vs `main` | **byte-identical**: same 95 files and sizes, identical `index.html`, JS `index-fpYI06gn.js`, CSS |
| QA suite `qa/run-qa.mjs` | 63/63 on #5 and on main |
| Runtime checks `qa/verify-demo-runtime.mjs` | 10/10 on #5 and on main (deep-link reloads ×5, static asset, unknown route, role switch persists, payment persists, demo reset) |
| Screenshots | 11 identical; `mobile_app` 0 px diff; `ai-queued` 87 px in the toast band (timing, non-deterministic) |
| Vercel commit status (e1c4ef9) | success |
| Vercel Preview runtime | **NOT VERIFIED** — preview is behind Vercel Authentication and no Vercel credential is available to this session. Build success ≠ runtime correctness; local runtime evidence above stands in until the PO opens the preview or Production is re-checked after merge. |
| Rollback | revert the merge commit; Vercel redeploys the previous layout (documented in `docs/monorepo-migration.md`) |

## Evidence — PR #4 status labels
| Document | Label in PR | Correct? |
|---|---|---|
| ADR-001 repository strategy | CONDITIONALLY APPROVED | ✅ (import depends on Q1) |
| ADR-002 backend stack | CONDITIONALLY APPROVED (spike S1) | ✅ local S1 done; Vercel half blocked on Q2 |
| ADR-003/004/005 | APPROVED | ✅ per PO 10/12 |
| ADR-006 hosting | APPROVED direction; paid plans REQUIRE PO APPROVAL | ✅ |
| ADR-007 background work | PROPOSED | ✅ |
| Quote workflow | model APPROVED; evidence policy REQUIRES PO APPROVAL (Q5) | ✅ |
| SLA policy | proposal | ✅ |
| Education privacy | REQUIRES PO APPROVAL + legal review | ✅ |
| SRS v1.4 amendment | REQUIRES PO APPROVAL | ✅ |
| Phase 02 additions (this revision) | compatibility matrix, spike results, gap matrix, decision register, infra sheet: all REPORTED / OPEN | ✅ |

## Residual risks
1. Vercel dashboard overrides (above) — only the PO can check the project settings.
2. Preview runtime not observed directly.
3. `ai-queued` screenshot toast timing — cosmetic, pre-existing.

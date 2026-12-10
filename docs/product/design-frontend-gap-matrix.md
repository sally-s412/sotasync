# Design ↔ Frontend gap matrix (Production)

Status: **REPORTED** · 2026-12-10 · Sources: SRS v1.4 (modules, §23 Figma references), Figma file `iYc0gxmwtVWzvcwIHZOc1M`, routes in `apps/web/src/App.tsx` + `qa/run-qa.mjs`, `docs/coverage-matrix.md`, KimKim-ERP-API endpoints (`backend-reuse-assessment.md`), Production workflows (`quote-workflow.md`, `sla-policy-proposal.md`).

**Classes:** **1** complete and reusable as is · **2** exists, needs refinement for Production (real API, states, permissions) · **3** missing and required · **4** deferred beyond MVP.
**Design completeness:** Figma = dedicated frame exists · PoC = covered by PoC frame set `210:5213` only · None.
**FE completeness:** Demo = works on the browser store (`useDb`) · API = works against the real API adapter · None.

Every Production screen must also show: loading, empty, error (retry), 403, 404, 409/412 conflict, offline/timeout, and must support Light/Dark, VI/EN, 1440/834/390 px.

## A. Platform & access (P0)
| # | Screen | Route | Figma | Design | FE | Backend / API | States & variants | Class | Pri | Acceptance criteria (testable) |
|---|---|---|---|---|---|---|---|---|---|---|
| A1 | Login | `/login` (api mode) | — | None | API (PR #6) | `POST auth/login` ✅ | invalid creds, rate-limited (429), expired-session banner, loading | 2 | P0 | Wrong password shows inline error without revealing which field; 429 shows retry-after; `?expired=1` shows banner; successful login → workspace picker or `next` |
| A2 | Forgot password | `/forgot-password` | — | None | None | reset request endpoint ✘ (BE-00C) | sent (always neutral), rate-limited, validation | 3 | P0 | Same confirmation text for known and unknown emails; email field validated; never states "email sent" as fact — "if an account exists…" |
| A3 | Reset password | `/reset-password?token=` | — | None | None | reset confirm ✘ | invalid/expired token, weak password, success | 3 | P0 | Expired token → clear message + link to request again; policy shown (≥ 10 chars); success → login |
| A4 | Invitation acceptance | `/invite/:token` | — | None | None | invitation ✘ (members endpoint exists ✅) | new account vs existing account, expired, already used, wrong account signed in | 3 | P0 | Shows workspace + inviter + role before accepting; expired/used tokens cannot be accepted; accept → lands in that workspace |
| A5 | Organization onboarding | `/onboarding` | — | None | None | `POST workspaces` ✅, `PATCH …/modules` ✅ | step 1 organization, step 2 modules, step 3 invite team (skippable); validation; duplicate submit guard | 3 | P0 | Cannot finish without org name; module selection persisted; refresh mid-flow keeps step; double-click creates one workspace |
| A6 | Workspace switching | `/workspaces` + switcher in shell | — | None | API (PR #6, picker only) | `GET workspaces`, `POST …/select` ✅ | 0 / 1 / many workspaces, disabled membership, current marker | 2 | P0 | Switching keeps the user on a valid route; disabled memberships are not selectable; 0 workspaces → onboarding |
| A7 | Module entitlements | `/app/admin/modules` + gated nav | 409:29625 (admin org) | PoC-level | Demo (role guard) | `PATCH workspaces/{id}/modules` ✅, `GET me` ✅ | enabled/disabled per module, owner-only edit, nav hides disabled modules, direct URL → "module not enabled" | 3 | P0 | Disabled module disappears from nav and its routes show the not-enabled page; only Owner can toggle; change is audited |
| A8 | Session expired | overlay / `/login?expired=1` | — | None | API (redirect only) | 401 from any call | expired while idle, while submitting (keep draft), multiple tabs | 2 | P0 | Any 401 → session cleared + login with return path; unsaved form content is not silently lost (warning) |
| A9 | 403 Forbidden | in-shell page | — | None | Demo ("chưa có quyền" inline) | 403 problem+json | page-level, action-level (button hidden), API-level (toast) | 2 | P0 | Direct URL without permission shows 403 page with way back; never shows data |
| A10 | 404 Not found | `*` and in-shell | — | Figma (public NotFound) | Demo + API | 404 | public vs in-app, deleted record, cross-tenant id | 2 | P0 | Cross-tenant id shows the same 404 as a missing id (no existence leak) |
| A11 | Reusable states: Loading / Error / Empty / Conflict | component kit | — | None (ad hoc in Demo) | Partial (`Empty`, `skel`) | problem+json kinds | skeleton, inline error + retry, empty with CTA, 409/412 conflict with reload/keep-mine, outcome-unknown | 3 | P0 | One component per state used by every API screen; conflict banner offers reload; outcome-unknown never claims success |

## B. CRM (P0/P1)
| # | Screen | Route | Figma | Design | FE | Backend | Class | Pri | Acceptance criteria |
|---|---|---|---|---|---|---|---|---|---|
| B1 | Leads list + detail | `/app/crm/leads`, `/:id` | 210:5213 | PoC | Demo + API (PR #6) | ✅ | 2 | P0 | E2E #1, #7, #8, #9 pass on Staging; gaps G1–G8 resolved or hidden |
| B2 | Opportunities board/list | `/app/crm/opportunities` | 210:5213 | PoC | Demo | ✅ | 2 | P0 | Stage change persists, 412 on concurrent edit |
| B3 | Accounts + Customer 360 | `/app/crm/accounts/:id` | 210:5213 | PoC | Demo | ✅ (+timeline) | 2 | P0 | Timeline from API, paging |
| B4 | Contacts, activities, calendar, reports | `/app/crm/*` | 406:26404 … 406:28582 | Figma | Demo | ✅ (reports ✘) | 2 | P1 | Reports from read models |
| B5 | Real-data interaction states (all CRM lists) | — | — | None | Partial | — | 3 | P1 | Paging, server sort/filter, empty search, stale data refresh |

## C. ERP Lite & Care (P0/P1)
| # | Screen | Route | Figma | Design | FE | Backend | Class | Pri | Acceptance criteria |
|---|---|---|---|---|---|---|---|---|---|
| C1 | Quotes list/builder/detail | `/app/erp/quotes*` | 210:5213 (B05) | PoC | Demo | ✅ | 2 | P0 | Buttons from `allowedActions` only |
| C2 | Quote approvals | `/app/erp/approvals*` | 407:27273 / 407:27773 | Figma | Demo | ✅ | 2 | P0 | Self-approval impossible in UI and API |
| C3 | **Quotation approval history** | tab on quote detail | — | None | Partial (Demo history list) | audit events ✅ (needs endpoint) | 3 | P1 | Every submit/approve/request-changes/reject shows actor, time, reason; immutable |
| C4 | **Customer acceptance evidence & verification** | quote detail → acceptance panel | — | None | Partial (Demo acceptance) | ✘ (Q5) | 3 | P1 | Recording without evidence blocked; recorder cannot verify; reject evidence with reason; history kept |
| C5 | **Sales Order prerequisites** | quote detail → create order | — | None | None | partial (contract rule) | 3 | P1 | Checklist shows accepted ✓ / verified ✓ / contract (per Q4) ✓; disabled button states the missing step |
| C6 | Sales orders + milestones | `/app/erp/orders*` | 210:5213 | PoC | Demo | ✅ read | 2 | P0 | |
| C7 | Receivables + payments | `/app/erp/receivables*`, `/payments` | 210:5213 (B15a/b/c) / 407:28289 | PoC/Figma | Demo | ✅ partial | 2 | P0 | Partial payment balance correct |
| C8 | **Payment void / reversal** | receivable detail | — | None | None | ✘ (D6) | 3 | P1 | Reversal requires reason + permission; original row stays; balance restored; shown as negative entry |
| C9 | Tickets with SLA | `/app/erp/tickets*` | 210:5213 | PoC | Demo | ✅ (fixed SLA) | 2 | P1 | SLA from tenant policy |
| C10 | **Customer Care SLA settings** | `/app/admin/sla` | — | None | None | ✘ (D7) | 3 | P2 | Per-priority targets, business hours, pause rules; validation |

## D. Mail, Integration, AI (P2)
| # | Screen | Route | Figma | Design | FE | Backend | Class | Pri | Acceptance criteria |
|---|---|---|---|---|---|---|---|---|---|
| D1 | Compose → review → verify → queue | `/app/ai/compose*` | 210:5213 (A04) | PoC | Demo | ✘ | 2 | P0 (Demo) / P2 (Prod) | Never shows "sent" without provider confirmation |
| D2 | **Mail automation & delivery tracking** | `/app/ai/outbox` + message detail | 210:5213 | PoC | Demo (queue only) | ✘ (Q6) | 3 | P2 | Per-recipient status timeline: queued → accepted by provider → delivered/bounced/complained; suppression shown |
| D3 | **API keys & webhooks** | `/app/admin/integrations` | 409:31826 | Figma (overview) | Demo (overview) | ✘ | 3 | P2 | Key shown once at creation; scopes; revoke; webhook signing secret rotation; delivery log with retry |
| D4 | **AI execution UX** | `/app/ai/history`, run panel | 210:5213 | PoC | Demo | ✘ (Tùng) | 3 | P2 | Run states queued/running/succeeded/failed/cancelled; human approval required for sensitive tools |

## E. Other modules
| # | Area | Class | Note |
|---|---|---|---|
| E1 | Dashboards (4) — 407:28828 … 407:30441 | 2 | Needs read-model endpoints (BE-03) |
| E2 | HRM Lite — 408:27159 … 408:29695 | 2 | BE-04 |
| E3 | Education (E01–E07, 409:27603 …) | 2 / blocked | BE-05 after privacy approval (Q8) |
| E4 | Landing + Demo entry | 1 | Keep as is; Demo role picker stays isolated from real auth |
| E5 | MFA, SSO, customer portal acceptance, billing/plans | 4 | Beyond MVP |

## Summary
| Class | Count | Rows |
|---|---|---|
| 1 Complete, reusable | 1 | E4 |
| 2 Exists, needs refinement | 18 | A1, A6, A8–A10, B1–B4, C1, C2, C6, C7, C9, D1, E1–E3 |
| 3 Missing, required | 15 | A2–A5, A7, A11, B5, C3–C5, C8, C10, D2–D4 |
| 4 Deferred | 1 group | E5 |

P0 class-3 items (A2–A5, A7, A11) are the first Production UI PR; P1 (B5, C3–C5, C8) the second; P2 (C10, D2–D4) the third. Backlog detail: `figma-fe-p0-backlog.md`.

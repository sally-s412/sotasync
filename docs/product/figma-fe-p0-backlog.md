# Figma + FE backlog — Production UI (P0 → P2)

Status: **REPORTED**. Source: `design-frontend-gap-matrix.md`. Each item is delivered as Figma frames (file `iYc0gxmwtVWzvcwIHZOc1M`, new section "13 — PRODUCTION UI") **and** FE in `apps/web/src/api-app` on mock ports until the API exists. Items are only marked DONE with a Figma node id, a PR link and QA evidence.

Rules for every item: reuse kit components (`Btn`, `Card`, `DataTable`, `FormDrawer`, `Empty`, `toast`, `confirmDialog`) and tokens; Light/Dark; VI/EN; 1440/834/390 px; no data or success claims that the backend has not confirmed; Demo routes untouched.

## PR "Production UI P0" (stacked on PR #6)
| # | Item | FE deliverable | Figma deliverable | Mock port | QA evidence |
|---|---|---|---|---|---|
| P0-1 | State kit: `PageState` loading / error+retry / empty / 403 / 404 / not-enabled, `ConflictBanner` (409/412), outcome-unknown notice | `api-app/states.tsx` used by all API screens | "States" frame set (Light + Dark) | — | Playwright: each state rendered via mock error injection |
| P0-2 | Login (refine) + session expired | `/login`, `?expired=1`, 401 handling | Login Light/Dark, mobile | `SessionPort` | invalid creds, expired banner, redirect back |
| P0-3 | Forgot password + reset password | `/forgot-password`, `/reset-password` | 2 frames + states | `AuthRecoveryPort` | neutral confirmation, expired token, weak password |
| P0-4 | Invitation acceptance | `/invite/:token` | 1 frame + expired/used variants | `InvitationPort` | valid, expired, used |
| P0-5 | Organization onboarding (3 steps) | `/onboarding` | 3 step frames | `SessionPort.createWorkspace`, `ModulesPort` | step persistence, single create on double click |
| P0-6 | Workspace switcher in shell + picker refine | shell menu, `/workspaces` | switcher dropdown | `SessionPort` | switch keeps valid route |
| P0-7 | Module entitlements admin + gated nav | `/app/admin/modules`, nav filtering, not-enabled page | admin frame | `ModulesPort` | disabled module hidden + direct URL blocked; non-owner read-only |
| P0-8 | VI/EN for api-app | `i18n` dictionary reuse | EN variants of key frames | — | EN screenshot set |

## PR "Production UI P1"
| # | Item | Notes |
|---|---|---|
| P1-1 | Quotation approval history tab | timeline of approval events (actor, time, reason) |
| P1-2 | Acceptance evidence & verification panel | record with evidence type + file/ref; verify/reject by another user (Q5 proposal, labelled pending PO decision in docs only, not in UI) |
| P1-3 | Sales Order prerequisites checklist | accepted / verified / contract per Q4 setting |
| P1-4 | Payment void/reversal | reason + confirmation; negative entry; original kept |
| P1-5 | CRM/ERP real-data interaction states | paging, server filters, empty search, stale refresh |

## PR "Production UI P2"
| # | Item | Notes |
|---|---|---|
| P2-1 | Customer Care SLA settings | per priority targets, business hours, pause rules |
| P2-2 | Mail delivery tracking | per-recipient status timeline, suppression |
| P2-3 | API keys & webhooks | create (shown once), scopes, revoke, webhook endpoints, delivery log |
| P2-4 | AI execution UX | run states, approvals for sensitive tool calls (mock `AiRunsPort`; engine is Tùng's) |

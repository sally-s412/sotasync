# Production UI — P0 v2 redesign (brand-led access & guided onboarding)

Status: **implemented on branch `claude/prod-ui-p0` (PR #7) and designed in Figma. Awaiting PO review; not approved, merged or deployed.**
This replaces the v1 visuals in [prod-ui-p0.md](prod-ui-p0.md). Routes, data modes, business logic, security behaviour and backend contracts are unchanged; §1–4 of that document still apply.

## 1. What changed (v1 → v2)

| Area | v1 (rejected as too form-driven) | v2 |
|---|---|---|
| Layout | Centered card on a plain canvas | Desktop: brand column (46%) with product story + original product preview, task column 420/540 px. Tablet: brand band with an overlapping task card. Mobile: purpose-built single column, 4 px brand line, compact logo bar |
| Brand storytelling | none | Per-flow story (sign-in, recovery, invitation, workspace, onboarding rail): eyebrow, headline, body, 3 factual points. No testimonials, customer logos, metrics or certifications |
| Product visual | none | Coded (not raster) CRM pipeline → quotation approval → sales order preview; recovery steps; workspace stack. Synthetic names only |
| Motion | none | Rise/fade on enter, gentle float on preview cards, spinner on submit; all disabled under `prefers-reduced-motion` |
| Login | Email + password | Work-email field, password show/hide (`aria-pressed`), busy state, inline security note, session-expired / reset-success / error notices |
| Forgot / reset | Plain forms | Neutral confirmation (no account enumeration), strength meter, expired/invalid link states with a direct "Request a new link" |
| Invitation | Text summary | Organization card (monogram, inviter, workspace, role, email), plain-language role explanation, wrong-account state with sign-out-and-switch |
| Workspace | Radio-like list | Cards with monogram, role and "current" badges, per-card loading, "Create a new workspace" tile, purposeful empty state |
| Onboarding | 3 bare steps | Progress rail + live workspace preview; module cards (CRM, Sales, Customer care) with value statement, 3 use cases and selected state; invite step with role help, confirmation, list, skip; new **welcome/completion** step with summary and "Enter SotaSync" CTA |

Copy fixes found while matching Figma ↔ FE: preview amounts are now localized in EN (`₫45M`), and the invitation count is pluralised in EN (`1 invitation sent` / `2 invitations sent`).

## 2. Figma

File `iYc0gxmwtVWzvcwIHZOc1M`, page *SOTASYNC - TechFest PoC*.

- **After:** section [`433:28863` "14 — PRODUCTION UI · P0 v2 · REDESIGN"](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=433-28863) — 120 matrix frames + 24 shared-state frames + component board + read-me note.
- **Before:** section [`420:28237` "13 — PRODUCTION UI · P0 v1 · BEFORE (superseded)"](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=420-28237), kept unchanged for comparison.

Components (board [`433:28864`](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=433-28864)), all Auto Layout, colours bound to the *KK / Direction* variables (Light `21:0` / Dark `34:0`), font Be Vietnam Pro:

| Component | Node | Variants / properties | FE counterpart |
|---|---|---|---|
| P0 / Field | `433:28906` | State Default/Focus/Error × Type Text/Password; Label, Value, Message | `TextField`, `PasswordField` |
| P0 / Button | `433:28913` | Kind Primary/Secondary/Ghost; Label | `SubmitBtn`, `.ax-btn` |
| P0 / Notice | `433:28939` | Tone Info/Warning/Success/Danger; Title, Body | `Notice` |
| P0 / Org Card | `433:28940` | Initial, Kicker, Name, Role, Email | `.ax-org` |
| P0 / Workspace Card | `433:28970` | Current Yes/No | `.ax-ws-card` |
| P0 / Module Card | `433:29010` | Selected Yes/No; Title, Value, Use 1–3, Icon (swap) | `label.ax-mod` |
| P0 / Rail Step | `433:29030` | State Done/Current/Todo | `ol.ax-vsteps` |
| P0 / Prefs | `433:29047` | Theme Light/Dark × On Canvas/Brand; Language | `PrefsToggles` |
| P0 / Brand Panel | `436:29297` | Layout Desktop/Tablet × Theme × Content Story/Rail; story text props; Preview (swap) | `BrandPanel` |
| P0 / SSO Button | `448:33956` | Provider Google/Microsoft/Apple | `.ax-sso-btn` |
| P0 / SSO Options | `448:33957` | Hint, Show hint, Divider; nests 3 × SSO Button | `SsoOptions` |
| P0 / Invitation Card | `470:36703` | — (pending invitation with Join button) | `.ax-inv-card` |
| P0 / Preview · Pipeline / Recover / Workspaces | `436:28874` / `436:28912` / `436:28928` | text props | `ProductPreview` |

How the 12 combinations are produced: each Light·VI frame is the source; Dark sets the *Dark* variable mode on the frame and the `Theme=Dark` variant of Brand Panel / Prefs / Logo; EN replaces strings from the same `app-en.json` / `dict.ts` the FE uses. Structure, spacing and components are identical across combinations.

### Shared states — how they apply

| State | Component | Placement | Where it appears |
|---|---|---|---|
| Session expired | Notice · Info (title) | Directly under the heading, above the form | `/login?expired=1` |
| Auth error / validation | Notice · Danger, `role=alert`; Field `Error` for field-level messages | Same slot | Login, forgot, reset, invitation, onboarding |
| Request accepted (neutral) | Notice · Info | Replaces the form | Forgot password sent |
| Success | Notice · Success | Under the action that caused it | Invitation sent (onboarding step 3), password reset success on login |
| Expired / invalid / wrong account | Notice · Warning, `role=alert` + one recovery action | Replaces the form | Reset link, invitation expired/used/revoked, invitation for another account |
| Empty | Dashed surface card + primary action | Replaces the list | No workspace |
| Loading | Button busy label + spinner; per-card spinner on workspace cards | In place | All submits |

The same rule holds in every theme, language and viewport: only colour variables and strings change. Frames: row 11 of section 14 (desktop Light VI, desktop Light EN, mobile Dark VI per state); the FE renders all 12 combinations of each state and the visual test covers them.

## 3. Coverage matrix

`F` = Figma frame (link). Second mark = FE visual check (— = not in the visual matrix; covered by the functional suite) of the same combination in `qa/prod-ui-p0-visual.mjs` (✅ rendered without errors, horizontal overflow or untranslated Vietnamese in EN). D/T/M = Desktop 1440 / Tablet 834 / Mobile 390; L/D = Light/Dark. `·` = not drawn in Figma (shared-state rule applies), FE still verified.

| Screen (FE key) | D·L·VI | D·L·EN | D·D·VI | D·D·EN | T·L·VI | T·L·EN | T·D·VI | T·D·EN | M·L·VI | M·L·EN | M·D·VI | M·D·EN |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| P0-01 Login (`login`) | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=438-29098) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=441-30530) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=441-30635) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=441-30814) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=438-29240) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-30788) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-30836) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-30903) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=438-29288) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-30970) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-31014) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-31072) ✅ |
| P0-02 Forgot (`forgot`) | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=438-29333) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-31130) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-31204) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-31330) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=438-29444) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-31456) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-31495) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-31553) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=438-29483) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-31611) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-31646) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-31695) ✅ |
| P0-03 Forgot sent (`forgot-sent`) | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=438-29519) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-31744) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-31819) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-31946) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=438-29631) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-32073) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-32113) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-32172) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=438-29671) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-32231) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-32267) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-32317) ✅ |
| P0-04 Reset (`reset`) | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=438-29708) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-32367) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-32455) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-32595) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=438-29833) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-32735) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-32788) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-32860) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=438-29886) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-32932) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-32981) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-33044) ✅ |
| P0-05 Invite (`invite-new`) | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=439-29574) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-33107) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-33222) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-33411) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=439-29726) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-33600) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-33658) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-33735) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=439-29784) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-33812) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-33866) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-33934) ✅ |
| P0-06 Workspaces (`workspaces`) | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=439-29839) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-34002) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-34095) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-34243) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=439-29969) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-34391) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-34446) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-34520) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=439-30024) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-34594) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-34645) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-34710) ✅ |
| P0-07 Onboarding 1 (`onboarding-1`) | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=439-30076) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-34775) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-34850) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-34976) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=439-30162) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-35102) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-35159) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-35253) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=439-30230) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-35347) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-35385) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-35437) ✅ |
| P0-08 Onboarding 2 (`onboarding-2`) | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=439-30269) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-35489) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-35612) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-35787) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=439-30404) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-35962) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-36067) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-36210) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=439-30521) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-36353) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-36438) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-36537) ✅ |
| P0-09 Onboarding 3 (`onboarding-3`) | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=439-30619) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-36636) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-36732) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-36881) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=439-30725) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-37030) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-37108) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-37225) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=439-30813) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-37342) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-37399) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-37470) ✅ |
| P0-10 Welcome (`onboarding-done`) | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=439-30871) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-37541) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-37622) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-37757) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=439-30962) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-37892) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-37955) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-38058) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=439-31035) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-38161) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-38202) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=442-38257) ✅ |
| P0-11 Sign up (`signup`) | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=469-35276) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=469-35856) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=469-36128) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=469-36400) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=469-35548) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=469-36672) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=469-36830) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=469-36988) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=469-35706) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=469-37146) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=469-37296) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=469-37446) ✅ |
| P0-12 Sign up sent (`signup-sent`) | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=469-35411) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=469-35991) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=469-36263) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=469-36535) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=469-35626) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=469-36750) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=469-36908) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=469-37066) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=469-35780) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=469-37220) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=469-37370) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=469-37520) ✅ |
| S-01 Session expired (`login-expired`) | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=443-34830) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=443-34933) ✅ | · ✅ | · ✅ | · ✅ | · ✅ | · ✅ | · ✅ | · ✅ | · ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=443-35036) ✅ | · ✅ |
| S-02 Auth error (`login-error`) | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=443-35078) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=443-35181) ✅ | · ✅ | · ✅ | · ✅ | · ✅ | · ✅ | · ✅ | · ✅ | · ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=443-35284) ✅ | · ✅ |
| S-03 Reset link expired (`reset-expired`) | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=443-35326) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=443-35423) ✅ | · ✅ | · ✅ | · ✅ | · ✅ | · ✅ | · ✅ | · ✅ | · ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=443-35520) ✅ | · ✅ |
| S-04 Invite wrong account (`invite-wrong-account`) | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=443-35578) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=443-35701) ✅ | · ✅ | · ✅ | · ✅ | · ✅ | · ✅ | · ✅ | · ✅ | · ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=443-35824) ✅ | · ✅ |
| S-05 Invite expired (`invite-expired`) | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=443-35886) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=443-36007) ✅ | · ✅ | · ✅ | · ✅ | · ✅ | · ✅ | · ✅ | · ✅ | · ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=443-36128) ✅ | · ✅ |
| S-06 Waiting for invitation (`no-workspace`) | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=443-36188) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=443-36286) ✅ | · ✅ | · ✅ | · ✅ | · ✅ | · ✅ | · ✅ | · ✅ | · ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=443-36384) ✅ | · ✅ |
| S-07 Login, email not verified (`login-unverified`) | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=448-34608) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=448-34746) ✅ | · ✅ | · ✅ | · ✅ | · ✅ | · ✅ | · ✅ | · ✅ | · ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=448-34884) ✅ | · ✅ |
| S-08 SSO invite mismatch (`invite-sso-mismatch`) | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=448-34961) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=448-35103) ✅ | · ✅ | · ✅ | · ✅ | · ✅ | · ✅ | · ✅ | · ✅ | · ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=448-35245) ✅ | · ✅ |
| S-09 Pending invitation (`workspaces-invited`) | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=470-36704) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=470-36791) ✅ | · ✅ | · ✅ | · ✅ | · ✅ | · ✅ | · ✅ | · ✅ | · ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=470-36878) ✅ | · ✅ |
| S-10 Verify link expired (`verify-expired`) | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=470-37160) ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=470-37296) ✅ | · ✅ | · ✅ | · ✅ | · ✅ | · ✅ | · ✅ | · ✅ | · ✅ | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=470-37432) ✅ | · ✅ |
| S-11 SSO linked + invitation (`sso-linked`, functional suite) | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=470-36923) | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=470-37016) | — | — | — | — | — | — | — | — | [F](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=470-37109) | — |

Totals: 177 Figma frames referenced above (144 matrix + 33 state frames); FE visual check 264/264 combinations (22 screens/states × 12). S-11 is checked by the functional suite (`sso-linked` notice) rather than the visual matrix. Login (P0-01, S-01, S-02, S-07), Sign up (P0-11) and Invitation (P0-05, S-08) frames include the third-party sign-in block (Google, Microsoft, Apple); see [prod-ui-p0-sso.md](prod-ui-p0-sso.md).

## 4. Before / after

![Before / after](../qa/baseline/p0/before-after.png)

Left: v1 (section 13, rejected). Right: v2 FE build at the same viewport (1440 × 900, Light, VI). Figma before/after: sections 13 and 14 side by side on the same page.

## 5. Interactive preview for the PO

Private Claude artifact **"SotaSync P0 v2 — bản xem trước tương tác"** (owner-only until shared from claude.ai): https://claude.ai/artifact/BtWUmpEpF9vHnGG2yg3R9E

- Static `api-mock` build (`VITE_DATA_MODE=api-mock VITE_ROUTER=hash vite build --base ./`) inside a scenario launcher: scenario list, viewport switch 1440 / 834 / 390, reset button, fixture credentials.
- Hash routing is enabled only by `VITE_ROUTER=hash`; deployed builds keep path routing. It is not a Vercel deployment and does not touch `sotasync.vercel.app`.
- Fonts load from Google Fonts in the preview copy (the bundle's own font files are not uploaded); the typeface is the same, Be Vietnam Pro.

## 6. QA results (local, this branch)

| Check | Result |
|---|---|
| `tsc -b` (typecheck) | pass |
| `api-mock` build: `qa/prod-ui-p0.mjs` (flows incl. password toggle, onboarding → welcome → `/app`, single workspace created; SSO incl. Apple, linking, sign-up, email verification, invitation-gated workspaces) | 39/39 |
| `api-mock` build: `qa/prod-ui-p0-visual.mjs` (22 screens/states × Light/Dark × VI/EN × 1440/834/390; no page errors, no horizontal overflow, no untranslated VI in EN; reduced motion) | 264/264 |
| Visual regression: committed baseline `qa/baseline/p0/` (33 images) compared with in-browser pixel diff, tolerance 1 % | 264/264 matched after re-baselining the intended SSO v2 changes (Apple button, sign-up link, waiting-for-invitation copy, brand story point 3) |
| Demo build: `qa/run-qa.mjs` | 63/63 (Demo unchanged) |
| Demo build: `qa/verify-demo-runtime.mjs` | 10/10 |
| Preview launcher smoke test (scenario switching, login, onboarding, mobile viewport) | pass, no page errors (local static server) |

Not verified: the preview inside the claude.ai viewer itself (tested on a local static server), real email delivery, real reset/invitation endpoints, Vercel Preview runtime (Q2 still open). Baseline pixel diff may need regenerating if the CI runner's Chromium renders fonts differently; run the visual script without `BASELINE` and replace the images.

## 7. Open gaps and backend dependencies

| Id | Gap | Owner / dependency |
|---|---|---|
| P0-G1 | Password reset endpoints (request, verify token, complete) | BE-00 — proposed contract in [prod-ui-p0.md §4](prod-ui-p0.md) |
| P0-G2 | Invitation read/accept endpoints incl. wrong-account rule | BE-00 |
| P0-G3 | Workspace create (Idempotency-Key), module toggles, member invites | BE-00 |
| P0-G4 | Mail provider for reset, invitation, email-verification and security-notice emails | PO decision (register) — UI never claims delivery |
| P0-G5 | Role descriptions shown in invite/accept (`ROLE_HELP`) need confirmation against the final permission matrix | BE-00C / PO |
| P0-G6 | Copy review of brand story texts (VI/EN) | PO / marketing — all claims are product facts, no metrics or testimonials |
| P0-G7 | Vercel Preview of this branch for PO review on a real URL | Infra decision Q2; until then the artifact preview above |
| P0-G8 | Third-party sign-in: Google, Microsoft (personal + work) and Apple, with auto-linking by verified email. FE done; server OAuth, identity linking, security email and provider app registrations missing | BE-00 + PO decisions, see [prod-ui-p0-sso.md](prod-ui-p0-sso.md) |
| P0-G9 | Self sign-up and email verification (`POST /auth/signups`, `POST /auth/email-verifications[/{token}:complete]`) and `invitations` / `canCreateWorkspace` on the workspace list | BE-00; mail provider (P0-G4) |

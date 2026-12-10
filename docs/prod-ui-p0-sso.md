# Production UI P0: third-party sign-in, sign-up and invitation-gated workspaces

Status: **FE implemented on `api-mock`; awaiting PO review.** The server side is not implemented (gaps P0-G8, P0-G9). Nothing is merged or deployed.

History:
- **v1 (request A).** The PO asked to "add options to sign in with third parties such as Google, Outlook". "Outlook" is served by **Microsoft** sign-in, which covers Outlook.com / Hotmail and Microsoft 365 work accounts.
- **v2 (request B).** The PO answered the open decisions and asked for Apple (see §4).

## 1. What the person sees

| Screen | Behaviour |
|---|---|
| Login | Above the email form: "Continue with Google", "Continue with Microsoft" and "Continue with Apple", a hint ("Works with Gmail, Google Workspace, Outlook, Microsoft 365 or Apple ID") and the divider "or sign in with email". Below the form: "No account yet? Sign up". |
| Login, email not verified | Password sign-in of an unverified account shows a warning (`login-unverified`) with "Resend verification email". |
| Sign up (`/signup`) | Same provider buttons, divider "or sign up with email", then name, email and password. Afterwards it always shows the same neutral "Check your email" screen (`signup-sent`), whether or not the email already exists, so accounts cannot be enumerated. |
| Verify email (`/verify-email?token=`) | Success (`email-verified`) leads to Login. Expired (`verify-expired`) and invalid (`verify-invalid`) links show a resend form. |
| Workspaces | **A workspace is reached only by invitation.** <br>• Pending invitations for the signed-in email are listed with "Join" (`invitations-pending`). <br>• With no workspace and no invitation, the page shows "Waiting for an invitation" (`no-workspace`): what to do, "Check again", and "Sign out and switch account". <br>• "Create a new workspace" and onboarding appear only when the server grants `canCreateWorkspace`. `/onboarding` redirects to Workspaces otherwise. |
| SSO linked | When a provider sign-in matches an existing account by verified email, the account is linked. Workspaces then shows a success notice (`sso-linked`) saying that a security email was sent. |
| Invitation, new account | Provider buttons above "Full name / Create a password" (divider "or create a password"). The provider email must equal the invited email (`sso-invite-mismatch` otherwise). |
| `/auth/callback` | Shows "Finishing sign-in…" while the one-time code is exchanged. Then it goes to Workspaces or the saved return path. |
| Other notices | cancelled (`sso-cancelled`), unverified provider email (`sso-unverified`), failed or rate-limited (`sso-failed`). The mismatch notice mentions Apple's "Hide My Email" relay address. |

Buttons follow each provider's brand rules:
- Google "G" and the Microsoft four squares keep their own colours.
- The Apple logo uses the text colour, so it is black in Light and white in Dark.
- Labels read "Continue with …".
- While a redirect starts, the chosen button shows a spinner and the others are disabled. Returning with Back re-enables them.

## 2. Security behaviour (FE)

- **No provider tokens in the browser.** The browser opens the server's start URL. The server redirects back with a one-time code, which the FE exchanges for the normal session (`POST /auth/sso/exchange`).
- **Provider list from the server.** Providers come from `GET /auth/sso/providers`. If that call returns nothing or fails, **no buttons are shown**. `api` mode has no fake or mock fallback, and password sign-in keeps working.
- **Safe return path.** The return path is kept only if it is a same-app path. `//host`, absolute URLs and backslashes are dropped (QA covers the open-redirect case). Unknown `sso` reasons render as the generic failure, and raw query values are never rendered.
- **Single-use code.** A code is used once per page load. The server must also enforce single use and a short TTL.
- **No account enumeration.** Sign-up and resend-verification always return the same neutral response.
- **Workspace gate is the server's.** The FE only hides the create path. The server must refuse `POST /workspaces` without permission (`403 WORKSPACE_CREATE_NOT_ALLOWED`).
- **Simulator stays out of `api` builds.** The `/auth/sso-sim/:provider` simulator exists **only in the `api-mock` build**. It is compiled out of `api` builds, which was verified by grepping the bundle.

## 3. Proposed backend contract (P0-G8, P0-G9; not implemented)

| Endpoint | Behaviour |
|---|---|
| `GET /auth/sso/providers` → `{ providers: ["google","microsoft","apple"] }` | Public. Lists only providers configured on this server. |
| `GET /auth/sso/{provider}/start[?invite=<token>]` → 302 | Authorization Code + **PKCE (S256)**, signed `state` and OIDC `nonce` in an HttpOnly SameSite=Lax cookie, fixed allow-listed `redirect_uri`. Apple uses `response_mode=form_post`, so its callback is a POST and the state cookie must survive a cross-site POST (SameSite=None; Secure for that cookie only). |
| Server callback `/auth/sso/{provider}/callback` | Validates state, exchanges the code and validates the ID token (`iss`, `aud`, `exp`, `nonce`). Redirects to the FE `/auth/callback?code=<one-time, ≤60 s, single use, bound to the state cookie>` or `?error=access_denied`. |
| `POST /auth/sso/exchange` `{code}` → `Session & {linked?, created?}` | Same session as `/auth/login`. Errors: 400 `SSO_CODE_INVALID`, 403 `SSO_EMAIL_UNVERIFIED`, 403 `SSO_INVITE_EMAIL_MISMATCH`, 409 `INVITATION_NOT_PENDING`, 429. |
| `POST /auth/signups` `{displayName, email, password}` → 202 | Always neutral. Creates an unverified account and sends a verification link (24 h, single use). For an existing email it sends nothing new, or a "you already have an account" email. |
| `POST /auth/email-verifications/{token}:complete` → 204 / 404 / 410 | Marks the email verified. |
| `POST /auth/email-verifications` `{email}` → 202 | Resend. Neutral and rate-limited. |
| `POST /auth/login` | Unverified account → 403 `EMAIL_NOT_VERIFIED`. |
| `GET /workspaces` | Adds `invitations: [{token, workspaceName, role, inviterName}]` (pending invitations for the signed-in **verified** email) and `canCreateWorkspace: boolean`. The FE treats missing fields as `[]` and `false`. |
| `POST /workspaces` | 403 `WORKSPACE_CREATE_NOT_ALLOWED` unless the account has the permission. |

Server rules:
- **Identity key.** Store the provider subject in `account_identities(provider, subject, account_id)`: Google `sub`; Microsoft `tid` + `oid`; Apple `sub`. Never key on the email alone.
- **Verified email only.**
  - Google: `email_verified = true`.
  - Microsoft: do not trust `email` / `preferred_username` unless verified (e.g. the `xms_edov` optional claim or a verified-domain policy). This avoids the "nOAuth" takeover pattern.
  - Apple: `email_verified`. Apple may return a private relay address (`…@privaterelay.appleid.com`). Such an address does not match an invitation sent to the real address, and the FE notice explains this.
- **Auto-link (D-SSO-1).** A provider sign-in whose verified email equals an existing account's email is linked to that account. Send a security email ("Apple sign-in was linked to your account; if this was not you, …") and write an audit entry.
- **Self sign-up (D-SSO-2).** An unknown verified email creates an account. A workspace is reachable only through a pending invitation for that email. `canCreateWorkspace` is granted by the operator, not by sign-up.
- **Apple name.** Apple sends the person's name only on the first authorization. Store it then.
- **Abuse controls.** Rate limiting and audit entries (sign-in, link, sign-up, verification, failure reason) must match password sign-in.

## 4. PO decisions

| Id | Decision | PO answer (Dec 2026) | Applied in FE |
|---|---|---|---|
| D-SSO-1 | Link a provider sign-in to an existing account with the same verified email? | **Yes, with a security notification email.** | `sso-linked` notice. The email itself is the server's job. |
| D-SSO-2 | Invite-only, or self-registration? | **Self sign-up allowed, but choosing a workspace requires a prior invitation for that email. Without one the person cannot enter.** Follow-up: **"waiting for invitation" only** (no self-service workspace creation); sign-up via **Google/Microsoft/Apple + email with verification**. | `/signup`, `/verify-email`, waiting state, pending invitations, create/onboarding only with `canCreateWorkspace`. |
| D-SSO-3 | Microsoft audience | **Both** personal and work/school accounts. | Hint copy. The server uses the `common` authority. |
| D-SSO-4 | Owner of the Google Cloud OAuth client, Microsoft Entra app registration and Apple Services ID / key | **Later** (deferred). | — Real OAuth cannot be tested until then. Production domain (Q2) is a prerequisite. Apple needs a paid Apple Developer Program membership, which needs PO approval. |
| D-SSO-5 | Privacy notice: we store provider subject ID and email | Not answered. Needs privacy/legal review. | No compliance claim is made. The sign-up page has no terms/privacy consent text yet; add it after review. |
| Apple | Add Sign in with Apple? | **Yes.** | Done. |

## 5. Figma

Section 14 ([`433:28863`](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=433-28863)).

Components:
- [`P0 / SSO Button`](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=448-33956): Provider = Google | Microsoft | Apple. The Apple mark is bound to the text variable.
- [`P0 / SSO Options`](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=448-33957): Hint, Show hint, Divider.
- [`P0 / Invitation Card`](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=470-36703).
- Colours are bound to KK variables, so Light and Dark follow the variable mode.

Updated frames:
- 36 SSO Options instances now show 3 providers.
- Login notes now read "No account yet? Sign up".
- Brand story point 3 now reads "Join as soon as your company invites you".

New full matrices:
- P0-11 Sign up: 12 frames.
- P0-12 Sign up sent: 12 frames.
- Links are in [prod-ui-p0-redesign.md §3](prod-ui-p0-redesign.md).

State frames (desktop Light VI / desktop Light EN / mobile Dark VI):

| State | Frames |
|---|---|
| S-06 Waiting for invitation | [VI](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=443-36188) · [EN](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=443-36286) · [mobile](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=443-36384) |
| S-07 Login, email not verified | [VI](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=448-34608) · [EN](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=448-34746) · [mobile](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=448-34884) |
| S-08 SSO invite mismatch | [VI](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=448-34961) · [EN](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=448-35103) · [mobile](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=448-35245) |
| S-09 Pending invitation | [VI](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=470-36704) · [EN](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=470-36791) · [mobile](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=470-36878) |
| S-10 Verify link expired | [VI](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=470-37160) · [EN](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=470-37296) · [mobile](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=470-37432) |
| S-11 SSO linked + invitation | [VI](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=470-36923) · [EN](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=470-37016) · [mobile](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=470-37109) |

## 6. QA (local, `api-mock`)

`qa/prod-ui-p0.mjs` passes **39/39**. The SSO and sign-up cases:
- 3 provider buttons and the hint.
- Google sign-in to an existing account.
- Cancel at the provider.
- Unverified provider email.
- Forged code and provider error.
- Return path kept, external `next` dropped.
- **Apple sign-up** of an uninvited email: lands on "Waiting for an invitation", with no create link, and `/onboarding` redirects back.
- **Linking**: a password account signs in with Google, sees the linked notice and joins its pending invitation.
- Invitation mismatch, then success with the invited email.
- Email sign-up: neutral response, then verify (valid, expired with resend); unverified login with resend.
- EN + Dark copy and marks; no overflow at 390 px EN Dark and 834 px Dark.

Visual matrix (`qa/prod-ui-p0-visual.mjs`):
- **264/264** captures: 22 screens/states × Light/Dark × VI/EN × 3 viewports.
- New captures: `signup`, `signup-sent`, `verify-expired`, `login-unverified`, `workspaces-invited`.
- Compared with the committed baseline (33 images): all matched after the intended changes were re-baselined.

Demo is unaffected: `run-qa` 63/63, `verify-demo-runtime` 10/10.

Not verified:
- Real Google, Microsoft or Apple OAuth: no server implementation or app registration exists (D-SSO-4).
- Real email delivery: no mail provider yet (P0-G4).

# Production UI P0 — Third-party sign-in (Google, Microsoft)

Status: **FE implemented on `api-mock`; awaiting PO review.** Server side not implemented (gap P0-G8). Not PO-approved.

Added after PO feedback on the v2 redesign: "add options to sign in with third parties such as Google, Outlook".
"Outlook" is served by **Microsoft** sign-in, which covers Outlook.com / Hotmail and Microsoft 365 work accounts.

## 1. What the person sees

| Screen | Change |
|---|---|
| Login | "Continue with Google", "Continue with Microsoft" above the email form, a hint ("Works with Gmail, Google Workspace, Outlook and Microsoft 365") and the divider "or sign in with email". Password sign-in is unchanged. |
| Invitation, new account | The same buttons sit above "Full name / Create a password", with the divider "or create a password". The provider email must equal the invited email. |
| Invitation, existing account | Unchanged: the person goes to Login (which has the buttons) and returns to the invitation. |
| Outcome notices | Each outcome has a notice with its own `data-state`: cancelled (`sso-cancelled`, info), no account (`sso-no-account`), unverified email (`sso-unverified`), invitation email mismatch (`sso-invite-mismatch`), failed or rate-limited (`sso-failed`). |
| `/auth/callback` | Shows "Finishing sign-in…" while the one-time code is exchanged, then goes to Workspaces or the saved return path. |

Buttons follow the providers' brand rules. They use the original Google "G" and Microsoft four-square marks in their own colours on both themes, with "Continue with …" labels. While a redirect is starting, the chosen button shows a spinner and the other is disabled. Returning with Back re-enables them.

## 2. Security behaviour (FE)

- The browser never sees provider tokens. It opens the server's start URL, and the server redirects back with a **one-time code**. The FE exchanges that code for the normal session (`POST /auth/sso/exchange`).
- Providers come from `GET /auth/sso/providers`. If that call returns nothing or fails, **no buttons are shown**. There is no fake or mock fallback in `api` mode, and password sign-in still works.
- The return path is kept only if it is a same-app path. `//host`, absolute URLs and backslashes are dropped (QA: open-redirect check). Unknown `sso` reasons render as the generic failure, and raw query values are never rendered.
- A code is used once per page load. The server must also enforce single use and a short TTL.
- The `/auth/sso-sim/:provider` simulator exists **only in the `api-mock` build**. It is compiled out of `api` builds (verified by grepping the bundle).

## 3. Proposed backend contract (P0-G8, not implemented)

| Endpoint | Behaviour |
|---|---|
| `GET /auth/sso/providers` → `{ providers: ["google","microsoft"] }` | Public. Lists only providers configured on this server. |
| `GET /auth/sso/{provider}/start[?invite=<token>]` → 302 | Authorization Code + **PKCE (S256)**, signed `state` and OIDC `nonce` in an HttpOnly SameSite=Lax cookie, fixed allow-listed `redirect_uri`. |
| Server callback `/auth/sso/{provider}/callback` | Validates state, exchanges the code, and validates the ID token (`iss`, `aud`, `exp`, `nonce`). Redirects to the FE `/auth/callback?code=<one-time, ≤60 s, single use, bound to the state cookie>` or `?error=access_denied`. |
| `POST /auth/sso/exchange` `{code}` → `Session` | Same response as `/auth/login`. Errors: 400 `SSO_CODE_INVALID`, 403 `SSO_NO_ACCOUNT`, 403 `SSO_EMAIL_UNVERIFIED`, 403 `SSO_INVITE_EMAIL_MISMATCH`, 409 `INVITATION_NOT_PENDING`, 429. |

Server rules:
- **Identity key.** Use the provider subject (Google `sub`; Microsoft `tid` + `oid`), stored in an `account_identities(provider, subject, account_id)` table. Never use the email alone as the key.
- **Verified email only.**
  - Google: require `email_verified = true`.
  - Microsoft: do not trust the `email` / `preferred_username` claim unless it is verified (e.g. the `xms_edov` optional claim, or a verified-domain policy). This avoids the known "nOAuth" account-takeover pattern.
- **Invite-only.** An unknown email gets `SSO_NO_ACCOUNT`. No account is created unless a pending invitation for that same email is being accepted.
- Rate limiting and audit log entries (sign-in, link, failure reason) must match password sign-in.

## 4. Decisions needed from the PO

These are business, privacy and infrastructure decisions. The FE does not decide them.

| Id | Decision | Proposal |
|---|---|---|
| D-SSO-1 | Link a provider sign-in to an existing password account with the same **verified** email? | Yes, and send a security email "Google sign-in was linked to your account". |
| D-SSO-2 | Should SSO stay invite-only, with no self-registration? | Yes, the same as the current password policy. |
| D-SSO-3 | Microsoft audience: personal (Outlook.com/Hotmail) **and** work/school accounts? | Both, because the request names Outlook. |
| D-SSO-4 | Who owns the Google Cloud OAuth client and the Microsoft Entra app registration (consent screen, verified domain, secrets in the secret store)? | Requires the Production domain (Q2). The registrations themselves are free; consent-screen verification can take days. |
| D-SSO-5 | Privacy notice: we store the provider subject ID and email. | Needs privacy/legal review. No compliance claim is made here. |
| (optional) | Other providers popular in Vietnam (e.g. Zalo) or Apple | Not built. The FE takes another provider by adding it to `SSO_PROVIDERS` plus its mark. |

## 5. Figma

Section 14 ([`433:28863`](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=433-28863)):
- Components [`P0 / SSO Button`](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=448-33956) (Provider=Google|Microsoft) and [`P0 / SSO Options`](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=448-33957) (Hint, Divider). Colours are bound to KK variables, so Light and Dark follow the variable mode.
- 30 frames updated with an SSO Options instance: all 12 Login, all 12 Invitation (new account), S-01 × 3 and S-02 × 3.
- New state frames:
  - S-07 SSO no account: [desktop Light VI](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=448-34608), [desktop Light EN](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=448-34746), [mobile Dark VI](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=448-34884)
  - S-08 SSO invite mismatch: [desktop Light VI](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=448-34961), [desktop Light EN](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=448-35103), [mobile Dark VI](https://www.figma.com/design/iYc0gxmwtVWzvcwIHZOc1M/?node-id=448-35245)

## 6. QA (local, `api-mock`)

`qa/prod-ui-p0.mjs` covers the SSO cases below (the whole suite is 33/33, including the new checks):
- Google sign-in to an existing account
- Cancel at the provider
- No account
- Unverified email
- Forged code and provider error
- Return path kept, external `next` dropped
- Invitation mismatch, then success with the invited email (workspace joined)
- EN + Dark copy and marks
- No overflow at 390 px EN and 834 px Dark

The visual matrix adds `login-sso-no-account` and `invite-sso-mismatch` (216 captures). Baselines were refreshed for Login and Invitation, the only screens that changed. Demo is unaffected: `run-qa` 63/63, `verify-demo-runtime` 10/10.

Not verified: real Google or Microsoft OAuth, because no server implementation or app registration exists.

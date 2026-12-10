# ADR-004 — Authentication, sessions, RBAC, entitlements

Status: **APPROVED** (PO 10/12/2026), revision 2 — reconciled with KimKim-ERP-API identity.

## Revision 2 — reuse existing identity, change transport
- **Reuse** KimKim identity: accounts independent of employees, scrypt hashing, opaque token with only its SHA-256 stored, 5 h absolute expiry, logout revocation, workspace membership checked per request, DB-backed rate limit, owner protection. Better Auth spike dropped (would duplicate working code).
- **Browser transport:** the same opaque token is issued as `__Host-ss_session` cookie (`HttpOnly; Secure; SameSite=Lax; Path=/`) on a same-site custom domain (ADR-006). Bearer header remains for API clients and for Staging until the domain exists.
- **CSRF** (cookie mode): reject state-changing requests unless `Origin` is in the allow-list **and** header `X-SotaSync-CSRF` matches the per-session token returned by `GET /me`. Strict CORS allow-list per environment with `credentials: true`.
- Add before Production: idle timeout (30 min sliding inside the 5 h absolute), rotation on tenant switch/privilege change, revoke-all on password change, password reset + email verification, MFA for Owner/Admin (BE-03).
- **Roles in DB:** move `rolePermissions` from code to `roles` / `role_permissions` per tenant (system templates copied on tenant creation) so Sales Manager approval is configurable (D5).
- Tests: privilege escalation (role edit by non-admin, self-promotion, approver = requester), cross-tenant, revoked session, disabled module.

## Authentication
- Email + password (argon2id via a maintained library) with email verification and reset; invite flow for org members.
- **Server-side sessions**: opaque random token in an `httpOnly; Secure; SameSite=Lax` cookie; session row stores user, active tenant, expiry, IP/UA hash; rotation on login and privilege change; idle + absolute timeout; revoke all sessions on password change.
- CSRF: SameSite=Lax + double-submit token header on state-changing requests; strict CORS allow-list per environment.
- Rate limits on login/reset/invite (per IP and per account) and account lockout with back-off.
- OIDC SSO (Google Workspace / Microsoft Entra) as a later enterprise option; MFA (TOTP) for owners/admins in BE-03.
- Library: evaluate **Better Auth** (sessions, organizations, Drizzle adapter) in the BE-00 spike; fall back to a small first-party module on proven primitives (`@node-rs/argon2`, `crypto.randomBytes`) if it does not fit RLS/tenant needs. Decision recorded after the spike.

## Authorization
- Permission keys reuse the FE vocabulary (`crm.view`, `erp.approve`, …) so FE gating and API enforcement use the same names.
- Roles are tenant-owned; system role templates are copied into each tenant on creation.
- Enforcement in an API guard on every route (`@Require('erp.approve')`) **plus** record-level rules in the domain service (e.g. owner-only edit for `r-sales`, approver ≠ requester, state-based `allowedActions`).
- **Entitlements** (PLT-03): `tenant_modules` table; a guard rejects calls to disabled modules with 403 `module_disabled`; the session endpoint returns enabled modules + permissions for FE navigation.
- Service-to-service (AI service): OAuth2 client-credentials style **service tokens** scoped to tools, always acting **on behalf of** a user + tenant (see AI contract). No database credentials leave the API.

## Audit
Sensitive actions write `audit_events` in the same transaction as the change: actor (user/service/system), tenant, entity, action, before/after (redacted), request id, IP.

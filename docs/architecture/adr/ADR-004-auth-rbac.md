# ADR-004 — Authentication, sessions, RBAC, entitlements

Status: **Proposed** · 2026-12-10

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

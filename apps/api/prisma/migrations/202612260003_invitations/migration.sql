-- Workspace invitations: an owner/admin invites an email with a role; the link (token) is single use, 7 days.
-- Only the SHA-256 of the token is stored. Like "Membership", scoped by tenantId in every query. Additive only.
CREATE TABLE "Invitation" (
  "id" TEXT PRIMARY KEY,
  "tenantId" TEXT NOT NULL REFERENCES "Tenant"("id"),
  "email" TEXT NOT NULL,
  "role" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL UNIQUE,
  "invitedById" TEXT NOT NULL REFERENCES "User"("id"),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "acceptedAt" TIMESTAMP(3),
  "acceptedById" TEXT REFERENCES "User"("id"),
  "revokedAt" TIMESTAMP(3)
);
CREATE INDEX "Invitation_tenant_idx" ON "Invitation" ("tenantId", "createdAt" DESC);
CREATE INDEX "Invitation_email_idx" ON "Invitation" ("email");
GRANT SELECT, INSERT, UPDATE ON "Invitation" TO app_rw;

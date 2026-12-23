-- SotaSync API · initial schema.
-- Additive only. Tenant tables are protected by row-level security: the application role (app_rw)
-- sees a row only when the transaction has set app.tenant_id to that row's tenant
-- (SELECT set_config('app.tenant_id', $1, true) as the first statement; never a session-level SET).

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_rw') THEN CREATE ROLE app_rw NOLOGIN; END IF;
END $$;

CREATE TABLE "User" (
  "id" TEXT PRIMARY KEY,
  "email" TEXT NOT NULL UNIQUE,
  "displayName" TEXT NOT NULL,
  "passwordHash" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "Session" (
  "id" TEXT PRIMARY KEY,
  "tokenHash" TEXT NOT NULL UNIQUE,
  "userId" TEXT NOT NULL REFERENCES "User"("id"),
  "tenantId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "revokedAt" TIMESTAMP(3)
);
CREATE INDEX "Session_userId_idx" ON "Session"("userId");

CREATE TABLE "LoginAttempt" (
  "id" TEXT PRIMARY KEY,
  "email" TEXT NOT NULL,
  "ok" BOOLEAN NOT NULL,
  "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "LoginAttempt_email_at_idx" ON "LoginAttempt"("email", "at");

CREATE TABLE "Tenant" (
  "id" TEXT PRIMARY KEY,
  "name" TEXT NOT NULL,
  "modules" TEXT[] NOT NULL,
  "timeZone" TEXT NOT NULL DEFAULT 'Asia/Ho_Chi_Minh',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdBy" TEXT NOT NULL REFERENCES "User"("id")
);

CREATE TABLE "Membership" (
  "id" TEXT PRIMARY KEY,
  "tenantId" TEXT NOT NULL REFERENCES "Tenant"("id"),
  "userId" TEXT NOT NULL REFERENCES "User"("id"),
  "role" TEXT NOT NULL CHECK ("role" IN ('owner','admin','sales','approver','viewer','finance','support')),
  "active" BOOLEAN NOT NULL DEFAULT TRUE,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE ("tenantId", "userId"),
  UNIQUE ("tenantId", "id")
);
CREATE INDEX "Membership_userId_idx" ON "Membership"("userId");

CREATE TABLE "Customer" (
  "id" TEXT PRIMARY KEY,
  "tenantId" TEXT NOT NULL REFERENCES "Tenant"("id"),
  "name" TEXT NOT NULL,
  "taxCode" TEXT,
  "industry" TEXT NOT NULL,
  "city" TEXT,
  "primaryContact" JSONB,
  "ownerId" TEXT NOT NULL,
  "pipelineStage" TEXT NOT NULL,
  "sourceLeadId" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdById" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedById" TEXT NOT NULL,
  UNIQUE ("tenantId", "id"),
  -- Composite keys: an owner can only be a member of the same tenant.
  FOREIGN KEY ("tenantId", "ownerId") REFERENCES "Membership"("tenantId", "id")
);

CREATE TABLE "Lead" (
  "id" TEXT PRIMARY KEY,
  "tenantId" TEXT NOT NULL REFERENCES "Tenant"("id"),
  "companyName" TEXT NOT NULL,
  "contact" JSONB NOT NULL,
  "source" TEXT NOT NULL,
  "status" TEXT NOT NULL CHECK ("status" IN ('new','qualified','converted','disqualified')),
  "ownerId" TEXT NOT NULL,
  "notes" TEXT,
  "disqualifyReason" TEXT,
  "convertedCustomerId" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdById" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedById" TEXT NOT NULL,
  FOREIGN KEY ("tenantId", "ownerId") REFERENCES "Membership"("tenantId", "id"),
  FOREIGN KEY ("tenantId", "convertedCustomerId") REFERENCES "Customer"("tenantId", "id")
);
CREATE INDEX "Lead_tenantId_createdAt_idx" ON "Lead"("tenantId", "createdAt" DESC, "id" DESC);

CREATE TABLE "IdempotencyRecord" (
  "id" TEXT PRIMARY KEY,
  "scope" TEXT NOT NULL,
  "actorId" TEXT NOT NULL,
  "key" TEXT NOT NULL,
  "requestHash" TEXT NOT NULL,
  "status" INTEGER NOT NULL,
  "body" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE ("scope", "actorId", "key")
);

CREATE TABLE "AuditEvent" (
  "id" TEXT PRIMARY KEY,
  "tenantId" TEXT REFERENCES "Tenant"("id"),
  "actorUserId" TEXT,
  "action" TEXT NOT NULL,
  "entity" TEXT NOT NULL,
  "entityId" TEXT NOT NULL,
  "before" JSONB,
  "after" JSONB,
  "requestId" TEXT,
  "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "AuditEvent_tenantId_at_idx" ON "AuditEvent"("tenantId", "at" DESC);

-- Append-only audit: no role, not even the owner, can change or remove an event.
CREATE FUNCTION audit_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'AuditEvent is append-only' USING ERRCODE = 'insufficient_privilege';
END $$;
CREATE TRIGGER "AuditEvent_append_only" BEFORE UPDATE OR DELETE ON "AuditEvent"
  FOR EACH ROW EXECUTE FUNCTION audit_append_only();
CREATE TRIGGER "AuditEvent_no_truncate" BEFORE TRUNCATE ON "AuditEvent"
  FOR EACH STATEMENT EXECUTE FUNCTION audit_append_only();

-- Row-level security on tenant data.
ALTER TABLE "Lead" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Lead" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Lead"
  USING ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true));

ALTER TABLE "Customer" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Customer" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Customer"
  USING ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true));

ALTER TABLE "AuditEvent" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AuditEvent" FORCE ROW LEVEL SECURITY;
CREATE POLICY audit_read ON "AuditEvent" FOR SELECT
  USING ("tenantId" = current_setting('app.tenant_id', true));
-- Account events (sign-up, sign-in) have no tenant; tenant events must match the transaction's tenant.
CREATE POLICY audit_write ON "AuditEvent" FOR INSERT
  WITH CHECK ("tenantId" IS NULL OR "tenantId" = current_setting('app.tenant_id', true));

-- Grants for the application role: no DELETE on business records, no UPDATE/DELETE on audit.
GRANT USAGE ON SCHEMA public TO app_rw;
GRANT SELECT, INSERT, UPDATE ON "User", "Tenant", "Membership", "Lead", "Customer" TO app_rw;
GRANT SELECT, INSERT, UPDATE, DELETE ON "Session", "LoginAttempt", "IdempotencyRecord" TO app_rw;
GRANT SELECT, INSERT ON "AuditEvent" TO app_rw;

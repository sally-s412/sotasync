-- Customer contacts (people at a customer). Additive only; tenant isolation by RLS like every business table.
-- Contacts are archived, never deleted.

CREATE TABLE "Contact" (
  "id" TEXT PRIMARY KEY,
  "tenantId" TEXT NOT NULL,
  "customerId" TEXT NOT NULL,
  "fullName" TEXT NOT NULL,
  "jobTitle" TEXT,
  "email" TEXT,
  "phone" TEXT,
  "archived" BOOLEAN NOT NULL DEFAULT false,
  "version" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdById" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedById" TEXT NOT NULL,
  UNIQUE ("tenantId", "id"),
  FOREIGN KEY ("tenantId", "customerId") REFERENCES "Customer"("tenantId", "id")
);
CREATE INDEX "Contact_tenant_created_idx" ON "Contact" ("tenantId", "createdAt" DESC, "id" DESC);
CREATE INDEX "Contact_customer_idx" ON "Contact" ("tenantId", "customerId");

ALTER TABLE "Contact" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Contact" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Contact" USING ("tenantId" = current_setting('app.tenant_id', true)) WITH CHECK ("tenantId" = current_setting('app.tenant_id', true));
GRANT SELECT, INSERT, UPDATE ON "Contact" TO app_rw;

-- Customer 360 timeline reads audit events by entity id.
CREATE INDEX "AuditEvent_tenant_entity_idx" ON "AuditEvent" ("tenantId", "entityId", "at" DESC);

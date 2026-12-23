-- Product catalogue (sales), opportunity pipeline and activities (CRM, crm-workspace.yaml). Additive only.
-- No DELETE for the app role: products are deactivated, activities cancelled, opportunities closed as lost.

CREATE TABLE "Product" (
  "id" TEXT PRIMARY KEY,
  "tenantId" TEXT NOT NULL,
  "sku" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "type" TEXT NOT NULL CHECK ("type" IN ('service','license','hardware','other')),
  "unit" TEXT NOT NULL,
  "currency" TEXT NOT NULL,
  "unitPrice" BIGINT NOT NULL CHECK ("unitPrice" >= 0),
  "description" TEXT,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "version" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdById" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedById" TEXT NOT NULL,
  UNIQUE ("tenantId", "id"),
  UNIQUE ("tenantId", "sku")
);
CREATE INDEX "Product_tenant_created_idx" ON "Product" ("tenantId", "createdAt" DESC, "id" DESC);

CREATE TABLE "Opportunity" (
  "id" TEXT PRIMARY KEY,
  "tenantId" TEXT NOT NULL,
  "customerId" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "amount" BIGINT NOT NULL CHECK ("amount" >= 0),
  "expectedClose" DATE,
  "stage" TEXT NOT NULL CHECK ("stage" IN ('new','discovery','proposal','negotiation','won','lost')),
  "ownerId" TEXT NOT NULL,
  "closedAt" TIMESTAMP(3),
  "version" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdById" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedById" TEXT NOT NULL,
  UNIQUE ("tenantId", "id"),
  FOREIGN KEY ("tenantId", "customerId") REFERENCES "Customer"("tenantId", "id")
);
CREATE INDEX "Opportunity_tenant_created_idx" ON "Opportunity" ("tenantId", "createdAt" DESC, "id" DESC);
CREATE INDEX "Opportunity_customer_idx" ON "Opportunity" ("tenantId", "customerId");

CREATE TABLE "Activity" (
  "id" TEXT PRIMARY KEY,
  "tenantId" TEXT NOT NULL,
  "customerId" TEXT NOT NULL,
  "opportunityId" TEXT,
  "subject" TEXT NOT NULL,
  "kind" TEXT NOT NULL CHECK ("kind" IN ('call','meeting','email','task')),
  "dueAt" TIMESTAMP(3) NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'planned' CHECK ("status" IN ('planned','done','cancelled')),
  "result" TEXT,
  "ownerId" TEXT NOT NULL,
  "closedAt" TIMESTAMP(3),
  "version" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdById" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedById" TEXT NOT NULL,
  UNIQUE ("tenantId", "id"),
  FOREIGN KEY ("tenantId", "customerId") REFERENCES "Customer"("tenantId", "id"),
  FOREIGN KEY ("tenantId", "opportunityId") REFERENCES "Opportunity"("tenantId", "id")
);
CREATE INDEX "Activity_tenant_created_idx" ON "Activity" ("tenantId", "createdAt" DESC, "id" DESC);
CREATE INDEX "Activity_due_idx" ON "Activity" ("tenantId", "status", "dueAt");

DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['Product','Opportunity','Activity'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($p$CREATE POLICY tenant_isolation ON %I USING ("tenantId" = current_setting('app.tenant_id', true)) WITH CHECK ("tenantId" = current_setting('app.tenant_id', true))$p$, t);
  END LOOP;
END $$;

GRANT SELECT, INSERT, UPDATE ON "Product", "Opportunity", "Activity" TO app_rw;

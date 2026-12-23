-- ERP quotations (W2 approval, W3 customer response), contracts, draft sales orders. Additive only.

-- Workspace controls. Defaults follow the PO register proposals (D-W2-2: no self-approval; Q5: acceptance evidence is
-- verified by a second person). They are settings, not approved policy, and owners/admins can change them.
ALTER TABLE "Tenant" ADD COLUMN "allowSelfApproval" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Tenant" ADD COLUMN "acceptanceVerification" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "Customer" ADD CONSTRAINT "Customer_tenant_id_key" UNIQUE ("tenantId", "id");
CREATE INDEX "Customer_tenant_created_idx" ON "Customer" ("tenantId", "createdAt" DESC, "id" DESC);

CREATE TABLE "NumberSequence" (
  "tenantId" TEXT NOT NULL REFERENCES "Tenant"("id"),
  "kind" TEXT NOT NULL,
  "year" INTEGER NOT NULL,
  "next" INTEGER NOT NULL,
  PRIMARY KEY ("tenantId", "kind", "year")
);

CREATE TABLE "Quotation" (
  "id" TEXT PRIMARY KEY,
  "tenantId" TEXT NOT NULL REFERENCES "Tenant"("id"),
  "number" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "customerId" TEXT NOT NULL,
  "opportunityId" TEXT,
  "status" TEXT NOT NULL CHECK ("status" IN ('draft','pending_approval','approved','changes_requested')),
  "currency" TEXT NOT NULL,
  "validUntil" DATE NOT NULL,
  "paymentTerms" TEXT,
  "ownerId" TEXT NOT NULL,
  "lines" JSONB NOT NULL,
  "totals" JSONB NOT NULL,
  "grandTotal" BIGINT NOT NULL,
  "deliveryStatus" TEXT CHECK ("deliveryStatus" IN ('not_sent','sent','accepted','rejected','expired')),
  "delivery" JSONB,
  "customerResponse" JSONB,
  "approvedById" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdById" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedById" TEXT NOT NULL,
  UNIQUE ("tenantId", "id"),
  UNIQUE ("tenantId", "number"),
  FOREIGN KEY ("tenantId", "customerId") REFERENCES "Customer"("tenantId", "id"),
  FOREIGN KEY ("tenantId", "ownerId") REFERENCES "Membership"("tenantId", "id")
);
CREATE INDEX "Quotation_tenant_created_idx" ON "Quotation" ("tenantId", "createdAt" DESC, "id" DESC);

-- Append-only workflow history (the source of the approval history card).
CREATE TABLE "QuotationEvent" (
  "id" TEXT PRIMARY KEY,
  "tenantId" TEXT NOT NULL,
  "quotationId" TEXT NOT NULL,
  "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "byId" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "fromStatus" TEXT,
  "toStatus" TEXT NOT NULL,
  "note" TEXT,
  "data" JSONB,
  FOREIGN KEY ("tenantId", "quotationId") REFERENCES "Quotation"("tenantId", "id")
);
CREATE INDEX "QuotationEvent_quotation_idx" ON "QuotationEvent" ("tenantId", "quotationId", "at");

CREATE TABLE "Contract" (
  "id" TEXT PRIMARY KEY,
  "tenantId" TEXT NOT NULL,
  "quotationId" TEXT NOT NULL,
  "number" TEXT NOT NULL,
  "documentUrl" TEXT NOT NULL,
  "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "recordedById" TEXT NOT NULL,
  UNIQUE ("tenantId", "id"),
  UNIQUE ("tenantId", "quotationId"),
  FOREIGN KEY ("tenantId", "quotationId") REFERENCES "Quotation"("tenantId", "id")
);

CREATE TABLE "SalesOrder" (
  "id" TEXT PRIMARY KEY,
  "tenantId" TEXT NOT NULL,
  "number" TEXT NOT NULL,
  "quotationId" TEXT NOT NULL,
  "contractId" TEXT NOT NULL,
  "customerId" TEXT NOT NULL,
  "customerName" TEXT NOT NULL,
  "status" TEXT NOT NULL CHECK ("status" IN ('draft')),
  "currency" TEXT NOT NULL,
  "paymentTerms" TEXT,
  "lines" JSONB NOT NULL,
  "totals" JSONB NOT NULL,
  "grandTotal" BIGINT NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdById" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedById" TEXT NOT NULL,
  UNIQUE ("tenantId", "number"),
  UNIQUE ("tenantId", "quotationId"),
  FOREIGN KEY ("tenantId", "quotationId") REFERENCES "Quotation"("tenantId", "id"),
  FOREIGN KEY ("tenantId", "contractId") REFERENCES "Contract"("tenantId", "id"),
  FOREIGN KEY ("tenantId", "customerId") REFERENCES "Customer"("tenantId", "id")
);
CREATE INDEX "SalesOrder_tenant_created_idx" ON "SalesOrder" ("tenantId", "createdAt" DESC, "id" DESC);

DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['NumberSequence','Quotation','QuotationEvent','Contract','SalesOrder'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($p$CREATE POLICY tenant_isolation ON %I USING ("tenantId" = current_setting('app.tenant_id', true)) WITH CHECK ("tenantId" = current_setting('app.tenant_id', true))$p$, t);
  END LOOP;
END $$;

GRANT SELECT, INSERT, UPDATE ON "NumberSequence", "Quotation", "SalesOrder" TO app_rw;
-- History and contracts are records: insert and read only.
GRANT SELECT, INSERT ON "QuotationEvent", "Contract" TO app_rw;

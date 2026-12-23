-- Invoices (receivables) from draft sales orders and manually recorded payments. Additive only.
-- Payments are financial records: insert-only for the app role. A correction is a reversal entry (negative amount)
-- that points at the original; at most one reversal per payment is enforced by a unique index.

ALTER TABLE "SalesOrder" ADD CONSTRAINT "SalesOrder_tenant_id_key" UNIQUE ("tenantId", "id");

CREATE TABLE "Invoice" (
  "id" TEXT PRIMARY KEY,
  "tenantId" TEXT NOT NULL,
  "number" TEXT NOT NULL,
  "salesOrderId" TEXT NOT NULL,
  "customerId" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "currency" TEXT NOT NULL,
  "amount" BIGINT NOT NULL CHECK ("amount" > 0),
  "issueDate" DATE NOT NULL,
  "dueDate" DATE NOT NULL CHECK ("dueDate" >= "issueDate"),
  -- Net of payments and reversals, maintained in the same row-locked transaction as each payment (for list filters).
  "paidAmount" BIGINT NOT NULL DEFAULT 0 CHECK ("paidAmount" >= 0 AND "paidAmount" <= "amount"),
  "cancelledAt" TIMESTAMP(3),
  "cancelledById" TEXT,
  "cancelReason" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdById" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedById" TEXT NOT NULL,
  UNIQUE ("tenantId", "id"),
  UNIQUE ("tenantId", "number"),
  FOREIGN KEY ("tenantId", "salesOrderId") REFERENCES "SalesOrder"("tenantId", "id"),
  FOREIGN KEY ("tenantId", "customerId") REFERENCES "Customer"("tenantId", "id")
);
CREATE INDEX "Invoice_tenant_created_idx" ON "Invoice" ("tenantId", "createdAt" DESC, "id" DESC);

CREATE TABLE "Payment" (
  "id" TEXT PRIMARY KEY,
  "tenantId" TEXT NOT NULL,
  "number" TEXT NOT NULL,
  "invoiceId" TEXT NOT NULL,
  "amount" BIGINT NOT NULL CHECK ("amount" <> 0),
  "currency" TEXT NOT NULL,
  "receivedOn" DATE NOT NULL,
  "method" TEXT NOT NULL CHECK ("method" IN ('bank_transfer','cash')),
  "reference" TEXT,
  "note" TEXT,
  "reversalOfId" TEXT,
  "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "recordedById" TEXT NOT NULL,
  UNIQUE ("tenantId", "id"),
  UNIQUE ("tenantId", "number"),
  UNIQUE ("tenantId", "reversalOfId"),
  CHECK (("reversalOfId" IS NULL AND "amount" > 0) OR ("reversalOfId" IS NOT NULL AND "amount" < 0)),
  FOREIGN KEY ("tenantId", "invoiceId") REFERENCES "Invoice"("tenantId", "id"),
  FOREIGN KEY ("tenantId", "reversalOfId") REFERENCES "Payment"("tenantId", "id")
);
CREATE INDEX "Payment_invoice_idx" ON "Payment" ("tenantId", "invoiceId", "recordedAt");

DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['Invoice','Payment'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($p$CREATE POLICY tenant_isolation ON %I USING ("tenantId" = current_setting('app.tenant_id', true)) WITH CHECK ("tenantId" = current_setting('app.tenant_id', true))$p$, t);
  END LOOP;
END $$;

GRANT SELECT, INSERT, UPDATE ON "Invoice" TO app_rw;
GRANT SELECT, INSERT ON "Payment" TO app_rw;

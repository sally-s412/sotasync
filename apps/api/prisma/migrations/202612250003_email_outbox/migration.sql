-- Email outbox, per-workspace suppression list and a cross-tenant dispatch index. Additive only.
-- A message is "sent" only when the configured provider accepted it (providerMessageId stored); without a provider
-- it stays queued. Messages and suppressions are never deleted: suppressions are lifted, messages keep their history.

CREATE TABLE "EmailMessage" (
  "id" TEXT PRIMARY KEY,
  "tenantId" TEXT NOT NULL,
  "toAddress" TEXT NOT NULL,
  "toName" TEXT,
  "subject" TEXT NOT NULL,
  "bodyText" TEXT NOT NULL,
  "entityType" TEXT CHECK ("entityType" IN ('customer','ticket','quotation','invoice')),
  "entityId" TEXT,
  "status" TEXT NOT NULL CHECK ("status" IN ('queued','sending','sent','failed','suppressed','blocked')),
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "nextAttemptAt" TIMESTAMP(3),
  "lastError" TEXT,
  "provider" TEXT,
  "providerMessageId" TEXT,
  "sentAt" TIMESTAMP(3),
  "version" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdById" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE ("tenantId", "id")
);
CREATE INDEX "EmailMessage_tenant_created_idx" ON "EmailMessage" ("tenantId", "createdAt" DESC, "id" DESC);
CREATE INDEX "EmailMessage_entity_idx" ON "EmailMessage" ("tenantId", "entityType", "entityId");

CREATE TABLE "EmailSuppression" (
  "id" TEXT PRIMARY KEY,
  "tenantId" TEXT NOT NULL,
  "address" TEXT NOT NULL,
  "reason" TEXT NOT NULL CHECK ("reason" IN ('bounce','complaint','unsubscribe','manual')),
  "note" TEXT,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdById" TEXT NOT NULL,
  "liftedAt" TIMESTAMP(3),
  "liftedById" TEXT,
  "liftReason" TEXT,
  UNIQUE ("tenantId", "id")
);
-- One active entry per address; lifted entries stay as history.
CREATE UNIQUE INDEX "EmailSuppression_active_key" ON "EmailSuppression" ("tenantId", "address") WHERE "active";

-- Dispatch index: lets the scheduled dispatcher find due work across workspaces without bypassing RLS on the
-- messages. Holds ids and times only (no addresses, no content). Rows are retired by clearing "dueAt".
CREATE TABLE "EmailDispatch" (
  "messageId" TEXT PRIMARY KEY,
  "tenantId" TEXT NOT NULL,
  "dueAt" TIMESTAMP(3)
);
CREATE INDEX "EmailDispatch_due_idx" ON "EmailDispatch" ("dueAt") WHERE "dueAt" IS NOT NULL;

DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['EmailMessage','EmailSuppression'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($p$CREATE POLICY tenant_isolation ON %I USING ("tenantId" = current_setting('app.tenant_id', true)) WITH CHECK ("tenantId" = current_setting('app.tenant_id', true))$p$, t);
  END LOOP;
END $$;

GRANT SELECT, INSERT, UPDATE ON "EmailMessage", "EmailSuppression", "EmailDispatch" TO app_rw;

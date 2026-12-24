-- Developer integrations: workspace API keys (hash only) and outbound webhooks with a delivery outbox. Additive only.

CREATE TABLE "ApiKey" (
  "id" TEXT PRIMARY KEY,
  "tenantId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "prefix" TEXT NOT NULL UNIQUE,
  "secretHash" TEXT NOT NULL,
  "scopes" TEXT[] NOT NULL,
  "ownerId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" TIMESTAMP(3),
  "lastUsedAt" TIMESTAMP(3),
  "revokedAt" TIMESTAMP(3),
  "revokedById" TEXT,
  UNIQUE ("tenantId", "id")
);
-- Routes a presented key to its workspace before RLS applies. Prefix and ids only; no secret material.
CREATE TABLE "ApiKeyRef" ("prefix" TEXT PRIMARY KEY, "tenantId" TEXT NOT NULL, "keyId" TEXT NOT NULL);

CREATE TABLE "Webhook" (
  "id" TEXT PRIMARY KEY,
  "tenantId" TEXT NOT NULL,
  "url" TEXT NOT NULL,
  "events" TEXT[] NOT NULL,
  "secretEnc" TEXT NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "consecutiveFailures" INTEGER NOT NULL DEFAULT 0,
  "disabledReason" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdById" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE ("tenantId", "id")
);

CREATE TABLE "WebhookDelivery" (
  "id" TEXT PRIMARY KEY,
  "tenantId" TEXT NOT NULL,
  "webhookId" TEXT NOT NULL,
  "event" TEXT NOT NULL,
  "payload" JSONB NOT NULL,
  "status" TEXT NOT NULL CHECK ("status" IN ('pending','delivering','delivered','failed')),
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "nextAttemptAt" TIMESTAMP(3),
  "lastStatusCode" INTEGER,
  "lastError" TEXT,
  "deliveredAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY ("tenantId", "webhookId") REFERENCES "Webhook" ("tenantId", "id")
);
CREATE INDEX "WebhookDelivery_hook_idx" ON "WebhookDelivery" ("tenantId", "webhookId", "createdAt" DESC);

-- Due-work index for the scheduled dispatcher (ids and times only), like EmailDispatch.
CREATE TABLE "WebhookDispatch" ("deliveryId" TEXT PRIMARY KEY, "tenantId" TEXT NOT NULL, "dueAt" TIMESTAMP(3));
CREATE INDEX "WebhookDispatch_due_idx" ON "WebhookDispatch" ("dueAt") WHERE "dueAt" IS NOT NULL;

DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['ApiKey','Webhook','WebhookDelivery'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($p$CREATE POLICY tenant_isolation ON %I USING ("tenantId" = current_setting('app.tenant_id', true)) WITH CHECK ("tenantId" = current_setting('app.tenant_id', true))$p$, t);
  END LOOP;
END $$;

GRANT SELECT, INSERT, UPDATE ON "ApiKey", "Webhook", "WebhookDelivery", "WebhookDispatch" TO app_rw;
GRANT SELECT, INSERT ON "ApiKeyRef" TO app_rw;

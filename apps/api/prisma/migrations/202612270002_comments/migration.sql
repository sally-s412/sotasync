-- Comments with @mentions on quotations, customers, opportunities and tickets.
-- Additive only; tenant isolation by RLS. A comment is never hard-deleted: the author may withdraw it (body cleared, deletedAt set).
CREATE TABLE "Comment" (
  "id" TEXT PRIMARY KEY,
  "tenantId" TEXT NOT NULL,
  "entityType" TEXT NOT NULL CHECK ("entityType" IN ('quotation','customer','opportunity','ticket')),
  "entityId" TEXT NOT NULL,
  "authorId" TEXT NOT NULL,
  "body" TEXT NOT NULL CHECK (char_length("body") <= 4000),
  "mentions" TEXT[] NOT NULL DEFAULT '{}',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deletedAt" TIMESTAMP(3)
);
CREATE INDEX "Comment_tenantId_entity_idx" ON "Comment" ("tenantId", "entityType", "entityId", "createdAt");
ALTER TABLE "Comment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Comment" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Comment" USING ("tenantId" = current_setting('app.tenant_id', true)) WITH CHECK ("tenantId" = current_setting('app.tenant_id', true));
GRANT SELECT, INSERT, UPDATE ON "Comment" TO app_rw;
-- Mention emails may relate to an opportunity: widen the outbox's related-record check (every existing row still passes).
ALTER TABLE "EmailMessage" DROP CONSTRAINT IF EXISTS "EmailMessage_entityType_check";
ALTER TABLE "EmailMessage" ADD CONSTRAINT "EmailMessage_entityType_check" CHECK ("entityType" IN ('customer','ticket','quotation','invoice','leave-request','opportunity'));

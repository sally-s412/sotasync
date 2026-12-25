-- Notification bell: when each member last opened their notifications. The notifications themselves are
-- computed from existing data (work waiting on the member) and the audit log (changes to their records).
-- Additive only; tenant isolation by RLS.
CREATE TABLE "NotificationState" (
  "tenantId" TEXT NOT NULL,
  "memberId" TEXT NOT NULL,
  "seenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("tenantId", "memberId")
);
ALTER TABLE "NotificationState" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "NotificationState" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "NotificationState" USING ("tenantId" = current_setting('app.tenant_id', true)) WITH CHECK ("tenantId" = current_setting('app.tenant_id', true));
GRANT SELECT, INSERT, UPDATE ON "NotificationState" TO app_rw;

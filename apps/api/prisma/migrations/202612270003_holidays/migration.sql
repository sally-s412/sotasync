-- Public holidays per workspace: leave requests do not count them as working days, and the team leave calendar shows them.
-- Additive only; tenant isolation by RLS. Removing a holiday deletes its row (it is configuration, not a record of work).
CREATE TABLE "Holiday" (
  "id" TEXT PRIMARY KEY,
  "tenantId" TEXT NOT NULL,
  "date" DATE NOT NULL,
  "name" TEXT NOT NULL CHECK (char_length("name") BETWEEN 1 AND 100),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE ("tenantId", "date")
);
ALTER TABLE "Holiday" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Holiday" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Holiday" USING ("tenantId" = current_setting('app.tenant_id', true)) WITH CHECK ("tenantId" = current_setting('app.tenant_id', true));
GRANT SELECT, INSERT, DELETE ON "Holiday" TO app_rw;

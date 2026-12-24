-- Platform side of the AI integration (docs/architecture/ai-integration-contract.md). Additive only.
-- No AI engine lives here: these tables record runs requested from the AI service, its callbacks, every tool call
-- it made on a user's behalf, and the human approvals that gate sensitive actions.

-- Per-workspace kill switch (off by default) and run quota.
CREATE TABLE "AiSettings" (
  "tenantId" TEXT PRIMARY KEY,
  "enabled" BOOLEAN NOT NULL DEFAULT false,
  "dailyRunLimit" INTEGER NOT NULL DEFAULT 200 CHECK ("dailyRunLimit" BETWEEN 0 AND 10000),
  "version" INTEGER NOT NULL DEFAULT 1,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedById" TEXT
);

CREATE TABLE "AiRun" (
  "id" TEXT PRIMARY KEY,
  "tenantId" TEXT NOT NULL,
  "capability" TEXT NOT NULL,
  "subjectType" TEXT NOT NULL CHECK ("subjectType" IN ('customer','opportunity','ticket','quotation')),
  "subjectId" TEXT NOT NULL,
  "input" JSONB NOT NULL DEFAULT '{}',
  "status" TEXT NOT NULL CHECK ("status" IN ('requested','queued','running','succeeded','failed','cancelled')),
  "externalRunId" TEXT,
  "output" JSONB,
  "usage" JSONB,
  "error" TEXT,
  "lastSeq" INTEGER NOT NULL DEFAULT 0,
  "requestedById" TEXT NOT NULL,
  "requestedByUserId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completedAt" TIMESTAMP(3),
  "version" INTEGER NOT NULL DEFAULT 1,
  UNIQUE ("tenantId", "id")
);
CREATE INDEX "AiRun_subject_idx" ON "AiRun" ("tenantId", "subjectType", "subjectId", "createdAt" DESC);
CREATE INDEX "AiRun_requester_idx" ON "AiRun" ("tenantId", "requestedById", "createdAt" DESC);

-- Callback receipts: idempotent by (run, seq). Insert-only.
CREATE TABLE "AiRunEvent" (
  "tenantId" TEXT NOT NULL,
  "runId" TEXT NOT NULL,
  "seq" INTEGER NOT NULL,
  "status" TEXT NOT NULL,
  "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("runId", "seq"),
  FOREIGN KEY ("tenantId", "runId") REFERENCES "AiRun" ("tenantId", "id")
);

-- Every tool call the AI service made with a delegation. Arguments are stored redacted. Insert-only.
CREATE TABLE "AiToolCall" (
  "id" TEXT PRIMARY KEY,
  "tenantId" TEXT NOT NULL,
  "runId" TEXT NOT NULL,
  "tool" TEXT NOT NULL,
  "args" JSONB NOT NULL DEFAULT '{}',
  "decision" TEXT NOT NULL CHECK ("decision" IN ('allowed','denied','error')),
  "reason" TEXT,
  "resultRef" TEXT,
  "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY ("tenantId", "runId") REFERENCES "AiRun" ("tenantId", "id")
);
CREATE INDEX "AiToolCall_run_idx" ON "AiToolCall" ("tenantId", "runId", "at");

-- Sensitive actions proposed by the AI service wait here for a person. Decided once; never deleted.
CREATE TABLE "HumanApproval" (
  "id" TEXT PRIMARY KEY,
  "tenantId" TEXT NOT NULL,
  "runId" TEXT NOT NULL,
  "kind" TEXT NOT NULL CHECK ("kind" IN ('mail.send')),
  "payload" JSONB NOT NULL,
  "status" TEXT NOT NULL CHECK ("status" IN ('pending','approved','rejected')),
  "assigneeId" TEXT NOT NULL,
  "decidedById" TEXT,
  "decidedAt" TIMESTAMP(3),
  "reason" TEXT,
  "resultRef" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "version" INTEGER NOT NULL DEFAULT 1,
  FOREIGN KEY ("tenantId", "runId") REFERENCES "AiRun" ("tenantId", "id")
);
CREATE INDEX "HumanApproval_assignee_idx" ON "HumanApproval" ("tenantId", "assigneeId", "status");

-- Callback routing: run id → workspace, so a signed callback can be applied under RLS. Ids only.
CREATE TABLE "AiRunRef" (
  "runId" TEXT PRIMARY KEY,
  "tenantId" TEXT NOT NULL
);

DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['AiSettings','AiRun','AiRunEvent','AiToolCall','HumanApproval'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($p$CREATE POLICY tenant_isolation ON %I USING ("tenantId" = current_setting('app.tenant_id', true)) WITH CHECK ("tenantId" = current_setting('app.tenant_id', true))$p$, t);
  END LOOP;
END $$;

GRANT SELECT, INSERT, UPDATE ON "AiSettings", "AiRun", "HumanApproval" TO app_rw;
GRANT SELECT, INSERT ON "AiRunEvent", "AiToolCall", "AiRunRef" TO app_rw;

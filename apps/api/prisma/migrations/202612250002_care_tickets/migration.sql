-- Customer care: tickets with SLA clocks, an insert-only event log and a per-workspace SLA policy. Additive only.
-- SLA targets are per-workspace configuration (docs/architecture/sla-policy-proposal.md, defaults pending PO approval).
-- Clocks run on elapsed time; a business-hours calendar is a later step (documented limitation).

CREATE TABLE "SlaPolicy" (
  "tenantId" TEXT PRIMARY KEY,
  -- {"P1":{"firstResponseMin":60,"resolutionMin":240}, ...}
  "targets" JSONB NOT NULL,
  "reopenWindowDays" INTEGER NOT NULL DEFAULT 7 CHECK ("reopenWindowDays" BETWEEN 0 AND 90),
  "version" INTEGER NOT NULL DEFAULT 1,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedById" TEXT NOT NULL
);

CREATE TABLE "Ticket" (
  "id" TEXT PRIMARY KEY,
  "tenantId" TEXT NOT NULL,
  "number" TEXT NOT NULL,
  "customerId" TEXT NOT NULL,
  "subject" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "channel" TEXT NOT NULL CHECK ("channel" IN ('email','phone','chat','portal','other')),
  "priority" TEXT NOT NULL CHECK ("priority" IN ('P1','P2','P3','P4')),
  "status" TEXT NOT NULL DEFAULT 'open' CHECK ("status" IN ('open','in_progress','waiting_customer','resolved','closed')),
  "assigneeId" TEXT,
  "firstResponseDue" TIMESTAMP(3) NOT NULL,
  "firstRespondedAt" TIMESTAMP(3),
  "resolutionDue" TIMESTAMP(3) NOT NULL,
  "pausedAt" TIMESTAMP(3),
  "resolvedAt" TIMESTAMP(3),
  "resolution" TEXT,
  "reopenCount" INTEGER NOT NULL DEFAULT 0,
  "version" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdById" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedById" TEXT NOT NULL,
  UNIQUE ("tenantId", "id"),
  UNIQUE ("tenantId", "number"),
  FOREIGN KEY ("tenantId", "customerId") REFERENCES "Customer"("tenantId", "id")
);
CREATE INDEX "Ticket_tenant_created_idx" ON "Ticket" ("tenantId", "createdAt" DESC, "id" DESC);
CREATE INDEX "Ticket_open_idx" ON "Ticket" ("tenantId", "status", "resolutionDue");

CREATE TABLE "TicketEvent" (
  "id" TEXT PRIMARY KEY,
  "tenantId" TEXT NOT NULL,
  "ticketId" TEXT NOT NULL,
  "kind" TEXT NOT NULL CHECK ("kind" IN ('created','reply','note','status','assign','priority')),
  "public" BOOLEAN NOT NULL DEFAULT false,
  "body" TEXT,
  "data" JSONB,
  "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "byId" TEXT NOT NULL,
  FOREIGN KEY ("tenantId", "ticketId") REFERENCES "Ticket"("tenantId", "id")
);
CREATE INDEX "TicketEvent_ticket_idx" ON "TicketEvent" ("tenantId", "ticketId", "at");

DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['SlaPolicy','Ticket','TicketEvent'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($p$CREATE POLICY tenant_isolation ON %I USING ("tenantId" = current_setting('app.tenant_id', true)) WITH CHECK ("tenantId" = current_setting('app.tenant_id', true))$p$, t);
  END LOOP;
END $$;

GRANT SELECT, INSERT, UPDATE ON "SlaPolicy", "Ticket" TO app_rw;
GRANT SELECT, INSERT ON "TicketEvent" TO app_rw;

/**
 * Business dashboard (draft contract dashboard.yaml): figures computed from the workspace's own records on every
 * request, under RLS. A section is returned only when the module is enabled and the member may read that data,
 * so a viewer without invoice access never receives receivable figures. Periods use the workspace time zone.
 */
import { Controller, Get, Req } from '@nestjs/common';
import type { Request } from 'express';
import { requireTenant } from '../platform/auth.js';
import { withTenant, type Tx } from '../platform/db.js';
import { todayIn } from '../platform/present.js';

const n = (x: unknown) => Number(x ?? 0);
type Row = Record<string, unknown>;

async function sales(tx: Tx, tz: string) {
  const [stages, won, closed] = await Promise.all([
    tx.$queryRaw<Row[]>`SELECT stage, count(*)::int AS count, coalesce(sum(amount),0)::bigint AS amount FROM "Opportunity" GROUP BY stage`,
    tx.$queryRaw<Row[]>`SELECT count(*)::int AS count, coalesce(sum(amount),0)::bigint AS amount FROM "Opportunity"
      WHERE stage = 'won' AND "closedAt" >= (date_trunc('month', now() AT TIME ZONE ${tz}) AT TIME ZONE ${tz})`,
    tx.$queryRaw<Row[]>`SELECT count(*) FILTER (WHERE stage='won')::int AS won, count(*)::int AS closed FROM "Opportunity"
      WHERE stage IN ('won','lost') AND "closedAt" >= now() - interval '90 days'`,
  ]);
  const open = stages.filter((s) => !['won', 'lost'].includes(String(s.stage)));
  return {
    openPipeline: { count: open.reduce((a, s) => a + n(s.count), 0), amount: open.reduce((a, s) => a + n(s.amount), 0) },
    byStage: ['new', 'discovery', 'proposal', 'negotiation', 'won', 'lost'].map((stage) => { const s = stages.find((x) => x.stage === stage); return { stage, count: n(s?.count), amount: n(s?.amount) }; }),
    wonThisMonth: { count: n(won[0]?.count), amount: n(won[0]?.amount) },
    winRate90d: n(closed[0]?.closed) ? Math.round((100 * n(closed[0]?.won)) / n(closed[0]?.closed)) : null,
  };
}
async function quotations(tx: Tx, tz: string) {
  const [r] = await tx.$queryRaw<Row[]>`SELECT
      count(*) FILTER (WHERE status='pending_approval')::int AS pending, coalesce(sum("grandTotal") FILTER (WHERE status='pending_approval'),0)::bigint AS "pendingAmount",
      count(*) FILTER (WHERE status='approved' AND "deliveryStatus"='sent')::int AS "awaitingCustomer",
      count(*) FILTER (WHERE "customerResponse"->>'decision'='accepted' AND ("customerResponse"->>'at')::timestamptz >= (date_trunc('month', now() AT TIME ZONE ${tz}) AT TIME ZONE ${tz}))::int AS "acceptedThisMonth",
      coalesce(sum("grandTotal") FILTER (WHERE "customerResponse"->>'decision'='accepted' AND ("customerResponse"->>'at')::timestamptz >= (date_trunc('month', now() AT TIME ZONE ${tz}) AT TIME ZONE ${tz})),0)::bigint AS "acceptedAmount"
    FROM "Quotation"`;
  return { pendingApproval: { count: n(r.pending), amount: n(r.pendingAmount) }, awaitingCustomer: n(r.awaitingCustomer), acceptedThisMonth: { count: n(r.acceptedThisMonth), amount: n(r.acceptedAmount) } };
}
async function receivables(tx: Tx, today: string) {
  const [[r], months] = await Promise.all([
    tx.$queryRaw<Row[]>`SELECT coalesce(sum(amount - "paidAmount"),0)::bigint AS outstanding,
        coalesce(sum(amount - "paidAmount") FILTER (WHERE "dueDate" < ${today}::date),0)::bigint AS overdue,
        count(*) FILTER (WHERE "dueDate" < ${today}::date AND amount > "paidAmount")::int AS "overdueCount"
      FROM "Invoice" WHERE "cancelledAt" IS NULL`,
    tx.$queryRaw<Row[]>`SELECT to_char(date_trunc('month', "receivedOn"), 'YYYY-MM') AS month, coalesce(sum(amount),0)::bigint AS amount
      FROM "Payment" WHERE "receivedOn" >= date_trunc('month', ${today}::date) - interval '5 months' GROUP BY 1`,
  ]);
  const start = new Date(`${today.slice(0, 7)}-01T00:00:00Z`);
  const series = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() - 5 + i, 1)); const month = d.toISOString().slice(0, 7);
    return { month, collected: n(months.find((m) => m.month === month)?.amount) };
  });
  return { outstanding: n(r.outstanding), overdue: { amount: n(r.overdue), count: n(r.overdueCount) }, collectedThisMonth: series[5].collected, collectedByMonth: series };
}
async function activities(tx: Tx, memberId: string, tz: string) {
  const [r] = await tx.$queryRaw<Row[]>`SELECT
      count(*) FILTER (WHERE "dueAt" < now())::int AS overdue,
      count(*) FILTER (WHERE ("dueAt" AT TIME ZONE ${tz})::date = (now() AT TIME ZONE ${tz})::date)::int AS today,
      count(*) FILTER (WHERE "ownerId" = ${memberId} AND "dueAt" < now() + interval '1 day')::int AS "mineDue"
    FROM "Activity" WHERE status = 'planned'`;
  return { overdue: n(r.overdue), dueToday: n(r.today), mineDueSoon: n(r.mineDue) };
}
async function leads(tx: Tx, tz: string) {
  const [r] = await tx.$queryRaw<Row[]>`SELECT
      count(*) FILTER (WHERE "createdAt" >= (date_trunc('month', now() AT TIME ZONE ${tz}) AT TIME ZONE ${tz}))::int AS "newThisMonth",
      count(*) FILTER (WHERE status IN ('new','qualified'))::int AS open,
      count(*) FILTER (WHERE status = 'converted' AND "updatedAt" >= now() - interval '90 days')::int AS converted90d
    FROM "Lead"`;
  return { newThisMonth: n(r.newThisMonth), open: n(r.open), converted90d: n(r.converted90d) };
}
async function care(tx: Tx) {
  const [r] = await tx.$queryRaw<Row[]>`SELECT count(*)::int AS active,
      count(*) FILTER (WHERE ("pausedAt" IS NULL AND "resolutionDue" < now()) OR ("firstRespondedAt" IS NULL AND "firstResponseDue" < now()))::int AS breached,
      count(*) FILTER (WHERE priority = 'P1')::int AS p1, count(*) FILTER (WHERE "assigneeId" IS NULL)::int AS unassigned
    FROM "Ticket" WHERE status IN ('open','in_progress','waiting_customer')`;
  return { active: n(r.active), breached: n(r.breached), urgent: n(r.p1), unassigned: n(r.unassigned) };
}

@Controller('dashboard')
export class DashboardController {
  @Get()
  async get(@Req() req: Request) {
    const c = await requireTenant(req, { permission: 'dashboard:read' });
    const can = (p: string, m: string) => c.permissions.includes(p) && c.modules.includes(m as never);
    const tz = c.timeZone; const today = todayIn(tz);
    return withTenant(c.tenantId, async (tx) => ({
      generatedAt: new Date().toISOString(), timeZone: tz, today, currency: 'VND',
      leads: can('lead:read', 'crm') ? await leads(tx, tz) : null,
      sales: can('opportunity:read', 'crm') ? await sales(tx, tz) : null,
      activities: can('activity:read', 'crm') ? await activities(tx, c.memberId, tz) : null,
      quotations: can('quotation:read', 'sales') ? await quotations(tx, tz) : null,
      receivables: can('invoice:read', 'sales') ? await receivables(tx, today) : null,
      care: can('ticket:read', 'care') ? await care(tx) : null,
    }));
  }
}

/**
 * Platform side of the AI integration (contract docs/architecture/ai-integration-contract.md, draft ai.yaml).
 * The platform records runs, mints a short-lived delegation per run, verifies signed callbacks, serves read tools
 * that apply the delegated user's current permissions, and holds sensitive actions for a person to approve.
 * The AI engine (models, prompts, tool selection) belongs to the AI service and is not implemented here.
 */
import { Body, Controller, Get, Param, Patch, Post, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import type { AiRun as RunRow, HumanApproval as ApprovalRow } from '../generated/prisma/client.js';
import { aiConfig, bearerIs, cancelRun, mintDelegation, readDelegation, startRun, verifyCallback } from '../platform/ai-link.js';
import { audit } from '../platform/audit.js';
import { requireTenant, type TenantCtx } from '../platform/auth.js';
import { db, isUniqueViolation, withTenant, type Tx } from '../platform/db.js';
import { idempotent } from '../platform/idempotency.js';
import { newId } from '../platform/ids.js';
import { employeeRefs, splitAction } from '../platform/present.js';
import { problems } from '../platform/problem.js';
import { permissionsOf } from '../platform/rbac.js';
import { idempotencyKey, ifMatch, V } from '../platform/validate.js';
import { deliver, enqueueEmail } from './email.controller.js';

export const CAPABILITIES = ['summary', 'draft_email', 'suggest_followups'] as const;
const SUBJECTS = { customer: 'customer:read', opportunity: 'opportunity:read', ticket: 'ticket:read', quotation: 'quotation:read' } as const;
type SubjectType = keyof typeof SUBJECTS;
const TERMINAL = ['succeeded', 'failed', 'cancelled'];
const RUN_STATES = ['queued', 'running', 'succeeded', 'failed', 'cancelled'] as const;
const MAX_OUTPUT_BYTES = 64 * 1024;

async function settingsOf(tx: Tx, tenantId: string) {
  const s = await tx.aiSettings.findUnique({ where: { tenantId } });
  return s ?? { tenantId, enabled: false, dailyRunLimit: 200, version: 0, updatedAt: null as Date | null, updatedById: null as string | null };
}

async function presentRuns(tx: Tx, rows: RunRow[]) {
  const ref = await employeeRefs(tx, rows[0]?.tenantId ?? '', rows.map((r) => r.requestedById));
  return rows.map((r) => ({
    id: r.id, capability: r.capability, subject: { type: r.subjectType, id: r.subjectId }, status: r.status, output: r.output ?? null,
    usage: r.usage ?? null, error: r.error, requestedBy: ref(r.requestedById), createdAt: r.createdAt.toISOString(), completedAt: r.completedAt?.toISOString() ?? null,
  }));
}
async function presentApprovals(tx: Tx, rows: ApprovalRow[]) {
  const ref = await employeeRefs(tx, rows[0]?.tenantId ?? '', rows.flatMap((a) => [a.assigneeId, a.decidedById]));
  return rows.map((a) => ({
    id: a.id, runId: a.runId, kind: a.kind, payload: a.payload, status: a.status, assignee: ref(a.assigneeId),
    decidedBy: a.decidedById ? ref(a.decidedById) : null, decidedAt: a.decidedAt?.toISOString() ?? null, reason: a.reason, resultRef: a.resultRef, createdAt: a.createdAt.toISOString(), version: a.version,
  }));
}

async function subjectExists(tx: Tx, type: SubjectType, id: string) {
  const w = { where: { id }, select: { id: true } };
  return !!(type === 'customer' ? await tx.customer.findUnique(w) : type === 'opportunity' ? await tx.opportunity.findUnique(w)
    : type === 'ticket' ? await tx.ticket.findUnique(w) : await tx.quotation.findUnique(w));
}

/* ------------------------------------------------------------------ settings, status */

@Controller('ai')
export class AiController {
  @Get('settings')
  async settings(@Req() req: Request) {
    const c = await requireTenant(req);
    const s = await withTenant(c.tenantId, (tx) => settingsOf(tx, c.tenantId));
    return { connected: aiConfig().configured, enabled: s.enabled, dailyRunLimit: s.dailyRunLimit, capabilities: [...CAPABILITIES], version: s.version };
  }

  @Patch('settings')
  async updateSettings(@Req() req: Request, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const c = await requireTenant(req, { permission: 'workspace:settings' });
    const version = ifMatch(req.header('if-match'));
    const v = new V(body);
    const enabled = v.has('enabled') ? v.bool('enabled') : undefined;
    const limit = v.obj.dailyRunLimit;
    if (limit !== undefined && (!Number.isInteger(limit) || (limit as number) < 0 || (limit as number) > 10000)) v.fail('dailyRunLimit', 'range', 'Từ 0 đến 10000.');
    v.done();
    const s = await withTenant(c.tenantId, async (tx) => {
      const before = await settingsOf(tx, c.tenantId);
      if (before.version !== version) throw problems.versionMismatch();
      const data = { enabled: enabled ?? before.enabled, dailyRunLimit: (limit as number | undefined) ?? before.dailyRunLimit, updatedAt: new Date(), updatedById: c.memberId };
      if (before.version === 0) await tx.aiSettings.create({ data: { tenantId: c.tenantId, ...data } });
      else if ((await tx.aiSettings.updateMany({ where: { tenantId: c.tenantId, version }, data: { ...data, version: { increment: 1 } } })).count !== 1) throw problems.versionMismatch();
      const after = await settingsOf(tx, c.tenantId);
      await audit(tx, { tenantId: c.tenantId, actorUserId: c.userId, action: 'ai.settings_updated', entity: 'ai_settings', entityId: c.tenantId, before: { enabled: before.enabled, dailyRunLimit: before.dailyRunLimit }, after: { enabled: after.enabled, dailyRunLimit: after.dailyRunLimit }, requestId: c.requestId });
      return after;
    });
    res.setHeader('ETag', `"${s.version}"`);
    return { connected: aiConfig().configured, enabled: s.enabled, dailyRunLimit: s.dailyRunLimit, capabilities: [...CAPABILITIES], version: s.version };
  }

  /* ---------------------------------------------------------------- runs */

  @Get('runs')
  async runs(@Req() req: Request, @Query() q: Record<string, string | undefined>) {
    const c = await requireTenant(req, { permission: 'ai:use' });
    const all = c.permissions.includes('audit:read');
    return withTenant(c.tenantId, async (tx) => {
      const rows = await tx.aiRun.findMany({
        where: { ...(all ? {} : { requestedById: c.memberId }), ...(q.subjectType ? { subjectType: q.subjectType } : {}), ...(q.subjectId ? { subjectId: q.subjectId } : {}) },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 50,
      });
      return { items: await presentRuns(tx, rows) };
    });
  }

  @Get('runs/:id')
  async run(@Req() req: Request, @Param('id') id: string) {
    const c = await requireTenant(req, { permission: 'ai:use' });
    return withTenant(c.tenantId, async (tx) => {
      const r = await tx.aiRun.findUnique({ where: { id } });
      if (!r || (r.requestedById !== c.memberId && !c.permissions.includes('audit:read'))) throw problems.notFound('Lượt chạy AI');
      const calls = await tx.aiToolCall.findMany({ where: { runId: id }, orderBy: { at: 'asc' } });
      return { ...(await presentRuns(tx, [r]))[0], toolCalls: calls.map((t) => ({ tool: t.tool, decision: t.decision, reason: t.reason, at: t.at.toISOString() })) };
    });
  }

  @Post('runs')
  async start(@Req() req: Request, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const c = await requireTenant(req, { permission: 'ai:use' });
    const key = idempotencyKey(req.header('idempotency-key'), true);
    const v = new V(body);
    const capability = v.oneOf('capability', CAPABILITIES);
    const subject = v.object('subject');
    const subjectType = subject && (Object.keys(SUBJECTS).includes(String(subject.type)) ? (subject.type as SubjectType) : v.fail('subject.type', 'enum', `Giá trị hợp lệ: ${Object.keys(SUBJECTS).join(', ')}.`));
    const subjectId = subject && (typeof subject.id === 'string' && subject.id ? subject.id : v.fail('subject.id', 'required', 'Bắt buộc nhập.'));
    const instructions = v.str('instructions', { max: 1000, nullable: true }) ?? null;
    v.done();
    if (!aiConfig().configured) throw problems.unavailable('AI_NOT_CONFIGURED', 'Chưa kết nối dịch vụ AI cho môi trường này.');
    if (!c.permissions.includes(SUBJECTS[subjectType!])) throw problems.forbidden();
    const input = { capability, subject: { type: subjectType, id: subjectId }, instructions };
    const out = await idempotent<{ id: string }>({ key, scope: `ai.run:${c.tenantId}`, actorId: c.userId, fingerprint: input }, (run) => withTenant(c.tenantId, run), async (tx) => {
      const s = await settingsOf(tx, c.tenantId);
      if (!s.enabled) throw problems.conflict('AI_DISABLED', 'Trợ lý AI đang tắt cho không gian làm việc này.');
      if (!(await subjectExists(tx, subjectType!, subjectId!))) throw problems.notFound('Bản ghi');
      const used = await tx.aiRun.count({ where: { createdAt: { gte: new Date(Date.now() - 24 * 3600_000) } } });
      if (used >= s.dailyRunLimit) throw problems.conflict('AI_QUOTA_EXCEEDED', 'Đã dùng hết hạn mức lượt AI trong ngày của không gian làm việc.');
      const id = newId('air');
      await tx.aiRun.create({ data: { id, tenantId: c.tenantId, capability: capability!, subjectType: subjectType!, subjectId: subjectId!, input: { instructions }, status: 'requested', requestedById: c.memberId, requestedByUserId: c.userId } });
      await tx.aiRunRef.create({ data: { runId: id, tenantId: c.tenantId } });
      await audit(tx, { tenantId: c.tenantId, actorUserId: c.userId, action: 'ai.run_requested', entity: 'ai_run', entityId: id, after: input, requestId: c.requestId });
      return { status: 201, body: { id } };
    });
    if (out.status === 201) await dispatchRun(req, c, out.body.id);
    res.status(out.status);
    return withTenant(c.tenantId, async (tx) => (await presentRuns(tx, [await tx.aiRun.findUniqueOrThrow({ where: { id: out.body.id } })]))[0]);
  }

  /** `POST /ai/runs/{id}:cancel` */
  @Post('runs/:ref')
  async runAction(@Req() req: Request, @Param('ref') ref: string, @Res({ passthrough: true }) res: Response) {
    const [id, verb] = splitAction(ref);
    if (verb !== 'cancel') throw problems.notFound('Thao tác');
    const c = await requireTenant(req, { permission: 'ai:use' });
    const r = await withTenant(c.tenantId, async (tx) => {
      const cur = await tx.aiRun.findUnique({ where: { id } });
      if (!cur || cur.requestedById !== c.memberId) throw problems.notFound('Lượt chạy AI');
      if (TERMINAL.includes(cur.status)) throw problems.conflict('AI_RUN_FINISHED', 'Lượt chạy đã kết thúc.');
      const row = await tx.aiRun.update({ where: { id }, data: { status: 'cancelled', completedAt: new Date(), updatedAt: new Date(), version: { increment: 1 } } });
      await audit(tx, { tenantId: c.tenantId, actorUserId: c.userId, action: 'ai.run_cancelled', entity: 'ai_run', entityId: id, requestId: c.requestId });
      return row;
    });
    if (r.externalRunId) await cancelRun(r.externalRunId);
    res.status(200);
    return withTenant(c.tenantId, async (tx) => (await presentRuns(tx, [r]))[0]);
  }

  /* ---------------------------------------------------------------- approvals */

  @Get('approvals')
  async approvals(@Req() req: Request, @Query('status') status?: string) {
    const c = await requireTenant(req, { permission: 'ai:use' });
    return withTenant(c.tenantId, async (tx) => ({
      items: await presentApprovals(tx, await tx.humanApproval.findMany({
        where: { ...(c.permissions.includes('audit:read') ? {} : { assigneeId: c.memberId }), ...(status ? { status } : {}) }, orderBy: { createdAt: 'desc' }, take: 100 })),
    }));
  }

  /** `POST /ai/approvals/{id}:approve` (optionally with edited subject/body) and `:reject` (reason required). */
  @Post('approvals/:ref')
  async decide(@Req() req: Request, @Param('ref') ref: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const [id, verb] = splitAction(ref);
    if (verb !== 'approve' && verb !== 'reject') throw problems.notFound('Thao tác');
    const c = await requireTenant(req, { permission: verb === 'approve' ? 'email:send' : 'ai:use' });
    const version = ifMatch(req.header('if-match'));
    const v = new V(body ?? {});
    const subject = verb === 'approve' ? v.str('subject', { max: 200 }) : undefined;
    const text = verb === 'approve' ? v.str('body', { max: 20000 }) : undefined;
    const reason = verb === 'reject' ? v.str('reason', { required: true, min: 3, max: 500 }) : undefined;
    v.done();
    let emailId: string | null = null;
    const a = await withTenant(c.tenantId, async (tx) => {
      const cur = await tx.humanApproval.findUnique({ where: { id } });
      if (!cur || cur.assigneeId !== c.memberId) throw problems.notFound('Yêu cầu duyệt');
      if (cur.status !== 'pending') throw problems.conflict('APPROVAL_DECIDED', 'Yêu cầu này đã được xử lý.');
      if (cur.version !== version) throw problems.versionMismatch();
      const p = cur.payload as { customerId: string; to: string; toName: string | null; subject: string; body: string };
      if (verb === 'approve') {
        const m = await enqueueEmail(tx, c, { to: p.to, toName: p.toName, subject: subject ?? p.subject, body: text ?? p.body, entityType: 'customer', entityId: p.customerId });
        emailId = m.id;
      }
      const row = await tx.humanApproval.update({ where: { id }, data: { status: verb === 'approve' ? 'approved' : 'rejected', decidedById: c.memberId, decidedAt: new Date(), reason: reason ?? null, resultRef: emailId ? `email:${emailId}` : null, version: { increment: 1 } } });
      await audit(tx, { tenantId: c.tenantId, actorUserId: c.userId, action: `ai.approval_${row.status}`, entity: 'human_approval', entityId: id, after: { runId: row.runId, kind: row.kind, edited: !!(subject || text), resultRef: row.resultRef, reason }, requestId: c.requestId });
      return row;
    });
    if (emailId) await deliver(c.tenantId, emailId);
    res.status(200);
    return withTenant(c.tenantId, async (tx) => (await presentApprovals(tx, [a]))[0]);
  }
}

/** Hands a recorded run to the AI service (outside the request transaction) and records the outcome. */
async function dispatchRun(req: Request, c: TenantCtx, id: string) {
  const run = await withTenant(c.tenantId, (tx) => tx.aiRun.findUniqueOrThrow({ where: { id } }));
  const base = process.env.PUBLIC_API_URL?.replace(/\/+$/, '') || `${req.protocol}://${req.get('host')}`;
  const r = await startRun({
    runId: id, capability: run.capability, subject: { type: run.subjectType, id: run.subjectId }, input: run.input, locale: 'vi-VN',
    delegation: { token: mintDelegation({ t: c.tenantId, u: c.userId, m: c.memberId, r: id }), tenantId: c.tenantId, userId: c.userId, requestId: c.requestId, permissions: c.permissions },
    callbackUrl: `${base}/api/v1/ai/callbacks/runs`, toolsUrl: `${base}/api/v1/ai/tools`,
  });
  await withTenant(c.tenantId, async (tx) => {
    await tx.aiRun.update({ where: { id }, data: r.ok ? { status: 'queued', externalRunId: r.externalRunId, updatedAt: new Date(), version: { increment: 1 } }
      : { status: 'failed', error: `Không khởi chạy được trên dịch vụ AI (${r.error}).`, completedAt: new Date(), updatedAt: new Date(), version: { increment: 1 } } });
    await audit(tx, { tenantId: c.tenantId, actorUserId: null, action: r.ok ? 'ai.run_queued' : 'ai.run_failed', entity: 'ai_run', entityId: id, after: r.ok ? { externalRunId: r.externalRunId } : { error: r.error } });
  });
}

/* ------------------------------------------------------------------ AI service → platform */

@Controller('ai/callbacks')
export class AiCallbackController {
  @Post('runs')
  async callback(@Req() req: Request & { rawBody?: Buffer }, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    if (!verifyCallback(req.header('x-sotasync-signature'), req.rawBody)) throw problems.unauthorized();
    const v = new V(body);
    const runId = v.str('runId', { required: true, max: 64 });
    const externalRunId = v.str('externalRunId', { required: true, max: 200 });
    const status = v.oneOf('status', RUN_STATES);
    const seq = v.obj.seq;
    if (!Number.isInteger(seq) || (seq as number) < 1) v.fail('seq', 'type', 'Số nguyên dương.');
    const error = v.str('error', { max: 1000, nullable: true }) ?? null;
    if (v.obj.output !== undefined && Buffer.byteLength(JSON.stringify(v.obj.output)) > MAX_OUTPUT_BYTES) v.fail('output', 'too_large', 'Kết quả quá lớn.');
    v.done();
    const ref = await db().aiRunRef.findUnique({ where: { runId: runId! } });
    if (!ref) throw problems.notFound('Lượt chạy AI');
    const applied = await withTenant(ref.tenantId, async (tx) => {
      const run = await tx.aiRun.findUniqueOrThrow({ where: { id: runId! } });
      if (run.externalRunId !== externalRunId) throw problems.conflict('AI_RUN_MISMATCH', 'externalRunId không khớp.');
      try { await tx.aiRunEvent.create({ data: { tenantId: ref.tenantId, runId: runId!, seq: seq as number, status: status! } }); }
      catch (e) { if (isUniqueViolation(e)) return 'duplicate'; throw e; }
      if (TERMINAL.includes(run.status) || (seq as number) <= run.lastSeq) return 'stale';
      const done = TERMINAL.includes(status!);
      const usage = v.obj.usage && typeof v.obj.usage === 'object' ? v.obj.usage as object : undefined;
      await tx.aiRun.update({ where: { id: runId! }, data: { status: status!, lastSeq: seq as number, updatedAt: new Date(), version: { increment: 1 },
        ...(v.obj.output !== undefined ? { output: v.obj.output as object } : {}), ...(usage ? { usage } : {}), ...(error ? { error } : {}), ...(done ? { completedAt: new Date() } : {}) } });
      if (done) await audit(tx, { tenantId: ref.tenantId, actorUserId: null, action: `ai.run_${status}`, entity: 'ai_run', entityId: runId!, after: { usage, error } });
      return 'applied';
    });
    res.status(200);
    return { result: applied };
  }
}

type ToolCtx = { tenantId: string; memberId: string; userId: string; permissions: string[]; runId: string; requestId: string };
type Tool = { permission: string[]; run: (tx: Tx, x: ToolCtx, args: Record<string, unknown>) => Promise<{ result: unknown; ref?: string }> };
const money = (n: bigint, currency = 'VND') => ({ amount: Number(n), currency });
const argStr = (args: Record<string, unknown>, k: string) => {
  const s = args[k];
  if (typeof s !== 'string' || !s.trim()) throw problems.validation([{ field: `args.${k}`, code: 'required', message: 'Bắt buộc nhập.' }]);
  return s.trim().slice(0, 200);
};

/** Read tools return minimised fields (no contact details); every result respects the delegated user's permissions. */
const TOOLS: Record<string, Tool> = {
  'crm.get_account_overview': { permission: ['customer:read'], run: async (tx, x, a) => {
    const id = argStr(a, 'customerId');
    const cus = await tx.customer.findUnique({ where: { id } });
    if (!cus) throw problems.notFound('Khách hàng');
    const can = (p: string) => x.permissions.includes(p);
    const [opps, acts, tickets] = await Promise.all([
      can('opportunity:read') ? tx.opportunity.findMany({ where: { customerId: id }, orderBy: { updatedAt: 'desc' }, take: 10 }) : [],
      can('activity:read') ? tx.activity.findMany({ where: { customerId: id }, orderBy: { dueAt: 'desc' }, take: 10 }) : [],
      can('ticket:read') ? tx.ticket.findMany({ where: { customerId: id, status: { notIn: ['closed'] } }, orderBy: { createdAt: 'desc' }, take: 10 }) : [],
    ]);
    return { result: {
      customer: { id: cus.id, name: cus.name, industry: cus.industry, city: cus.city, pipelineStage: cus.pipelineStage, hasContactEmail: !!(cus.primaryContact as { email?: string } | null)?.email },
      opportunities: can('opportunity:read') ? opps.map((o) => ({ id: o.id, title: o.title, stage: o.stage, amount: money(o.amount), expectedClose: o.expectedClose?.toISOString().slice(0, 10) ?? null })) : null,
      activities: can('activity:read') ? acts.map((t) => ({ id: t.id, kind: t.kind, subject: t.subject, status: t.status, dueAt: t.dueAt.toISOString(), result: t.result })) : null,
      openTickets: can('ticket:read') ? tickets.map((t) => ({ id: t.id, number: t.number, subject: t.subject, priority: t.priority, status: t.status })) : null,
    } };
  } },
  'crm.search': { permission: [], run: async (tx, x, a) => {
    const q = argStr(a, 'query');
    const can = (p: string) => x.permissions.includes(p);
    if (!can('customer:read') && !can('lead:read')) throw problems.forbidden();
    const [cs, ls] = await Promise.all([
      can('customer:read') ? tx.customer.findMany({ where: { name: { contains: q, mode: 'insensitive' } }, take: 10, select: { id: true, name: true, industry: true } }) : [],
      can('lead:read') ? tx.lead.findMany({ where: { companyName: { contains: q, mode: 'insensitive' } }, take: 10, select: { id: true, companyName: true, status: true } }) : [],
    ]);
    return { result: { customers: cs, leads: ls.map((l) => ({ id: l.id, name: l.companyName, status: l.status })) } };
  } },
  'crm.list_activities': { permission: ['activity:read'], run: async (tx, _x, a) => {
    const id = argStr(a, 'customerId');
    const acts = await tx.activity.findMany({ where: { customerId: id }, orderBy: { dueAt: 'desc' }, take: 50 });
    return { result: { items: acts.map((t) => ({ id: t.id, kind: t.kind, subject: t.subject, status: t.status, dueAt: t.dueAt.toISOString(), result: t.result })) } };
  } },
  'erp.get_quote': { permission: ['quotation:read'], run: async (tx, _x, a) => {
    const id = argStr(a, 'quotationId');
    const q = await tx.quotation.findUnique({ where: { id } });
    if (!q) throw problems.notFound('Báo giá');
    const lines = (q.lines as { description: string; quantity: number; unit: string; unitPrice: { amount: number } }[]).map((l) => ({ description: l.description, quantity: l.quantity, unit: l.unit, unitPrice: l.unitPrice }));
    return { result: { id: q.id, number: q.number, title: q.title, status: q.status, customerId: q.customerId, validUntil: q.validUntil.toISOString().slice(0, 10), grandTotal: money(q.grandTotal, q.currency), lines } };
  } },
  'finance.get_receivables': { permission: ['invoice:read'], run: async (tx, _x, a) => {
    const customerId = typeof a.customerId === 'string' ? a.customerId : undefined;
    const rows = await tx.invoice.findMany({ where: { cancelledAt: null, ...(customerId ? { customerId } : {}) }, orderBy: { dueDate: 'asc' }, take: 100 });
    const open = rows.filter((i) => i.amount > i.paidAmount);
    return { result: { items: open.map((i) => ({ id: i.id, number: i.number, customerId: i.customerId, dueDate: i.dueDate.toISOString().slice(0, 10), remaining: money(i.amount - i.paidAmount, i.currency) })) } };
  } },
  /** Inert: the draft is returned to the AI service and recorded; nothing is stored as mail. */
  'mail.create_draft': { permission: [], run: async (_tx, _x, a) => ({ result: { draft: { subject: argStr(a, 'subject'), body: String(a.body ?? '').slice(0, 20000) }, sent: false } }) },
  /** Sensitive: creates a pending human approval for the delegating user; the address is resolved here, never sent to the AI. */
  'mail.request_send': { permission: ['email:send'], run: async (tx, x, a) => {
    const customerId = argStr(a, 'customerId'); const subject = argStr(a, 'subject');
    const body = typeof a.body === 'string' && a.body.trim() ? a.body.slice(0, 20000) : (() => { throw problems.validation([{ field: 'args.body', code: 'required', message: 'Bắt buộc nhập.' }]); })();
    if (!x.permissions.includes('customer:read')) throw problems.forbidden();
    const cus = await tx.customer.findUnique({ where: { id: customerId } });
    if (!cus) throw problems.notFound('Khách hàng');
    const pc = cus.primaryContact as { fullName?: string; email?: string | null } | null;
    if (!pc?.email) throw problems.conflict('NO_CONTACT_EMAIL', 'Khách hàng chưa có email liên hệ.');
    const id = newId('apr');
    await tx.humanApproval.create({ data: { id, tenantId: x.tenantId, runId: x.runId, kind: 'mail.send', status: 'pending', assigneeId: x.memberId,
      payload: { customerId, customerName: cus.name, to: pc.email, toName: pc.fullName ?? null, subject, body } } });
    await audit(tx, { tenantId: x.tenantId, actorUserId: null, action: 'ai.approval_requested', entity: 'human_approval', entityId: id, after: { runId: x.runId, kind: 'mail.send', customerId }, requestId: x.requestId });
    return { result: { approvalId: id, status: 'pending' }, ref: `approval:${id}` };
  } },
};
const redact = (a: Record<string, unknown>) => Object.fromEntries(Object.entries(a).map(([k, val]) => [k, typeof val === 'string' && val.length > 120 ? `${val.slice(0, 40)}… (${val.length} chars)` : val]));

@Controller('ai/tools')
export class AiToolsController {
  @Post(':tool')
  async call(@Req() req: Request, @Param('tool') tool: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    if (!bearerIs(req.header('authorization'), process.env.AI_TOOLS_TOKEN)) throw problems.unauthorized();
    const d = readDelegation(req.header('x-delegation'));
    if (!d) throw problems.unauthorized();
    const def = TOOLS[tool];
    if (!def) throw problems.notFound('Công cụ');
    const args = (body && typeof body === 'object' && !Array.isArray(body) && typeof (body as { args?: unknown }).args === 'object' ? (body as { args: Record<string, unknown> }).args : {}) ?? {};
    // Live checks: membership still active, AI still enabled, run still open and owned by the delegating member.
    const m = await db().membership.findUnique({ where: { tenantId_userId: { tenantId: d.t, userId: d.u } } });
    if (!m || !m.active || m.id !== d.m) throw problems.forbidden('Người dùng không còn quyền trong không gian làm việc này.');
    const x: ToolCtx = { tenantId: d.t, memberId: d.m, userId: d.u, permissions: permissionsOf(m.role), runId: d.r, requestId: String(req.headers['x-request-id'] ?? '') };
    const record = (tx: Tx, decision: 'allowed' | 'denied' | 'error', reason: string | null, ref?: string) =>
      tx.aiToolCall.create({ data: { id: newId('atc'), tenantId: d.t, runId: d.r, tool, args: redact(args) as object, decision, reason, resultRef: ref ?? null } });
    const out = await withTenant(d.t, async (tx) => {
      const [run, s] = await Promise.all([tx.aiRun.findUnique({ where: { id: d.r } }), settingsOf(tx, d.t)]);
      if (!run || run.requestedById !== d.m || TERMINAL.includes(run.status)) return { deny: 'run_closed' };
      if (!s.enabled) { await record(tx, 'denied', 'ai_disabled'); return { deny: 'ai_disabled' }; }
      const need = ['ai:use', ...def.permission];
      const missing = need.filter((p) => !x.permissions.includes(p));
      if (missing.length) { await record(tx, 'denied', `missing ${missing.join(',')}`); return { deny: 'forbidden' }; }
      try {
        const r = await def.run(tx, x, args);
        await record(tx, 'allowed', null, r.ref);
        return { result: r.result };
      } catch (e) {
        if (e && typeof e === 'object' && 'status' in e && (e as { status: number }).status === 403) { await record(tx, 'denied', 'forbidden'); return { deny: 'forbidden' }; }
        throw e;
      }
    });
    if ('deny' in out) throw out.deny === 'run_closed' ? problems.conflict('AI_RUN_CLOSED', 'Lượt chạy không còn hiệu lực.') : out.deny === 'ai_disabled' ? problems.conflict('AI_DISABLED', 'Trợ lý AI đang tắt.') : problems.forbidden();
    res.status(200);
    return { tool, result: out.result };
  }
}

/**
 * Opportunity pipeline and activities (crm-workspace.yaml). Response shapes follow the contract exactly
 * (additionalProperties: false), so the UI joins customer names from /customers.
 * Rules beyond the contract: a won/lost opportunity is closed (409 OPPORTUNITY_CLOSED on further edits);
 * an activity can change only while planned (409 ACTIVITY_CLOSED); an activity's opportunity must belong to its customer.
 */
import { Body, Controller, Get, Param, Patch, Post, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import type { Activity as ActivityRow, Opportunity as OpportunityRow } from '../generated/prisma/client.js';
import { emit } from '../platform/events.js';
import { audit } from '../platform/audit.js';
import { requireTenant } from '../platform/auth.js';
import { withTenant, type Tx } from '../platform/db.js';
import { idempotent } from '../platform/idempotency.js';
import { newId } from '../platform/ids.js';
import { afterCursor, employeeRefs, isoDate, page, pageLimit, parseCursor } from '../platform/present.js';
import { problems } from '../platform/problem.js';
import { idempotencyKey, ifMatch, V } from '../platform/validate.js';

const STAGES = ['new', 'discovery', 'proposal', 'negotiation', 'won', 'lost'] as const;
const CLOSED = new Set(['won', 'lost']);
/** Default win probability (%) per stage, used while an opportunity has no manual override. Proposal; the PO may tune it. */
export const STAGE_PROBABILITY: Record<string, number> = { new: 10, discovery: 25, proposal: 50, negotiation: 75, won: 100, lost: 0 };
export const LOST_REASONS = ['price', 'competitor', 'no_budget', 'no_decision', 'timing', 'other'] as const;
export const probabilityOf = (o: { stage: string; probability: number | null }) => (CLOSED.has(o.stage) || o.probability == null ? STAGE_PROBABILITY[o.stage] ?? 0 : o.probability);
const KINDS = ['call', 'meeting', 'email', 'task'] as const;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export async function presentOpportunities(tx: Tx, rows: OpportunityRow[]) {
  const ref = await employeeRefs(tx, rows[0]?.tenantId ?? '', rows.map((o) => o.ownerId));
  return rows.map((o) => ({ id: o.id, customerId: o.customerId, updatedAt: o.updatedAt.toISOString(), version: o.version, title: o.title,
    amount: Number(o.amount), expectedClose: o.expectedClose ? isoDate(o.expectedClose) : null, stage: o.stage, owner: ref(o.ownerId),
    probability: probabilityOf(o), probabilityManual: !CLOSED.has(o.stage) && o.probability != null, lostReason: o.lostReason, lostNote: o.lostNote }));
}
export async function presentActivities(tx: Tx, rows: ActivityRow[]) {
  const ref = await employeeRefs(tx, rows[0]?.tenantId ?? '', rows.map((a) => a.ownerId));
  return rows.map((a) => ({ id: a.id, customerId: a.customerId, updatedAt: a.updatedAt.toISOString(), version: a.version, subject: a.subject, kind: a.kind,
    dueAt: a.dueAt.toISOString(), opportunityId: a.opportunityId, status: a.status, result: a.result, owner: ref(a.ownerId) }));
}

function readAmount(v: V, required: boolean) {
  const a = v.obj.amount;
  if (a === undefined) return required ? v.fail('amount', 'required', 'Bắt buộc nhập.') : undefined;
  if (!Number.isSafeInteger(a) || (a as number) < 0) return v.fail('amount', 'range', 'Giá trị là số nguyên không âm (VND).');
  return a as number;
}
function readDate(v: V, k: string) {
  const s = v.str(k, { max: 10, nullable: true });
  if (typeof s !== 'string') return s;
  if (!DATE.test(s) || Number.isNaN(Date.parse(`${s}T00:00:00Z`))) return v.fail(k, 'date', 'Ngày không hợp lệ (YYYY-MM-DD).');
  return s;
}
function readDateTime(v: V, k: string, required: boolean) {
  const s = v.str(k, { required, max: 40 });
  if (typeof s !== 'string') return undefined;
  const d = new Date(s);
  if (Number.isNaN(d.getTime()) || !/T/.test(s)) return v.fail(k, 'date_time', 'Thời điểm không hợp lệ (ISO 8601).');
  return d;
}
async function assertCustomer(tx: Tx, v: V, id: string | undefined) {
  if (id && !(await tx.customer.findUnique({ where: { id } }))) v.fail('customerId', 'unknown_customer', 'Khách hàng không tồn tại.');
}
async function assertOpportunity(tx: Tx, v: V, opportunityId: string | null | undefined, customerId: string) {
  if (!opportunityId) return;
  const o = await tx.opportunity.findUnique({ where: { id: opportunityId } });
  if (!o) v.fail('opportunityId', 'unknown_opportunity', 'Cơ hội không tồn tại.');
  else if (o.customerId !== customerId) v.fail('opportunityId', 'customer_mismatch', 'Cơ hội thuộc khách hàng khác.');
}

@Controller('opportunities')
export class OpportunitiesController {
  @Get()
  async list(@Req() req: Request, @Query() q: Record<string, string | undefined>) {
    const c = await requireTenant(req, { permission: 'opportunity:read', module: 'crm' });
    const limit = pageLimit(q.limit); const cur = parseCursor(q.cursor);
    if (q.stage && !STAGES.includes(q.stage as never)) throw problems.validation([{ field: 'stage', code: 'enum', message: `Giá trị hợp lệ: ${STAGES.join(', ')}.` }]);
    const text = (q.q ?? '').trim().slice(0, 200);
    return withTenant(c.tenantId, async (tx) => {
      const rows = await tx.opportunity.findMany({
        where: { ...(q.stage ? { stage: q.stage } : {}), ...(q.customerId ? { customerId: q.customerId } : {}),
          AND: [text ? { title: { contains: text, mode: 'insensitive' as const } } : {}, afterCursor(cur)] },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: limit + 1,
      });
      const p = page(rows, limit);
      return { items: await presentOpportunities(tx, p.items), page: p.page };
    });
  }

  @Get(':id')
  async get(@Req() req: Request, @Param('id') id: string, @Res({ passthrough: true }) res: Response) {
    const c = await requireTenant(req, { permission: 'opportunity:read', module: 'crm' });
    return withTenant(c.tenantId, async (tx) => {
      const row = await tx.opportunity.findUnique({ where: { id } });
      if (!row) throw problems.notFound('Cơ hội');
      res.setHeader('ETag', `"${row.version}"`);
      return (await presentOpportunities(tx, [row]))[0];
    });
  }

  @Post()
  async create(@Req() req: Request, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const c = await requireTenant(req, { permission: 'opportunity:write', module: 'crm' });
    const key = idempotencyKey(req.header('idempotency-key'), true);
    const v = new V(body);
    const input = { customerId: v.str('customerId', { required: true, min: 1, max: 100 })!, title: v.str('title', { required: true, min: 1, max: 200 })!,
      amount: readAmount(v, true)!, expectedClose: readDate(v, 'expectedClose') ?? null };
    const extra = Object.keys(v.obj).filter((k) => !['customerId', 'title', 'amount', 'expectedClose'].includes(k));
    if (extra.length) v.fail(extra[0], 'unknown_field', 'Trường không được hỗ trợ.');
    v.done();
    const out = await idempotent<Awaited<ReturnType<typeof presentOpportunities>>[number]>({ key, scope: `opportunity.create:${c.tenantId}`, actorId: c.userId, fingerprint: input },
      (run) => withTenant(c.tenantId, run), async (tx) => {
        await assertCustomer(tx, v, input.customerId); v.done();
        const row = await tx.opportunity.create({ data: { id: newId('opp'), tenantId: c.tenantId, customerId: input.customerId, title: input.title, amount: BigInt(input.amount),
          expectedClose: input.expectedClose ? new Date(`${input.expectedClose}T00:00:00Z`) : null, stage: 'new', ownerId: c.memberId, createdById: c.memberId, updatedById: c.memberId } });
        const [dto] = await presentOpportunities(tx, [row]);
        await audit(tx, { tenantId: c.tenantId, actorUserId: c.userId, action: 'opportunity.created', entity: 'opportunity', entityId: row.id, after: dto, requestId: c.requestId });
        return { status: 201, body: dto };
      });
    res.status(out.status); res.setHeader('ETag', `"${out.body.version}"`);
    return out.body;
  }

  @Patch(':id')
  async update(@Req() req: Request, @Param('id') id: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const c = await requireTenant(req, { permission: 'opportunity:write', module: 'crm' });
    const version = ifMatch(req.header('if-match'));
    const v = new V(body);
    const data: Record<string, unknown> = {};
    if (v.has('title')) data.title = v.str('title', { required: true, min: 1, max: 200 });
    if (v.has('amount')) { const a = readAmount(v, true); if (a !== undefined) data.amount = BigInt(a); }
    if (v.has('expectedClose')) { const d = readDate(v, 'expectedClose'); data.expectedClose = d ? new Date(`${d}T00:00:00Z`) : null; }
    if (v.has('stage')) data.stage = v.oneOf('stage', STAGES);
    if (v.has('probability')) {
      const p = v.obj.probability;
      if (p === null) data.probability = null;
      else if (Number.isInteger(p) && (p as number) >= 0 && (p as number) <= 100) data.probability = p;
      else v.fail('probability', 'range', 'Xác suất là số nguyên 0–100, hoặc null để dùng mặc định của giai đoạn.');
    }
    if (v.has('lostReason')) data.lostReason = v.oneOf('lostReason', LOST_REASONS);
    if (v.has('lostNote')) data.lostNote = v.str('lostNote', { max: 1000, nullable: true }) || null;
    if (data.stage === 'lost' && !data.lostReason) v.fail('lostReason', 'required', 'Chọn lý do thua.');
    if ((data.lostReason !== undefined || data.lostNote !== undefined) && data.stage !== 'lost') v.fail('lostReason', 'stage', 'Lý do thua chỉ gửi kèm khi chuyển sang Thua.');
    const extra = Object.keys(v.obj).filter((k) => !['title', 'amount', 'expectedClose', 'stage', 'probability', 'lostReason', 'lostNote'].includes(k));
    if (extra.length) v.fail(extra[0], 'unknown_field', 'Trường không được hỗ trợ.');
    if (!Object.keys(v.obj).length) v.fail('', 'empty', 'Không có trường nào để cập nhật.');
    v.done();
    const dto = await withTenant(c.tenantId, async (tx) => {
      const cur = await tx.opportunity.findUnique({ where: { id } });
      if (!cur) throw problems.notFound('Cơ hội');
      if (cur.version !== version) throw problems.versionMismatch();
      if (CLOSED.has(cur.stage)) throw problems.conflict('OPPORTUNITY_CLOSED', 'Cơ hội đã đóng (thắng hoặc thua), không sửa được nữa.');
      if (data.stage && CLOSED.has(data.stage as string)) data.closedAt = new Date();
      // Moving to another stage drops a manual probability unless the same request sets one.
      if (data.stage && data.stage !== cur.stage && !('probability' in data)) data.probability = null;
      const n = await tx.opportunity.updateMany({ where: { id, version }, data: { ...data, version: { increment: 1 }, updatedAt: new Date(), updatedById: c.memberId } });
      if (n.count !== 1) throw problems.versionMismatch();
      const [before, after] = await presentOpportunities(tx, [cur, await tx.opportunity.findUniqueOrThrow({ where: { id } })]);
      await audit(tx, { tenantId: c.tenantId, actorUserId: c.userId, action: data.stage && data.stage !== cur.stage ? `opportunity.stage_${data.stage}` : 'opportunity.updated',
        entity: 'opportunity', entityId: id, before, after, requestId: c.requestId });
      if (data.stage && data.stage !== cur.stage) await emit(tx, c.tenantId, 'opportunity.stage_changed', { opportunityId: id, customerId: cur.customerId, from: cur.stage, to: data.stage });
      return after;
    });
    res.setHeader('ETag', `"${dto.version}"`);
    return dto;
  }
}

@Controller('activities')
export class ActivitiesController {
  @Get()
  async list(@Req() req: Request, @Query() q: Record<string, string | undefined>) {
    const c = await requireTenant(req, { permission: 'activity:read', module: 'crm' });
    const limit = pageLimit(q.limit); const cur = parseCursor(q.cursor);
    if (q.status && !['planned', 'done', 'cancelled'].includes(q.status)) throw problems.validation([{ field: 'status', code: 'enum', message: 'Giá trị hợp lệ: planned, done, cancelled.' }]);
    const text = (q.q ?? '').trim().slice(0, 200);
    return withTenant(c.tenantId, async (tx) => {
      const rows = await tx.activity.findMany({
        where: { ...(q.status ? { status: q.status } : {}), ...(q.customerId ? { customerId: q.customerId } : {}),
          AND: [text ? { subject: { contains: text, mode: 'insensitive' as const } } : {}, afterCursor(cur)] },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: limit + 1,
      });
      const p = page(rows, limit);
      return { items: await presentActivities(tx, p.items), page: p.page };
    });
  }

  @Get(':id')
  async get(@Req() req: Request, @Param('id') id: string, @Res({ passthrough: true }) res: Response) {
    const c = await requireTenant(req, { permission: 'activity:read', module: 'crm' });
    return withTenant(c.tenantId, async (tx) => {
      const row = await tx.activity.findUnique({ where: { id } });
      if (!row) throw problems.notFound('Hoạt động');
      res.setHeader('ETag', `"${row.version}"`);
      return (await presentActivities(tx, [row]))[0];
    });
  }

  @Post()
  async create(@Req() req: Request, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const c = await requireTenant(req, { permission: 'activity:write', module: 'crm' });
    const key = idempotencyKey(req.header('idempotency-key'), true);
    const v = new V(body);
    const dueAt = readDateTime(v, 'dueAt', true);
    const input = { customerId: v.str('customerId', { required: true, min: 1, max: 100 })!, subject: v.str('subject', { required: true, min: 1, max: 200 })!,
      kind: v.oneOf('kind', KINDS)!, dueAt: dueAt?.toISOString() ?? '', opportunityId: v.str('opportunityId', { max: 100, nullable: true }) ?? null };
    const extra = Object.keys(v.obj).filter((k) => !['customerId', 'subject', 'kind', 'dueAt', 'opportunityId'].includes(k));
    if (extra.length) v.fail(extra[0], 'unknown_field', 'Trường không được hỗ trợ.');
    v.done();
    const out = await idempotent<Awaited<ReturnType<typeof presentActivities>>[number]>({ key, scope: `activity.create:${c.tenantId}`, actorId: c.userId, fingerprint: input },
      (run) => withTenant(c.tenantId, run), async (tx) => {
        await assertCustomer(tx, v, input.customerId); v.done();
        await assertOpportunity(tx, v, input.opportunityId, input.customerId); v.done();
        const row = await tx.activity.create({ data: { id: newId('act'), tenantId: c.tenantId, customerId: input.customerId, opportunityId: input.opportunityId, subject: input.subject,
          kind: input.kind, dueAt: new Date(input.dueAt), ownerId: c.memberId, createdById: c.memberId, updatedById: c.memberId } });
        const [dto] = await presentActivities(tx, [row]);
        await audit(tx, { tenantId: c.tenantId, actorUserId: c.userId, action: 'activity.created', entity: 'activity', entityId: row.id, after: dto, requestId: c.requestId });
        return { status: 201, body: dto };
      });
    res.status(out.status); res.setHeader('ETag', `"${out.body.version}"`);
    return out.body;
  }

  @Patch(':id')
  async update(@Req() req: Request, @Param('id') id: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const c = await requireTenant(req, { permission: 'activity:write', module: 'crm' });
    const version = ifMatch(req.header('if-match'));
    const v = new V(body);
    const data: Record<string, unknown> = {};
    if (v.has('subject')) data.subject = v.str('subject', { required: true, min: 1, max: 200 });
    if (v.has('kind')) data.kind = v.oneOf('kind', KINDS);
    if (v.has('dueAt')) data.dueAt = readDateTime(v, 'dueAt', true);
    if (v.has('opportunityId')) data.opportunityId = v.str('opportunityId', { max: 100, nullable: true }) ?? null;
    if (v.has('status')) data.status = v.oneOf('status', ['done', 'cancelled'] as const);
    if (v.has('result')) data.result = v.str('result', { max: 1000, nullable: true }) ?? null;
    if (data.status === 'done' && !data.result) v.fail('result', 'required', 'Ghi lại kết quả khi hoàn thành hoạt động.');
    const extra = Object.keys(v.obj).filter((k) => !['subject', 'kind', 'dueAt', 'opportunityId', 'status', 'result'].includes(k));
    if (extra.length) v.fail(extra[0], 'unknown_field', 'Trường không được hỗ trợ.');
    if (!Object.keys(v.obj).length) v.fail('', 'empty', 'Không có trường nào để cập nhật.');
    v.done();
    const dto = await withTenant(c.tenantId, async (tx) => {
      const cur = await tx.activity.findUnique({ where: { id } });
      if (!cur) throw problems.notFound('Hoạt động');
      if (cur.version !== version) throw problems.versionMismatch();
      if (cur.status !== 'planned') throw problems.conflict('ACTIVITY_CLOSED', 'Hoạt động đã hoàn thành hoặc đã huỷ.');
      if (data.opportunityId !== undefined) { await assertOpportunity(tx, v, data.opportunityId as string | null, cur.customerId); v.done(); }
      if (data.status) data.closedAt = new Date();
      const n = await tx.activity.updateMany({ where: { id, version }, data: { ...data, version: { increment: 1 }, updatedAt: new Date(), updatedById: c.memberId } });
      if (n.count !== 1) throw problems.versionMismatch();
      const [before, after] = await presentActivities(tx, [cur, await tx.activity.findUniqueOrThrow({ where: { id } })]);
      await audit(tx, { tenantId: c.tenantId, actorUserId: c.userId, action: data.status ? `activity.${data.status}` : 'activity.updated', entity: 'activity', entityId: id, before, after, requestId: c.requestId });
      return after;
    });
    res.setHeader('ETag', `"${dto.version}"`);
    return dto;
  }
}

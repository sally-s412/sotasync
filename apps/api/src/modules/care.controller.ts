/**
 * Customer care (draft contract care.yaml): tickets with first-response and resolution clocks, an insert-only
 * event log (replies, internal notes, status, assignment, priority) and a per-workspace SLA policy.
 * Clock rules follow docs/architecture/sla-policy-proposal.md: the first public reply stops the first-response clock;
 * `waiting_customer` pauses the resolution clock and the due time moves by the paused time; a reopen (within the
 * workspace's window) restarts the resolution clock; a priority change recalculates due times from the original start.
 * Breaches are computed on read. Clocks run on elapsed time; business-hours calendars are not implemented yet.
 */
import { Body, Controller, Get, Param, Patch, Post, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import type { Ticket as TicketRow, TicketEvent as EventRow } from '../generated/prisma/client.js';
import { emit } from '../platform/events.js';
import { audit } from '../platform/audit.js';
import { requireTenant } from '../platform/auth.js';
import { withTenant, type Tx } from '../platform/db.js';
import { idempotent } from '../platform/idempotency.js';
import { newId } from '../platform/ids.js';
import { afterCursor, employeeRefs, page, pageLimit, parseCursor, splitAction, stamp } from '../platform/present.js';
import { problems } from '../platform/problem.js';
import { nextNumber } from '../platform/sequence.js';
import { idempotencyKey, ifMatch, V } from '../platform/validate.js';
import { deliver, enqueueEmail } from './email.controller.js';
import { deliverAll, mailMembers } from '../platform/notify-email.js';
import { appOrigin } from './sso.controller.js';

export const PRIORITIES = ['P1', 'P2', 'P3', 'P4'] as const;
type Priority = (typeof PRIORITIES)[number];
const STATUSES = ['open', 'in_progress', 'waiting_customer', 'resolved', 'closed'] as const;
type Status = (typeof STATUSES)[number];
const CHANNELS = ['email', 'phone', 'chat', 'portal', 'other'] as const;
const ACTIVE: Status[] = ['open', 'in_progress', 'waiting_customer'];
const NEXT: Record<Status, Status[]> = {
  open: ['in_progress', 'waiting_customer', 'resolved'], in_progress: ['waiting_customer', 'resolved'],
  waiting_customer: ['in_progress', 'resolved'], resolved: ['closed', 'open'], closed: [],
};
type Targets = Record<Priority, { firstResponseMin: number; resolutionMin: number }>;
/** Proposal defaults (sla-policy-proposal.md) converted to elapsed minutes; a workspace admin can change them. */
export const DEFAULT_TARGETS: Targets = {
  P1: { firstResponseMin: 60, resolutionMin: 240 }, P2: { firstResponseMin: 240, resolutionMin: 1440 },
  P3: { firstResponseMin: 480, resolutionMin: 4320 }, P4: { firstResponseMin: 1440, resolutionMin: 7200 },
};
const MIN = 60_000;

async function policy(tx: Tx, tenantId: string) {
  const p = await tx.slaPolicy.findUnique({ where: { tenantId } });
  return { targets: (p?.targets as Targets | undefined) ?? DEFAULT_TARGETS, reopenWindowDays: p?.reopenWindowDays ?? 7, version: p?.version ?? 0, isDefault: !p };
}
const lock = (tx: Tx, id: string) => tx.$queryRaw`SELECT 1 FROM "Ticket" WHERE id = ${id} FOR UPDATE`;

function sla(t: TicketRow, now = new Date()) {
  const frAt = t.firstRespondedAt ?? now;
  const resEnd = t.resolvedAt ?? (t.status === 'closed' ? t.updatedAt : now);
  // While paused, the resolution clock is frozen at the pause instant.
  const resRef = t.pausedAt ?? resEnd;
  return {
    firstResponseDue: t.firstResponseDue.toISOString(), firstRespondedAt: t.firstRespondedAt?.toISOString() ?? null,
    firstResponseBreached: frAt > t.firstResponseDue,
    resolutionDue: t.resolutionDue.toISOString(), resolutionBreached: resRef > t.resolutionDue,
    paused: !!t.pausedAt, minutesLeft: ACTIVE.includes(t.status as Status) && !t.pausedAt ? Math.round((t.resolutionDue.getTime() - now.getTime()) / MIN) : null,
  };
}
export async function presentTickets(tx: Tx, rows: TicketRow[]) {
  const tenantId = rows[0]?.tenantId ?? '';
  const ref = await employeeRefs(tx, tenantId, rows.flatMap((t) => [t.assigneeId, t.createdById, t.updatedById]));
  const names = new Map((await tx.customer.findMany({ where: { id: { in: [...new Set(rows.map((t) => t.customerId))] } }, select: { id: true, name: true } })).map((c) => [c.id, c.name]));
  return rows.map((t) => ({
    id: t.id, number: t.number, customer: { id: t.customerId, name: names.get(t.customerId) ?? '' }, subject: t.subject, description: t.description,
    channel: t.channel, priority: t.priority, status: t.status, assignee: t.assigneeId ? ref(t.assigneeId) : null, resolution: t.resolution,
    resolvedAt: t.resolvedAt?.toISOString() ?? null, reopenCount: t.reopenCount, sla: sla(t),
    allowedActions: NEXT[t.status as Status], audit: stamp(t, ref), version: t.version,
  }));
}
async function presentEvents(tx: Tx, tenantId: string, rows: EventRow[]) {
  const ref = await employeeRefs(tx, tenantId, rows.map((e) => e.byId));
  return rows.map((e) => ({ id: e.id, kind: e.kind, public: e.public, body: e.body, data: e.data ?? null, at: e.at.toISOString(), by: ref(e.byId) }));
}

@Controller('care/sla-policy')
export class SlaPolicyController {
  @Get()
  async get(@Req() req: Request) {
    const c = await requireTenant(req, { permission: 'ticket:read', module: 'care' });
    return withTenant(c.tenantId, (tx) => policy(tx, c.tenantId));
  }

  /** Replace the targets. Owners/admins only (`workspace:settings`); new values apply to tickets created or re-prioritised afterwards. */
  @Patch()
  async update(@Req() req: Request, @Body() body: unknown) {
    const c = await requireTenant(req, { permission: 'workspace:settings', module: 'care' });
    const version = ifMatch(req.header('if-match'));
    const v = new V(body);
    const t = v.object('targets', true);
    const targets = {} as Targets;
    if (t) for (const p of PRIORITIES) {
      const x = t[p] as Record<string, unknown> | undefined;
      const fr = x?.firstResponseMin, rs = x?.resolutionMin;
      if (!Number.isInteger(fr) || (fr as number) < 5 || (fr as number) > 43200) v.fail(`targets.${p}.firstResponseMin`, 'range', 'Từ 5 phút đến 30 ngày.');
      if (!Number.isInteger(rs) || (rs as number) < 15 || (rs as number) > 129600) v.fail(`targets.${p}.resolutionMin`, 'range', 'Từ 15 phút đến 90 ngày.');
      else if (Number.isInteger(fr) && (rs as number) < (fr as number)) v.fail(`targets.${p}.resolutionMin`, 'order', 'Thời hạn xử lý không ngắn hơn thời hạn phản hồi.');
      targets[p] = { firstResponseMin: fr as number, resolutionMin: rs as number };
    }
    const reopen = v.obj.reopenWindowDays;
    if (reopen !== undefined && (!Number.isInteger(reopen) || (reopen as number) < 0 || (reopen as number) > 90)) v.fail('reopenWindowDays', 'range', 'Từ 0 đến 90 ngày.');
    v.done();
    return withTenant(c.tenantId, async (tx) => {
      const before = await policy(tx, c.tenantId);
      if (before.version !== version) throw problems.versionMismatch();
      const data = { targets, reopenWindowDays: (reopen as number | undefined) ?? before.reopenWindowDays, updatedById: c.memberId, updatedAt: new Date() };
      if (before.isDefault) await tx.slaPolicy.create({ data: { tenantId: c.tenantId, ...data } });
      else {
        const n = await tx.slaPolicy.updateMany({ where: { tenantId: c.tenantId, version }, data: { ...data, version: { increment: 1 } } });
        if (n.count !== 1) throw problems.versionMismatch();
      }
      const after = await policy(tx, c.tenantId);
      await audit(tx, { tenantId: c.tenantId, actorUserId: c.userId, action: 'care.sla_policy_changed', entity: 'workspace', entityId: c.tenantId, before, after, requestId: c.requestId });
      return after;
    });
  }
}

@Controller('tickets')
export class TicketsController {
  @Get()
  async list(@Req() req: Request, @Query() q: Record<string, string | undefined>) {
    const c = await requireTenant(req, { permission: 'ticket:read', module: 'care' });
    const limit = pageLimit(q.limit); const cur = parseCursor(q.cursor);
    const views = ['active', 'breached', 'mine', ...STATUSES];
    if (q.view && !views.includes(q.view)) throw problems.validation([{ field: 'view', code: 'enum', message: `Giá trị hợp lệ: ${views.join(', ')}.` }]);
    if (q.priority && !PRIORITIES.includes(q.priority as Priority)) throw problems.validation([{ field: 'priority', code: 'enum', message: 'P1–P4.' }]);
    const text = (q.q ?? '').trim().slice(0, 200);
    const now = new Date();
    const view = q.view === 'active' || q.view === 'mine' ? { status: { in: ACTIVE } }
      : q.view === 'breached' ? { status: { in: ACTIVE }, OR: [{ resolutionDue: { lt: now }, pausedAt: null }, { firstRespondedAt: null, firstResponseDue: { lt: now } }] }
      : q.view ? { status: q.view } : {};
    return withTenant(c.tenantId, async (tx) => {
      const rows = await tx.ticket.findMany({
        where: { ...view, ...(q.view === 'mine' ? { assigneeId: c.memberId } : {}), ...(q.priority ? { priority: q.priority } : {}), ...(q.customerId ? { customerId: q.customerId } : {}),
          AND: [text ? { OR: [{ subject: { contains: text, mode: 'insensitive' as const } }, { number: { contains: text.toUpperCase() } }] } : {}, afterCursor(cur)] },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: limit + 1,
      });
      const p = page(rows, limit);
      return { items: await presentTickets(tx, p.items), page: p.page };
    });
  }

  @Get(':id')
  async get(@Req() req: Request, @Param('id') id: string, @Res({ passthrough: true }) res: Response) {
    const c = await requireTenant(req, { permission: 'ticket:read', module: 'care' });
    return withTenant(c.tenantId, async (tx) => {
      const t = await tx.ticket.findUnique({ where: { id } });
      if (!t) throw problems.notFound('Yêu cầu hỗ trợ');
      res.setHeader('ETag', `"${t.version}"`);
      const events = await tx.ticketEvent.findMany({ where: { ticketId: id }, orderBy: { at: 'asc' } });
      const [dto] = await presentTickets(tx, [t]);
      return { ...dto, events: await presentEvents(tx, c.tenantId, events) };
    });
  }

  @Post()
  async create(@Req() req: Request, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const c = await requireTenant(req, { permission: 'ticket:write', module: 'care' });
    const key = idempotencyKey(req.header('idempotency-key'), true);
    const v = new V(body);
    const input = {
      customerId: v.str('customerId', { required: true, min: 1, max: 100 })!, subject: v.str('subject', { required: true, min: 3, max: 200 })!,
      description: v.str('description', { required: true, min: 3, max: 5000 })!, channel: v.oneOf('channel', CHANNELS)!,
      priority: (v.oneOf('priority', PRIORITIES, false) ?? 'P3') as Priority, assigneeId: v.str('assigneeId', { max: 64, nullable: true }) ?? null,
    };
    v.done();
    const out = await idempotent<Awaited<ReturnType<typeof presentTickets>>[number]>({ key, scope: `ticket.create:${c.tenantId}`, actorId: c.userId, fingerprint: input },
      (run) => withTenant(c.tenantId, run), async (tx) => {
        if (!(await tx.customer.findUnique({ where: { id: input.customerId } }))) v.fail('customerId', 'unknown_customer', 'Khách hàng không tồn tại.');
        if (input.assigneeId && !(await tx.membership.findFirst({ where: { tenantId: c.tenantId, id: input.assigneeId, active: true } }))) v.fail('assigneeId', 'unknown_member', 'Người xử lý không thuộc không gian làm việc này.');
        v.done();
        const { targets } = await policy(tx, c.tenantId);
        const now = new Date(); const tg = targets[input.priority];
        const id = newId('tic');
        const row = await tx.ticket.create({ data: { id, tenantId: c.tenantId, number: await nextNumber(tx, c.tenantId, 'ticket', 'TK', now.getUTCFullYear()), ...input,
          firstResponseDue: new Date(now.getTime() + tg.firstResponseMin * MIN), resolutionDue: new Date(now.getTime() + tg.resolutionMin * MIN), createdAt: now, updatedAt: now,
          createdById: c.memberId, updatedById: c.memberId } });
        await tx.ticketEvent.create({ data: { id: newId('tev'), tenantId: c.tenantId, ticketId: id, kind: 'created', body: input.description, data: { priority: input.priority, channel: input.channel }, at: now, byId: c.memberId } });
        const [dto] = await presentTickets(tx, [row]);
        await audit(tx, { tenantId: c.tenantId, actorUserId: c.userId, action: 'ticket.created', entity: 'ticket', entityId: id, after: dto, requestId: c.requestId });
        await emit(tx, c.tenantId, 'ticket.created', { ticketId: id, number: row.number, priority: row.priority, customerId: row.customerId });
        return { status: 201, body: dto };
      });
    res.status(out.status); res.setHeader('ETag', `"${out.body.version}"`);
    return out.body;
  }

  /** `:reply` (public, to the customer — recorded here, delivery is via the email outbox), `:note` (internal),
   *  `:transition`, `:assign`, `:reprioritize`. All need If-Match. */
  @Post(':ref')
  async action(@Req() req: Request, @Param('ref') ref: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const [id, verb] = splitAction(ref);
    if (!['reply', 'note', 'transition', 'assign', 'reprioritize'].includes(verb)) throw problems.notFound('Thao tác');
    const c = await requireTenant(req, { permission: 'ticket:write', module: 'care' });
    const version = ifMatch(req.header('if-match'));
    const v = new V(body ?? {});
    const text = verb === 'reply' || verb === 'note' ? v.str('body', { required: true, min: 1, max: 10000 }) : undefined;
    const alsoEmail = verb === 'reply' && v.has('email') ? v.bool('email') : false;
    if (alsoEmail && !c.permissions.includes('email:send')) throw problems.forbidden();
    let emailId: string | null = null;
    const to = verb === 'transition' ? v.oneOf('status', STATUSES) : undefined;
    const resolution = verb === 'transition' && to === 'resolved' ? v.str('resolution', { required: true, min: 3, max: 2000 }) : undefined;
    const assignee = verb === 'assign' ? (v.str('assigneeId', { required: true, max: 64, nullable: true }) ?? null) : undefined;
    const prio = verb === 'reprioritize' ? v.oneOf('priority', PRIORITIES) : undefined;
    v.done();
    let notify: string[] = [];
    const dto = await withTenant(c.tenantId, async (tx) => {
      if (!(await tx.ticket.findUnique({ where: { id } }))) throw problems.notFound('Yêu cầu hỗ trợ');
      await lock(tx, id);
      const t = await tx.ticket.findUniqueOrThrow({ where: { id } });
      if (t.version !== version) throw problems.versionMismatch();
      const now = new Date();
      const data: Record<string, unknown> = {};
      const ev = { kind: verb === 'reprioritize' ? 'priority' : verb === 'transition' ? 'status' : verb, public: verb === 'reply', body: text ?? resolution ?? null, data: {} as Record<string, unknown> };
      if (t.status === 'closed') throw problems.conflict('TICKET_CLOSED', 'Yêu cầu đã đóng, không thay đổi được nữa.');
      if (verb === 'reply') {
        if (!ACTIVE.includes(t.status as Status)) throw problems.conflict('TICKET_NOT_ACTIVE', 'Mở lại yêu cầu trước khi trả lời khách.');
        if (!t.firstRespondedAt) data.firstRespondedAt = now;
        if (alsoEmail) {
          const cus = await tx.customer.findUniqueOrThrow({ where: { id: t.customerId } });
          const pc = cus.primaryContact as { fullName?: string; email?: string | null } | null;
          if (!pc?.email) { v.fail('email', 'no_contact_email', 'Khách hàng chưa có email liên hệ.'); v.done(); }
          const m = await enqueueEmail(tx, c, { to: pc!.email!, toName: pc!.fullName ?? null, subject: `[${t.number}] ${t.subject}`, body: text!, entityType: 'ticket', entityId: t.id });
          emailId = m.id; ev.data = { ...ev.data, emailId: m.id, emailStatus: m.status };
        }
        if (t.status === 'open') { data.status = 'in_progress'; ev.data = { ...ev.data, from: 'open', to: 'in_progress' }; }
      } else if (verb === 'transition') {
        if (!NEXT[t.status as Status].includes(to!)) throw problems.conflict('TICKET_TRANSITION_INVALID', `Không chuyển được từ ${t.status} sang ${to}.`);
        const { targets, reopenWindowDays } = await policy(tx, c.tenantId);
        data.status = to; ev.data = { from: t.status, to };
        if (t.pausedAt) { data.pausedAt = null; data.resolutionDue = new Date(t.resolutionDue.getTime() + (now.getTime() - t.pausedAt.getTime())); }
        if (to === 'waiting_customer') data.pausedAt = now;
        if (to === 'resolved') { data.resolvedAt = now; data.resolution = resolution; }
        if (to === 'open') {
          if (!t.resolvedAt || now.getTime() - t.resolvedAt.getTime() > reopenWindowDays * 864e5) throw problems.conflict('TICKET_REOPEN_WINDOW_PASSED', `Chỉ mở lại trong ${reopenWindowDays} ngày sau khi giải quyết; hãy tạo yêu cầu mới.`);
          Object.assign(data, { resolvedAt: null, reopenCount: { increment: 1 }, resolutionDue: new Date(now.getTime() + targets[t.priority as Priority].resolutionMin * MIN) });
        }
      } else if (verb === 'assign') {
        if (assignee && !(await tx.membership.findFirst({ where: { tenantId: c.tenantId, id: assignee, active: true } }))) { v.fail('assigneeId', 'unknown_member', 'Người xử lý không thuộc không gian làm việc này.'); v.done(); }
        data.assigneeId = assignee; ev.data = { from: t.assigneeId, to: assignee };
      } else if (verb === 'reprioritize') {
        if (!ACTIVE.includes(t.status as Status)) throw problems.conflict('TICKET_NOT_ACTIVE', 'Chỉ đổi mức ưu tiên khi yêu cầu đang xử lý.');
        const { targets } = await policy(tx, c.tenantId); const tg = targets[prio!];
        const paused = t.resolutionDue.getTime() - (t.createdAt.getTime() + targets[t.priority as Priority].resolutionMin * MIN);
        data.priority = prio; ev.data = { from: t.priority, to: prio };
        if (!t.firstRespondedAt) data.firstResponseDue = new Date(t.createdAt.getTime() + tg.firstResponseMin * MIN);
        if (!t.reopenCount) data.resolutionDue = new Date(t.createdAt.getTime() + tg.resolutionMin * MIN + Math.max(0, paused));
      }
      await tx.ticket.update({ where: { id }, data: { ...data, version: { increment: 1 }, updatedAt: now, updatedById: c.memberId } });
      await tx.ticketEvent.create({ data: { id: newId('tev'), tenantId: c.tenantId, ticketId: id, kind: ev.kind, public: ev.public, body: ev.body, data: ev.data as object, at: now, byId: c.memberId } });
      const after = await tx.ticket.findUniqueOrThrow({ where: { id } });
      const [b, a] = await presentTickets(tx, [t, after]);
      await audit(tx, { tenantId: c.tenantId, actorUserId: c.userId, action: `ticket.${verb === 'transition' ? to : verb}`, entity: 'ticket', entityId: id, before: b, after: a, requestId: c.requestId });
      if (verb === 'assign' && assignee) {
        const who = (await tx.user.findUnique({ where: { id: c.userId }, select: { displayName: true } }))?.displayName ?? 'Một đồng nghiệp';
        notify = await mailMembers(tx, c, appOrigin(req), { memberIds: [assignee], path: `/app/care/tickets/${id}`, entityType: 'ticket', entityId: id,
          subject: `Yêu cầu hỗ trợ giao cho bạn: ${t.number}`, line: `${who} đã giao cho bạn yêu cầu hỗ trợ ${t.number} · ${t.subject}.` });
      }
      return a;
    });
    if (emailId) await deliver(c.tenantId, emailId);
    await deliverAll(c.tenantId, notify);
    res.status(200); res.setHeader('ETag', `"${dto.version}"`);
    return dto;
  }
}

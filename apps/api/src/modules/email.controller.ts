/**
 * Email outbox (draft contract email.yaml). Writing a message and deciding its fate happen in one transaction:
 * suppressed addresses and recipients outside the Staging allowlist are recorded but never handed to the provider.
 * Delivery is attempted right after the request commits, then by the scheduled dispatcher with backoff.
 * "sent" means the provider accepted the message (its id is stored); inbox delivery is not tracked yet.
 */
import { Body, Controller, Get, Param, Post, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import type { EmailMessage as Row, EmailSuppression as SupRow } from '../generated/prisma/client.js';
import { audit } from '../platform/audit.js';
import { invoicePdf, quotationPdf } from './documents.controller.js';
import { requireTenant } from '../platform/auth.js';
import { db, isUniqueViolation, withTenant, type Tx } from '../platform/db.js';
import { idempotent } from '../platform/idempotency.js';
import { newId } from '../platform/ids.js';
import { mailConfig, recipientAllowed, sendMail } from '../platform/mailer.js';
import { afterCursor, employeeRefs, page, pageLimit, parseCursor, splitAction } from '../platform/present.js';
import { problems } from '../platform/problem.js';
import { idempotencyKey, V } from '../platform/validate.js';

/** Related-record types a person may attach when writing an email; notification emails may also relate to leave requests. */
const SEND_ENTITY = ['customer', 'ticket', 'quotation', 'invoice'] as const;
const ENTITY = [...SEND_ENTITY, 'leave-request', 'opportunity'] as const;
const STATUSES = ['queued', 'sending', 'sent', 'failed', 'suppressed', 'blocked'] as const;
const BACKOFF_MIN = [1, 5, 30, 120, 720];
export const MAX_ATTEMPTS = BACKOFF_MIN.length;
const norm = (a: string) => a.trim().toLowerCase();

export async function presentEmails(tx: Tx, rows: Row[]) {
  const ref = await employeeRefs(tx, rows[0]?.tenantId ?? '', rows.map((m) => m.createdById));
  return rows.map((m) => ({
    id: m.id, to: { address: m.toAddress, name: m.toName }, subject: m.subject, body: m.bodyText,
    entity: m.entityType ? { type: m.entityType, id: m.entityId } : null, status: m.status, attempts: m.attempts,
    nextAttemptAt: m.nextAttemptAt?.toISOString() ?? null, lastError: m.lastError, provider: m.provider, providerMessageId: m.providerMessageId,
    sentAt: m.sentAt?.toISOString() ?? null, attachment: m.attachmentName ? { name: m.attachmentName, size: m.attachment?.length ?? 0 } : null, createdAt: m.createdAt.toISOString(), createdBy: ref(m.createdById), version: m.version,
  }));
}
const presentSup = (s: SupRow) => ({ id: s.id, address: s.address, reason: s.reason, note: s.note, active: s.active, createdAt: s.createdAt.toISOString(), liftedAt: s.liftedAt?.toISOString() ?? null, liftReason: s.liftReason });

/** Checks the related record exists in this workspace and that the sender may read it. */
async function assertEntity(tx: Tx, v: V, perms: string[], type: string, id: string) {
  const need: Record<string, string> = { customer: 'customer:read', ticket: 'ticket:read', quotation: 'quotation:read', invoice: 'invoice:read' };
  if (!perms.includes(need[type])) { v.fail('entity', 'forbidden', 'Bạn không có quyền xem bản ghi liên quan.'); return; }
  const found = type === 'customer' ? await tx.customer.findUnique({ where: { id } }) : type === 'ticket' ? await tx.ticket.findUnique({ where: { id } })
    : type === 'quotation' ? await tx.quotation.findUnique({ where: { id } }) : await tx.invoice.findUnique({ where: { id } });
  if (!found) v.fail('entity.id', 'not_found', 'Không tìm thấy bản ghi liên quan.');
}

/** Creates a message inside the caller's transaction. Returns the row; delivery is attempted later via `deliver`. */
export async function enqueueEmail(tx: Tx, c: { tenantId: string; memberId: string; userId: string; requestId?: string },
  m: { to: string; toName: string | null; subject: string; body: string; entityType: string | null; entityId: string | null; attachment?: { name: string; bytes: Uint8Array } | null }) {
  const address = norm(m.to); const cfg = mailConfig(); const now = new Date();
  const suppressed = await tx.emailSuppression.findFirst({ where: { address, active: true } });
  const status = suppressed ? 'suppressed' : !recipientAllowed(address, cfg.allowedDomains) ? 'blocked' : 'queued';
  const id = newId('eml');
  const row = await tx.emailMessage.create({ data: { id, tenantId: c.tenantId, toAddress: address, toName: m.toName, subject: m.subject, bodyText: m.body,
    entityType: m.entityType, entityId: m.entityId, attachmentName: m.attachment?.name ?? null, attachment: m.attachment ? Buffer.from(m.attachment.bytes) : null, status, nextAttemptAt: status === 'queued' ? now : null,
    lastError: suppressed ? `Địa chỉ nằm trong danh sách chặn (${suppressed.reason}).` : status === 'blocked' ? 'Môi trường này chỉ cho phép gửi tới các tên miền trong danh sách cho phép.' : null,
    createdAt: now, updatedAt: now, createdById: c.memberId } });
  if (status === 'queued') await tx.emailDispatch.create({ data: { messageId: id, tenantId: c.tenantId, dueAt: now } });
  await audit(tx, { tenantId: c.tenantId, actorUserId: c.userId, action: `email.${status}`, entity: 'email', entityId: id,
    after: { to: address, subject: m.subject, entity: m.entityType ? `${m.entityType}:${m.entityId}` : null, ...(m.attachment ? { attachment: m.attachment.name } : {}) }, requestId: c.requestId });
  return row;
}

/**
 * One delivery attempt. Claims the row (queued → sending) in its own short transaction, calls the provider outside
 * any transaction, then records the outcome. A row left in `sending` by a crash is reclaimed after 5 minutes.
 */
export async function deliver(tenantId: string, id: string) {
  const cfg = mailConfig();
  if (!cfg.configured) return 'not_configured' as const;
  const claimed = await withTenant(tenantId, async (tx) => {
    const n = await tx.emailMessage.updateMany({
      where: { id, OR: [{ status: 'queued', nextAttemptAt: { lte: new Date() } }, { status: 'sending', updatedAt: { lt: new Date(Date.now() - 5 * 60_000) } }] },
      data: { status: 'sending', updatedAt: new Date(), version: { increment: 1 } } });
    return n.count === 1 ? tx.emailMessage.findUniqueOrThrow({ where: { id } }) : null;
  });
  if (!claimed) return 'skipped' as const;
  const r = await sendMail({ id: claimed.id, to: claimed.toAddress, toName: claimed.toName, subject: claimed.subject, text: claimed.bodyText,
    attachment: claimed.attachment && claimed.attachmentName ? { filename: claimed.attachmentName, content: claimed.attachment } : null });
  return withTenant(tenantId, async (tx) => {
    const attempts = claimed.attempts + 1; const now = new Date();
    if (r.ok) {
      await tx.emailMessage.update({ where: { id }, data: { status: 'sent', attempts, sentAt: now, provider: cfg.provider, providerMessageId: r.id, lastError: null, nextAttemptAt: null, updatedAt: now, version: { increment: 1 } } });
      await tx.emailDispatch.update({ where: { messageId: id }, data: { dueAt: null } });
      await audit(tx, { tenantId, actorUserId: null, action: 'email.sent', entity: 'email', entityId: id, after: { provider: cfg.provider, providerMessageId: r.id, attempts } });
      return 'sent' as const;
    }
    const final = !r.retryable || attempts >= MAX_ATTEMPTS;
    const next = final ? null : new Date(now.getTime() + BACKOFF_MIN[attempts - 1] * 60_000);
    await tx.emailMessage.update({ where: { id }, data: { status: final ? 'failed' : 'queued', attempts, lastError: r.error, provider: cfg.provider, nextAttemptAt: next, updatedAt: now, version: { increment: 1 } } });
    await tx.emailDispatch.update({ where: { messageId: id }, data: { dueAt: next } });
    await audit(tx, { tenantId, actorUserId: null, action: final ? 'email.failed' : 'email.retry_scheduled', entity: 'email', entityId: id, after: { error: r.error, attempts, nextAttemptAt: next } });
    return final ? 'failed' as const : 'retry' as const;
  });
}

/** Drains a bounded batch of due messages across workspaces (scheduled job). */
export async function dispatchDue(limit = 25) {
  const due = await db().emailDispatch.findMany({ where: { dueAt: { lte: new Date() } }, orderBy: { dueAt: 'asc' }, take: limit });
  const out: Record<string, number> = {};
  for (const d of due) { const r = await deliver(d.tenantId, d.messageId); out[r] = (out[r] ?? 0) + 1; }
  return { processed: due.length, ...out };
}

@Controller('emails')
export class EmailsController {
  @Get()
  async list(@Req() req: Request, @Query() q: Record<string, string | undefined>) {
    const c = await requireTenant(req, { permission: 'email:read' });
    const limit = pageLimit(q.limit); const cur = parseCursor(q.cursor);
    if (q.status && !STATUSES.includes(q.status as never)) throw problems.validation([{ field: 'status', code: 'enum', message: `Giá trị hợp lệ: ${STATUSES.join(', ')}.` }]);
    if (q.entityType && !ENTITY.includes(q.entityType as never)) throw problems.validation([{ field: 'entityType', code: 'enum', message: `Giá trị hợp lệ: ${ENTITY.join(', ')}.` }]);
    return withTenant(c.tenantId, async (tx) => {
      const rows = await tx.emailMessage.findMany({
        where: { ...(q.status ? { status: q.status } : {}), ...(q.entityType ? { entityType: q.entityType } : {}), ...(q.entityId ? { entityId: q.entityId } : {}), AND: [afterCursor(cur)] },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: limit + 1,
      });
      const p = page(rows, limit);
      return { items: await presentEmails(tx, p.items), page: p.page };
    });
  }

  @Get(':id')
  async get(@Req() req: Request, @Param('id') id: string) {
    const c = await requireTenant(req, { permission: 'email:read' });
    return withTenant(c.tenantId, async (tx) => {
      const m = await tx.emailMessage.findUnique({ where: { id } });
      if (!m) throw problems.notFound('Email');
      return (await presentEmails(tx, [m]))[0];
    });
  }

  @Post()
  async create(@Req() req: Request, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const c = await requireTenant(req, { permission: 'email:send' });
    const key = idempotencyKey(req.header('idempotency-key'), true);
    const v = new V(body);
    const ent = v.object('entity', false);
    const input = {
      to: v.str('to', { required: true, max: 254, email: true })!, toName: v.str('toName', { max: 120, nullable: true }) ?? null,
      subject: v.str('subject', { required: true, min: 1, max: 200 })!, body: v.str('body', { required: true, min: 1, max: 20000 })!,
      entityType: ent ? (SEND_ENTITY.includes(ent.type as never) ? String(ent.type) : (v.fail('entity.type', 'enum', `Giá trị hợp lệ: ${SEND_ENTITY.join(', ')}.`), null)) : null,
      entityId: ent ? (typeof ent.id === 'string' && ent.id ? ent.id : (v.fail('entity.id', 'required', 'Bắt buộc nhập.'), null)) : null,
      attachPdf: v.has('attachPdf') ? !!v.bool('attachPdf') : false,
    };
    if (input.attachPdf && input.entityType !== 'quotation' && input.entityType !== 'invoice') v.fail('attachPdf', 'entity', 'Chỉ đính kèm PDF khi email gắn với một báo giá hoặc hoá đơn.');
    if (input.subject && /[\r\n]/.test(input.subject)) v.fail('subject', 'newline', 'Tiêu đề không được xuống dòng.');
    v.done();
    const out = await idempotent<{ id: string }>({ key, scope: `email.create:${c.tenantId}`, actorId: c.userId, fingerprint: input },
      (run) => withTenant(c.tenantId, run), async (tx) => {
        if (input.entityType) { await assertEntity(tx, v, c.permissions, input.entityType, input.entityId!); v.done(); }
        const file = !input.attachPdf ? null : input.entityType === 'quotation' ? await quotationPdf(tx, c.tenantId, input.entityId!) : await invoicePdf(tx, c.tenantId, input.entityId!);
        const row = await enqueueEmail(tx, c, { ...input, attachment: file ? { name: file.name, bytes: file.bytes } : null });
        return { status: 201, body: { id: row.id } };
      });
    if (out.status === 201) await deliver(c.tenantId, out.body.id);
    res.status(out.status);
    return withTenant(c.tenantId, async (tx) => (await presentEmails(tx, [await tx.emailMessage.findUniqueOrThrow({ where: { id: out.body.id } })]))[0]);
  }

  /** `POST /emails/{id}:retry` — a failed message goes back to the queue for one more round of attempts. */
  @Post(':ref')
  async action(@Req() req: Request, @Param('ref') ref: string, @Res({ passthrough: true }) res: Response) {
    const [id, verb] = splitAction(ref);
    if (verb !== 'retry') throw problems.notFound('Thao tác');
    const c = await requireTenant(req, { permission: 'email:send' });
    await withTenant(c.tenantId, async (tx) => {
      const m = await tx.emailMessage.findUnique({ where: { id } });
      if (!m) throw problems.notFound('Email');
      if (m.status !== 'failed') throw problems.conflict('EMAIL_NOT_FAILED', 'Chỉ gửi lại thư đã thất bại.');
      if (await tx.emailSuppression.findFirst({ where: { address: m.toAddress, active: true } })) throw problems.conflict('EMAIL_SUPPRESSED', 'Địa chỉ đang nằm trong danh sách chặn.');
      const now = new Date();
      await tx.emailMessage.update({ where: { id }, data: { status: 'queued', attempts: 0, nextAttemptAt: now, updatedAt: now, version: { increment: 1 } } });
      await tx.emailDispatch.update({ where: { messageId: id }, data: { dueAt: now } });
      await audit(tx, { tenantId: c.tenantId, actorUserId: c.userId, action: 'email.retry_requested', entity: 'email', entityId: id, requestId: c.requestId });
    });
    await deliver(c.tenantId, id);
    res.status(200);
    return withTenant(c.tenantId, async (tx) => (await presentEmails(tx, [await tx.emailMessage.findUniqueOrThrow({ where: { id } })]))[0]);
  }
}

@Controller('email')
export class EmailSettingsController {
  /** What the UI needs to be honest about delivery. Never returns keys. */
  @Get('settings')
  async settings(@Req() req: Request) {
    await requireTenant(req, { permission: 'email:read' });
    const cfg = mailConfig();
    return { configured: cfg.configured, provider: cfg.provider, from: cfg.from, restrictedToDomains: cfg.allowedDomains };
  }

  @Get('suppressions')
  async suppressions(@Req() req: Request) {
    const c = await requireTenant(req, { permission: 'email:read' });
    return withTenant(c.tenantId, async (tx) => ({ items: (await tx.emailSuppression.findMany({ orderBy: { createdAt: 'desc' }, take: 500 })).map(presentSup) }));
  }

  @Post('suppressions')
  async addSuppression(@Req() req: Request, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const c = await requireTenant(req, { permission: 'email:suppress' });
    const v = new V(body);
    const address = v.str('address', { required: true, max: 254, email: true });
    const reason = v.oneOf('reason', ['bounce', 'complaint', 'unsubscribe', 'manual'] as const);
    const note = v.str('note', { max: 500, nullable: true }) ?? null;
    v.done();
    try {
      const s = await withTenant(c.tenantId, async (tx) => {
        const row = await tx.emailSuppression.create({ data: { id: newId('sup'), tenantId: c.tenantId, address: norm(address!), reason: reason!, note, createdById: c.memberId } });
        // Queued mail to that address must not go out after the block.
        const queued = await tx.emailMessage.findMany({ where: { toAddress: row.address, status: 'queued' }, select: { id: true } });
        if (queued.length) {
          await tx.emailMessage.updateMany({ where: { id: { in: queued.map((q) => q.id) } }, data: { status: 'suppressed', nextAttemptAt: null, lastError: `Địa chỉ đã bị chặn (${row.reason}).`, updatedAt: new Date(), version: { increment: 1 } } });
          await tx.emailDispatch.updateMany({ where: { messageId: { in: queued.map((q) => q.id) } }, data: { dueAt: null } });
        }
        await audit(tx, { tenantId: c.tenantId, actorUserId: c.userId, action: 'email.suppression_added', entity: 'email_suppression', entityId: row.id, after: { ...presentSup(row), withheld: queued.length }, requestId: c.requestId });
        return row;
      });
      res.status(201);
      return presentSup(s);
    } catch (e) {
      if (isUniqueViolation(e)) throw problems.validation([{ field: 'address', code: 'EMAIL_ALREADY_SUPPRESSED', message: 'Địa chỉ đã nằm trong danh sách chặn.' }]);
      throw e;
    }
  }

  /** `POST /email/suppressions/{id}:lift` — keeps the entry as history; the address can receive mail again. */
  @Post('suppressions/:ref')
  async lift(@Req() req: Request, @Param('ref') ref: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const [id, verb] = splitAction(ref);
    if (verb !== 'lift') throw problems.notFound('Thao tác');
    const c = await requireTenant(req, { permission: 'email:suppress' });
    const v = new V(body ?? {});
    const reason = v.str('reason', { required: true, min: 3, max: 500 });
    v.done();
    const s = await withTenant(c.tenantId, async (tx) => {
      const cur = await tx.emailSuppression.findUnique({ where: { id } });
      if (!cur) throw problems.notFound('Mục chặn');
      if (!cur.active) throw problems.conflict('SUPPRESSION_ALREADY_LIFTED', 'Mục này đã được gỡ.');
      const row = await tx.emailSuppression.update({ where: { id }, data: { active: false, liftedAt: new Date(), liftedById: c.memberId, liftReason: reason } });
      await audit(tx, { tenantId: c.tenantId, actorUserId: c.userId, action: 'email.suppression_lifted', entity: 'email_suppression', entityId: id, before: presentSup(cur), after: presentSup(row), requestId: c.requestId });
      return row;
    });
    res.status(200);
    return presentSup(s);
  }
}

/** Vercel Cron calls this with `Authorization: Bearer $CRON_SECRET`. Without the secret configured, it is closed. */
@Controller('internal/cron')
export class CronController {
  @Get('email')
  async email(@Req() req: Request) {
    const secret = process.env.CRON_SECRET;
    if (!secret || req.header('authorization') !== `Bearer ${secret}`) throw problems.unauthorized();
    return dispatchDue();
  }
}

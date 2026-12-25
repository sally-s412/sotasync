/**
 * Customer contacts (crm-workspace.yaml: listContacts, createContact, getContact, updateContact) and the Customer 360
 * timeline (getCustomerTimeline). Contacts are archived, never deleted. The timeline is read from the audit log:
 * events on the customer and on records that belong to it (contacts, opportunities, activities, quotations,
 * sales orders, invoices, tickets), newest first.
 */
import { Body, Controller, Get, Param, Patch, Post, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import type { Contact as ContactRow } from '../generated/prisma/client.js';
import { audit } from '../platform/audit.js';
import { requireTenant } from '../platform/auth.js';
import { withTenant, type Tx } from '../platform/db.js';
import { idempotent } from '../platform/idempotency.js';
import { newId } from '../platform/ids.js';
import { afterCursor, employeeRefs, page, pageLimit, parseCursor } from '../platform/present.js';
import { problems } from '../platform/problem.js';
import { idempotencyKey, ifMatch, V } from '../platform/validate.js';

const PHONE = /^[0-9+().\s-]{6,40}$/;

export const presentContact = (c: ContactRow) => ({
  id: c.id, customerId: c.customerId, updatedAt: c.updatedAt.toISOString(), version: c.version, fullName: c.fullName,
  jobTitle: c.jobTitle, email: c.email, phone: c.phone, archived: c.archived,
});

function readFields(v: V, requireName: boolean) {
  const out: Record<string, unknown> = {};
  if (requireName || v.has('fullName')) out.fullName = v.str('fullName', { required: true, min: 1, max: 160 })?.trim();
  if (v.has('jobTitle')) out.jobTitle = v.str('jobTitle', { max: 100, nullable: true }) || null;
  if (v.has('email')) { const e = v.str('email', { max: 254, nullable: true, email: true }); out.email = e ? e.toLowerCase() : null; }
  if (v.has('phone')) {
    const p = v.str('phone', { max: 40, nullable: true });
    if (typeof p === 'string' && p && !PHONE.test(p)) v.fail('phone', 'phone', 'Số điện thoại không hợp lệ.');
    out.phone = p || null;
  }
  return out;
}

@Controller('contacts')
export class ContactsController {
  @Get()
  async list(@Req() req: Request, @Query() q: Record<string, string | undefined>) {
    const c = await requireTenant(req, { permission: 'customer:read', module: 'crm' });
    const limit = pageLimit(q.limit);
    if (q.archived !== undefined && q.archived !== 'true' && q.archived !== 'false') throw problems.validation([{ field: 'archived', code: 'enum', message: 'Chỉ nhận true hoặc false.' }]);
    if (q.customerId !== undefined && (q.customerId.length < 1 || q.customerId.length > 100)) throw problems.validation([{ field: 'customerId', code: 'length', message: 'Mã khách hàng không hợp lệ.' }]);
    const cur = parseCursor(q.cursor);
    const text = (q.q ?? '').trim().slice(0, 200);
    return withTenant(c.tenantId, async (tx) => {
      const rows = await tx.contact.findMany({
        where: {
          archived: q.archived === 'true',
          ...(q.customerId ? { customerId: q.customerId } : {}),
          AND: [text ? { OR: [{ fullName: { contains: text, mode: 'insensitive' as const } }, { email: { contains: text.toLowerCase() } }, { phone: { contains: text } }] } : {}, afterCursor(cur)],
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: limit + 1,
      });
      const p = page(rows, limit);
      return { items: p.items.map(presentContact), page: p.page };
    });
  }

  @Get(':id')
  async get(@Req() req: Request, @Param('id') id: string, @Res({ passthrough: true }) res: Response) {
    const c = await requireTenant(req, { permission: 'customer:read', module: 'crm' });
    const row = await withTenant(c.tenantId, (tx) => tx.contact.findUnique({ where: { id } }));
    if (!row) throw problems.notFound('Liên hệ');
    res.setHeader('ETag', `"${row.version}"`);
    return presentContact(row);
  }

  @Post()
  async create(@Req() req: Request, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const c = await requireTenant(req, { permission: 'customer:write', module: 'crm' });
    const key = idempotencyKey(req.header('idempotency-key'), true);
    const v = new V(body);
    const customerId = v.str('customerId', { required: true, min: 1, max: 100 })!;
    const fields = readFields(v, true);
    v.done();
    const input = { customerId, ...fields };
    const out = await idempotent<ReturnType<typeof presentContact>>({ key, scope: `contact.create:${c.tenantId}`, actorId: c.userId, fingerprint: input },
      (run) => withTenant(c.tenantId, run), async (tx) => {
        if (!(await tx.customer.findUnique({ where: { id: customerId } }))) v.fail('customerId', 'unknown_customer', 'Khách hàng không tồn tại.');
        v.done();
        const row = await tx.contact.create({ data: { id: newId('con'), tenantId: c.tenantId, customerId, fullName: fields.fullName as string,
          jobTitle: (fields.jobTitle as string | null) ?? null, email: (fields.email as string | null) ?? null, phone: (fields.phone as string | null) ?? null,
          createdById: c.memberId, updatedById: c.memberId } });
        const dto = presentContact(row);
        await audit(tx, { tenantId: c.tenantId, actorUserId: c.userId, action: 'contact.created', entity: 'contact', entityId: row.id, after: dto, requestId: c.requestId });
        return { status: 201, body: dto };
      });
    res.status(out.status); res.setHeader('ETag', `"${out.body.version}"`); res.setHeader('Location', `/api/v1/contacts/${out.body.id}`);
    return out.body;
  }

  @Patch(':id')
  async update(@Req() req: Request, @Param('id') id: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const c = await requireTenant(req, { permission: 'customer:write', module: 'crm' });
    const version = ifMatch(req.header('if-match'));
    const v = new V(body);
    const data = readFields(v, false);
    if (v.has('archived')) { if (typeof v.obj.archived === 'boolean') data.archived = v.obj.archived; else v.fail('archived', 'type', 'Chỉ nhận true hoặc false.'); }
    if (v.has('customerId')) v.fail('customerId', 'read_only', 'Không chuyển liên hệ sang khách hàng khác.');
    if (!Object.keys(data).length && !v.errors.length) v.fail('', 'empty', 'Không có trường nào để cập nhật.');
    v.done();
    const dto = await withTenant(c.tenantId, async (tx) => {
      const cur = await tx.contact.findUnique({ where: { id } });
      if (!cur) throw problems.notFound('Liên hệ');
      if (cur.version !== version) throw problems.versionMismatch();
      const n = await tx.contact.updateMany({ where: { id, version }, data: { ...data, version: { increment: 1 }, updatedAt: new Date(), updatedById: c.memberId } });
      if (n.count !== 1) throw problems.versionMismatch();
      const row = await tx.contact.findUniqueOrThrow({ where: { id } });
      const after = presentContact(row);
      const action = data.archived === true && !cur.archived ? 'contact.archived' : data.archived === false && cur.archived ? 'contact.restored' : 'contact.updated';
      await audit(tx, { tenantId: c.tenantId, actorUserId: c.userId, action, entity: 'contact', entityId: id, before: presentContact(cur), after, requestId: c.requestId });
      return after;
    });
    res.setHeader('ETag', `"${dto.version}"`);
    return dto;
  }
}

const statusOf = (j: unknown): string | null => {
  if (!j || typeof j !== 'object') return null;
  const o = j as Record<string, unknown>;
  const s = o.status ?? o.stage ?? o.pipelineStage;
  return typeof s === 'string' ? s : null;
};

async function relatedIds(tx: Tx, customerId: string) {
  const where = { customerId };
  const sel = { select: { id: true } } as const;
  const groups = await Promise.all([
    tx.contact.findMany({ where, ...sel }), tx.opportunity.findMany({ where, ...sel }), tx.activity.findMany({ where, ...sel }),
    tx.quotation.findMany({ where, ...sel }), tx.salesOrder.findMany({ where, ...sel }), tx.invoice.findMany({ where, ...sel }), tx.ticket.findMany({ where, ...sel }),
  ]);
  return [customerId, ...groups.flat().map((r) => r.id)];
}

@Controller('customers')
export class CustomerTimelineController {
  @Get(':id/timeline')
  async timeline(@Req() req: Request, @Param('id') id: string, @Query() q: Record<string, string | undefined>) {
    const c = await requireTenant(req, { permission: 'customer:read', module: 'crm' });
    const limit = pageLimit(q.limit);
    const cur = parseCursor(q.cursor);
    return withTenant(c.tenantId, async (tx) => {
      if (!(await tx.customer.findUnique({ where: { id } }))) throw problems.notFound('Khách hàng');
      const ids = await relatedIds(tx, id);
      const rows = await tx.auditEvent.findMany({
        where: { entityId: { in: ids }, ...(cur ? { OR: [{ at: { lt: cur.at } }, { at: cur.at, id: { lt: cur.id } }] } : {}) },
        orderBy: [{ at: 'desc' }, { id: 'desc' }], take: limit + 1,
      });
      // Actors are users; the contract's EmployeeRef is the member id in this workspace.
      const members = await tx.membership.findMany({ where: { tenantId: c.tenantId, userId: { in: [...new Set(rows.map((r) => r.actorUserId).filter((x): x is string => !!x))] } } });
      const memberOf = new Map(members.map((m) => [m.userId, m.id]));
      const ref = await employeeRefs(tx, c.tenantId, members.map((m) => m.id));
      const p = page(rows.map((r) => ({ ...r, createdAt: r.at })), limit);
      return {
        items: p.items.map((r) => {
          const from = statusOf(r.before), to = statusOf(r.after);
          const mid = r.actorUserId ? memberOf.get(r.actorUserId) : undefined;
          return {
            id: r.id, resource: r.entity, resourceId: r.entityId, action: r.action,
            actor: mid ? ref(mid) : { id: r.actorUserId ?? 'system', displayName: r.actorUserId ? '' : 'Hệ thống' },
            fromStatus: from !== to ? from : null, toStatus: from !== to ? to : null, at: r.at.toISOString(),
          };
        }),
        page: p.page,
      };
    });
  }
}

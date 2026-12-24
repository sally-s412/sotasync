import { Body, Controller, Get, Param, Patch, Post, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { emit } from '../platform/events.js';
import { audit } from '../platform/audit.js';
import { requireTenant, type TenantCtx } from '../platform/auth.js';
import { withTenant, type Tx } from '../platform/db.js';
import { idempotent } from '../platform/idempotency.js';
import { newId } from '../platform/ids.js';
import { problems } from '../platform/problem.js';
import { idempotencyKey, ifMatch, V } from '../platform/validate.js';
import { presentCustomer } from './customers.controller.js';
import { afterCursor, employeeRefs, page as pageOf, pageLimit, parseCursor, splitAction, stamp } from '../platform/present.js';
import type { Lead as LeadRow, Customer as CustomerRow } from '../generated/prisma/client.js';

type Contact = { fullName: string; email: string | null; phone: string | null; jobTitle: string | null };
const STATUSES = ['new', 'qualified', 'converted', 'disqualified'] as const;
const FINAL = new Set(['converted', 'disqualified']);

async function present(tx: Tx, rows: LeadRow[]) {
  const ref = await employeeRefs(tx, rows[0]?.tenantId ?? '', rows.flatMap((r) => [r.ownerId, r.createdById, r.updatedById]));
  return rows.map((r) => ({
    id: r.id, companyName: r.companyName, contact: r.contact as Contact, source: r.source, status: r.status,
    disqualifyReason: r.disqualifyReason, convertedCustomerId: r.convertedCustomerId, owner: ref(r.ownerId), notes: r.notes,
    audit: stamp(r, ref), version: r.version,
  }));
}
type LeadDto = Awaited<ReturnType<typeof present>>[number];

function readContact(v: V, required: boolean): Contact | undefined {
  const c = v.object('contact', required);
  if (!c) { if (c === null) v.fail('contact', 'required', 'Cần thông tin người liên hệ.'); return undefined; }
  const fullName = v.str('fullName', { from: c, path: 'contact.fullName', required: true, min: 1, max: 200 });
  const email = v.str('email', { from: c, path: 'contact.email', max: 254, nullable: true, email: true });
  const phone = v.str('phone', { from: c, path: 'contact.phone', max: 30, nullable: true });
  if (typeof phone === 'string' && !/^[0-9+().\s-]{6,30}$/.test(phone)) v.fail('contact.phone', 'phone', 'Số điện thoại không hợp lệ.');
  const jobTitle = v.str('jobTitle', { from: c, path: 'contact.jobTitle', max: 100, nullable: true });
  return { fullName: fullName ?? '', email: email?.toLowerCase() ?? null, phone: phone ?? null, jobTitle: jobTitle ?? null };
}
async function assertOwner(tx: Tx, v: V, tenantId: string, ownerId: string | undefined) {
  if (!ownerId) return;
  const m = await tx.membership.findFirst({ where: { tenantId, id: ownerId, active: true } });
  if (!m) { v.fail('ownerId', 'unknown_owner', 'Người phụ trách không thuộc không gian làm việc này.'); }
}
const etag = (res: Response, version: number) => res.setHeader('ETag', `"${version}"`);

@Controller('leads')
export class LeadsController {
  @Get()
  async list(@Req() req: Request, @Query() q: Record<string, string | undefined>) {
    const c = await requireTenant(req, { permission: 'lead:read', module: 'crm' });
    const limit = pageLimit(q.limit);
    if (q.status && !STATUSES.includes(q.status as never)) throw problems.validation([{ field: 'status', code: 'enum', message: 'Trạng thái không hợp lệ.' }]);
    const cur = parseCursor(q.cursor);
    const text = (q.q ?? '').trim().slice(0, 200);
    return withTenant(c.tenantId, async (tx) => {
      const rows = await tx.lead.findMany({
        where: {
          ...(q.status ? { status: q.status } : {}),
          AND: [
            text ? { OR: [
              { companyName: { contains: text, mode: 'insensitive' as const } },
              { contact: { path: ['fullName'], string_contains: text } },
              { contact: { path: ['email'], string_contains: text.toLowerCase() } },
            ] } : {},
            afterCursor(cur),
          ],
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: limit + 1,
      });
      const p = pageOf(rows, limit);
      return { items: await present(tx, p.items), page: p.page };
    });
  }

  @Get(':id')
  async get(@Req() req: Request, @Param('id') id: string, @Res({ passthrough: true }) res: Response) {
    const c = await requireTenant(req, { permission: 'lead:read', module: 'crm' });
    return withTenant(c.tenantId, async (tx) => {
      const r = await tx.lead.findUnique({ where: { id } });
      if (!r) throw problems.notFound('Lead');
      etag(res, r.version);
      return (await present(tx, [r]))[0];
    });
  }

  @Post()
  async create(@Req() req: Request, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const c = await requireTenant(req, { permission: 'lead:write', module: 'crm' });
    const key = idempotencyKey(req.header('idempotency-key'), true);
    const v = new V(body);
    const companyName = v.str('companyName', { required: true, min: 2, max: 200 });
    const contact = readContact(v, true);
    const source = v.str('source', { required: true, min: 1, max: 100 });
    const ownerId = v.str('ownerId', { required: true, min: 1, max: 64 });
    const notes = v.str('notes', { max: 2000, nullable: true }) ?? null;
    v.done();
    const out = await idempotent<LeadDto>({ key, scope: `lead.create:${c.tenantId}`, actorId: c.userId, fingerprint: { companyName, contact, source, ownerId, notes } },
      (run) => withTenant(c.tenantId, run), async (tx) => {
        await assertOwner(tx, v, c.tenantId, ownerId ?? undefined); v.done();
        const row = await tx.lead.create({ data: { id: newId('lead'), tenantId: c.tenantId, companyName: companyName!, contact: contact!, source: source!, status: 'new',
          ownerId: ownerId!, notes, createdById: c.memberId, updatedById: c.memberId } });
        const lead = (await present(tx, [row]))[0];
        await audit(tx, { tenantId: c.tenantId, actorUserId: c.userId, action: 'lead.created', entity: 'lead', entityId: row.id, after: lead, requestId: c.requestId });
        await emit(tx, c.tenantId, 'lead.created', { leadId: row.id, source: row.source });
        return { status: 201, body: lead };
      });
    res.status(out.status); etag(res, out.body.version); res.setHeader('Location', `/api/v1/leads/${out.body.id}`);
    return out.body;
  }

  @Patch(':id')
  async update(@Req() req: Request, @Param('id') id: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const c = await requireTenant(req, { permission: 'lead:write', module: 'crm' });
    const version = ifMatch(req.header('if-match'));
    const v = new V(body);
    const data: Partial<Pick<LeadRow, 'companyName' | 'source' | 'ownerId' | 'notes'>> & { contact?: Contact } = {};
    if (v.has('companyName')) data.companyName = v.str('companyName', { required: true, min: 2, max: 200 }) ?? undefined;
    if (v.has('contact')) data.contact = readContact(v, true);
    if (v.has('source')) data.source = v.str('source', { required: true, min: 1, max: 100 }) ?? undefined;
    if (v.has('ownerId')) data.ownerId = v.str('ownerId', { required: true, min: 1, max: 64 }) ?? undefined;
    if (v.has('notes')) data.notes = v.str('notes', { max: 2000, nullable: true }) ?? null;
    if (!Object.keys(data).length && !v.errors.length) v.fail('', 'empty', 'Không có trường nào để cập nhật.');
    v.done();
    const lead = await withTenant(c.tenantId, async (tx) => {
      const cur = await tx.lead.findUnique({ where: { id } });
      if (!cur) throw problems.notFound('Lead');
      if (FINAL.has(cur.status)) throw problems.conflict('LEAD_NOT_EDITABLE', 'Lead đã chuyển đổi hoặc bị loại nên không sửa được.');
      if (cur.version !== version) throw problems.versionMismatch();
      await assertOwner(tx, v, c.tenantId, data.ownerId); v.done();
      return this.write(tx, c, cur, data, 'lead.updated');
    });
    etag(res, lead.version);
    return lead;
  }

  /** `POST /leads/{id}:qualify | :disqualify | :convert` (action suffix after the colon, contract style). */
  @Post(':ref')
  async action(@Req() req: Request, @Param('ref') ref: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const [id, verb] = splitAction(ref);
    if (verb === 'qualify' || verb === 'disqualify') {
      const c = await requireTenant(req, { permission: 'lead:write', module: 'crm' });
      const version = ifMatch(req.header('if-match'));
      let reason: string | undefined;
      if (verb === 'disqualify') { const v = new V(body ?? {}); reason = v.str('reason', { required: true, min: 3, max: 500 }) ?? undefined; v.done(); }
      const lead = await withTenant(c.tenantId, async (tx) => {
        const cur = await tx.lead.findUnique({ where: { id } });
        if (!cur) throw problems.notFound('Lead');
        if (cur.version !== version) throw problems.versionMismatch();
        const allowed = verb === 'qualify' ? cur.status === 'new' : cur.status === 'new' || cur.status === 'qualified';
        if (!allowed) throw problems.conflict('LEAD_INVALID_TRANSITION', `Không thể ${verb === 'qualify' ? 'xác nhận' : 'loại'} lead ở trạng thái “${cur.status}”.`);
        return this.write(tx, c, cur, verb === 'qualify' ? { status: 'qualified' } : { status: 'disqualified', disqualifyReason: reason }, `lead.${verb === 'qualify' ? 'qualified' : 'disqualified'}`);
      });
      etag(res, lead.version); res.status(200);
      return lead;
    }
    if (verb === 'convert') return this.convert(req, id, body, res);
    throw problems.notFound('Thao tác');
  }

  private async convert(req: Request, id: string, body: unknown, res: Response) {
    const c = await requireTenant(req, { permission: 'lead:convert', module: 'crm' });
    const key = idempotencyKey(req.header('idempotency-key'), true);
    const version = ifMatch(req.header('if-match'));
    const v = new V(body);
    const mode = v.oneOf('mode', ['create', 'link'] as const);
    let input: { name: string; industry: string; ownerId: string; taxCode: string | null; city: string | null } | undefined;
    let customerId: string | undefined;
    if (mode === 'create') {
      const cu = v.object('customer', true);
      if (cu) {
        const name = v.str('name', { from: cu, path: 'customer.name', required: true, min: 2, max: 200 });
        const industry = v.str('industry', { from: cu, path: 'customer.industry', required: true, min: 1, max: 100 });
        const ownerId = v.str('ownerId', { from: cu, path: 'customer.ownerId', required: true, min: 1, max: 64 });
        const taxCode = v.str('taxCode', { from: cu, path: 'customer.taxCode', max: 13, nullable: true }) ?? null;
        if (taxCode && !/^[0-9]{10}([0-9]{3})?$/.test(taxCode)) v.fail('customer.taxCode', 'pattern', 'Mã số thuế gồm 10 hoặc 13 chữ số.');
        const city = v.str('city', { from: cu, path: 'customer.city', max: 100, nullable: true }) ?? null;
        input = { name: name!, industry: industry!, ownerId: ownerId!, taxCode, city };
      }
    } else if (mode === 'link') customerId = v.str('customerId', { required: true, min: 1, max: 64 }) ?? undefined;
    v.done();
    const out = await idempotent<{ lead: LeadDto; customer: unknown }>({ key, scope: `lead.convert:${c.tenantId}`, actorId: c.userId, fingerprint: { id, mode, input, customerId } },
      (run) => withTenant(c.tenantId, run), async (tx) => {
        const cur = await tx.lead.findUnique({ where: { id } });
        if (!cur) throw problems.notFound('Lead');
        if (cur.version !== version) throw problems.versionMismatch();
        if (cur.status !== 'qualified') throw problems.conflict('LEAD_NOT_QUALIFIED', 'Chỉ chuyển đổi được lead đã xác nhận (qualified).');
        let customer: CustomerRow | null;
        if (mode === 'create') {
          await assertOwner(tx, v, c.tenantId, input!.ownerId); v.done();
          customer = await tx.customer.create({ data: { id: newId('cus'), tenantId: c.tenantId, name: input!.name, industry: input!.industry, ownerId: input!.ownerId,
            taxCode: input!.taxCode, city: input!.city, primaryContact: cur.contact as object, pipelineStage: 'qualified', sourceLeadId: cur.id, createdById: c.memberId, updatedById: c.memberId } });
          await audit(tx, { tenantId: c.tenantId, actorUserId: c.userId, action: 'customer.created', entity: 'customer', entityId: customer.id, after: { name: customer.name, sourceLeadId: cur.id }, requestId: c.requestId });
        } else {
          customer = await tx.customer.findUnique({ where: { id: customerId! } });
          if (!customer) throw problems.validation([{ field: 'customerId', code: 'unknown_customer', message: 'Khách hàng không tồn tại.' }]);
        }
        const lead = await this.write(tx, c, cur, { status: 'converted', convertedCustomerId: customer.id }, 'lead.converted');
        return { status: 200, body: { lead, customer: await presentCustomer(tx, customer) } };
      });
    etag(res, out.body.lead.version); res.status(200);
    return out.body;
  }

  /** Optimistic write: the WHERE on version makes a concurrent change lose with 412, never overwrite. */
  private async write(tx: Tx, c: TenantCtx, cur: LeadRow, data: Record<string, unknown>, action: string) {
    const n = await tx.lead.updateMany({ where: { id: cur.id, version: cur.version }, data: { ...data, version: { increment: 1 }, updatedAt: new Date(), updatedById: c.memberId } });
    if (n.count !== 1) throw problems.versionMismatch();
    const row = await tx.lead.findUniqueOrThrow({ where: { id: cur.id } });
    const [before, after] = await present(tx, [cur, row]);
    await audit(tx, { tenantId: c.tenantId, actorUserId: c.userId, action, entity: 'lead', entityId: cur.id, before, after, requestId: c.requestId });
    return after;
  }
}

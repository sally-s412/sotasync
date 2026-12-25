import { Body, Controller, Get, Param, Patch, Post, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import type { Customer as CustomerRow } from '../generated/prisma/client.js';
import { audit } from '../platform/audit.js';
import { requireTenant } from '../platform/auth.js';
import { Prisma, withTenant, type Tx } from '../platform/db.js';
import { idempotent } from '../platform/idempotency.js';
import { newId } from '../platform/ids.js';
import { afterCursor, employeeRefs, page, pageLimit, parseCursor, stamp } from '../platform/present.js';
import { problems } from '../platform/problem.js';
import { idempotencyKey, ifMatch, V } from '../platform/validate.js';

const STAGES = ['lead', 'qualified', 'proposal', 'negotiation', 'won'] as const;
const TAX = /^[0-9]{10}([0-9]{3})?$/;

export async function presentCustomers(tx: Tx, rows: CustomerRow[]) {
  const ref = await employeeRefs(tx, rows[0]?.tenantId ?? '', rows.flatMap((c) => [c.ownerId, c.createdById, c.updatedById]));
  return rows.map((c) => ({
    id: c.id, name: c.name, taxCode: c.taxCode, industry: c.industry, city: c.city, primaryContact: c.primaryContact ?? null, owner: ref(c.ownerId),
    pipelineStage: c.pipelineStage, healthScore: null, sourceLeadId: c.sourceLeadId, audit: stamp(c, ref), version: c.version,
  }));
}
export const presentCustomer = async (tx: Tx, c: CustomerRow) => (await presentCustomers(tx, [c]))[0];

export function readContact(v: V) {
  const c = v.object('primaryContact', false);
  if (!c) return c;
  const fullName = v.str('fullName', { from: c, path: 'primaryContact.fullName', required: true, min: 1, max: 200 });
  const email = v.str('email', { from: c, path: 'primaryContact.email', max: 254, nullable: true, email: true });
  const phone = v.str('phone', { from: c, path: 'primaryContact.phone', max: 30, nullable: true });
  if (typeof phone === 'string' && !/^[0-9+().\s-]{6,30}$/.test(phone)) v.fail('primaryContact.phone', 'phone', 'Số điện thoại không hợp lệ.');
  const jobTitle = v.str('jobTitle', { from: c, path: 'primaryContact.jobTitle', max: 100, nullable: true });
  return { fullName: fullName ?? '', email: email?.toLowerCase() ?? null, phone: phone ?? null, jobTitle: jobTitle ?? null };
}
export function readTax(v: V) {
  const t = v.str('taxCode', { max: 13, nullable: true });
  if (typeof t === 'string' && !TAX.test(t)) v.fail('taxCode', 'pattern', 'Mã số thuế gồm 10 hoặc 13 chữ số.');
  return t;
}
/** D-W1-2 is open; until decided, a tax code may belong to one customer per workspace (the contract's example error). */
async function assertTaxFree(tx: Tx, v: V, taxCode: string | null | undefined, exceptId?: string) {
  if (!taxCode) return;
  const dup = await tx.customer.findFirst({ where: { taxCode, ...(exceptId ? { id: { not: exceptId } } : {}) } });
  if (dup) v.fail('taxCode', 'CUSTOMER_TAX_CODE_EXISTS', 'Mã số thuế đã được dùng cho khách hàng khác.');
}
async function assertMember(tx: Tx, v: V, field: string, tenantId: string, id: string | null | undefined) {
  if (!id) return;
  if (!(await tx.membership.findFirst({ where: { tenantId, id, active: true } }))) v.fail(field, 'unknown_owner', 'Người phụ trách không thuộc không gian làm việc này.');
}

@Controller('customers')
export class CustomersController {
  @Get()
  async list(@Req() req: Request, @Query() q: Record<string, string | undefined>) {
    const c = await requireTenant(req, { permission: 'customer:read', module: 'crm' });
    const limit = pageLimit(q.limit);
    if (q.pipelineStage && !STAGES.includes(q.pipelineStage as never)) throw problems.validation([{ field: 'pipelineStage', code: 'enum', message: 'Giai đoạn không hợp lệ.' }]);
    const cur = parseCursor(q.cursor);
    const text = (q.q ?? '').trim().slice(0, 200);
    return withTenant(c.tenantId, async (tx) => {
      const rows = await tx.customer.findMany({
        where: {
          ...(q.pipelineStage ? { pipelineStage: q.pipelineStage } : {}),
          ...(q.ownerId ? { ownerId: q.ownerId } : {}),
          AND: [text ? { OR: [{ name: { contains: text, mode: 'insensitive' as const } }, { taxCode: { startsWith: text } }] } : {}, afterCursor(cur)],
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: limit + 1,
      });
      const p = page(rows, limit);
      return { items: await presentCustomers(tx, p.items), page: p.page };
    });
  }

  @Get(':id')
  async get(@Req() req: Request, @Param('id') id: string, @Res({ passthrough: true }) res: Response) {
    const c = await requireTenant(req, { permission: 'customer:read', module: 'crm' });
    return withTenant(c.tenantId, async (tx) => {
      const row = await tx.customer.findUnique({ where: { id } });
      if (!row) throw problems.notFound('Khách hàng');
      res.setHeader('ETag', `"${row.version}"`);
      return presentCustomer(tx, row);
    });
  }

  @Post()
  async create(@Req() req: Request, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const c = await requireTenant(req, { permission: 'customer:write', module: 'crm' });
    const key = idempotencyKey(req.header('idempotency-key'), true);
    const v = new V(body);
    const input = {
      name: v.str('name', { required: true, min: 2, max: 200 })!,
      taxCode: readTax(v) ?? null,
      industry: v.str('industry', { required: true, min: 1, max: 100 })!,
      city: v.str('city', { max: 100, nullable: true }) ?? null,
      primaryContact: readContact(v) ?? null,
      ownerId: v.str('ownerId', { required: true, min: 1, max: 64 })!,
    };
    v.done();
    const out = await idempotent<Awaited<ReturnType<typeof presentCustomer>>>({ key, scope: `customer.create:${c.tenantId}`, actorId: c.userId, fingerprint: input },
      (run) => withTenant(c.tenantId, run), async (tx) => {
        await assertMember(tx, v, 'ownerId', c.tenantId, input.ownerId); await assertTaxFree(tx, v, input.taxCode); v.done();
        const row = await tx.customer.create({ data: { id: newId('cus'), tenantId: c.tenantId, ...input, primaryContact: input.primaryContact ?? undefined,
          pipelineStage: 'lead', createdById: c.memberId, updatedById: c.memberId } });
        const dto = await presentCustomer(tx, row);
        await audit(tx, { tenantId: c.tenantId, actorUserId: c.userId, action: 'customer.created', entity: 'customer', entityId: row.id, after: dto, requestId: c.requestId });
        return { status: 201, body: dto };
      });
    res.status(out.status); res.setHeader('ETag', `"${out.body.version}"`); res.setHeader('Location', `/api/v1/customers/${out.body.id}`);
    return out.body;
  }

  @Patch(':id')
  async update(@Req() req: Request, @Param('id') id: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const c = await requireTenant(req, { permission: 'customer:write', module: 'crm' });
    const version = ifMatch(req.header('if-match'));
    const v = new V(body);
    const data: Record<string, unknown> = {};
    if (v.has('name')) data.name = v.str('name', { required: true, min: 2, max: 200 });
    if (v.has('taxCode')) data.taxCode = readTax(v) ?? null;
    if (v.has('industry')) data.industry = v.str('industry', { required: true, min: 1, max: 100 });
    if (v.has('city')) data.city = v.str('city', { max: 100, nullable: true }) ?? null;
    if (v.has('primaryContact')) { const pc = readContact(v); data.primaryContact = pc === null ? null : pc; }
    if (v.has('ownerId')) data.ownerId = v.str('ownerId', { required: true, min: 1, max: 64 });
    if (v.has('pipelineStage')) v.fail('pipelineStage', 'read_only', 'Giai đoạn chưa chỉnh được qua API này (D-W1-1).');
    if (!Object.keys(data).length && !v.errors.length) v.fail('', 'empty', 'Không có trường nào để cập nhật.');
    v.done();
    const dto = await withTenant(c.tenantId, async (tx) => {
      const cur = await tx.customer.findUnique({ where: { id } });
      if (!cur) throw problems.notFound('Khách hàng');
      if (cur.version !== version) throw problems.versionMismatch();
      await assertMember(tx, v, 'ownerId', c.tenantId, data.ownerId as string | undefined);
      await assertTaxFree(tx, v, data.taxCode as string | null | undefined, id); v.done();
      const patch = { ...data, ...(data.primaryContact === null ? { primaryContact: Prisma.DbNull } : {}) };
      const n = await tx.customer.updateMany({ where: { id, version }, data: { ...patch, version: { increment: 1 }, updatedAt: new Date(), updatedById: c.memberId } });
      if (n.count !== 1) throw problems.versionMismatch();
      const row = await tx.customer.findUniqueOrThrow({ where: { id } });
      const [before, after] = await presentCustomers(tx, [cur, row]);
      await audit(tx, { tenantId: c.tenantId, actorUserId: c.userId, action: 'customer.updated', entity: 'customer', entityId: id, before, after, requestId: c.requestId });
      return after;
    });
    res.setHeader('ETag', `"${dto.version}"`);
    return dto;
  }
}

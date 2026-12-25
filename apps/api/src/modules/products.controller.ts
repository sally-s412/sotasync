import { Body, Controller, Get, Param, Patch, Post, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import type { Product as ProductRow } from '../generated/prisma/client.js';
import { audit } from '../platform/audit.js';
import { requireTenant } from '../platform/auth.js';
import { isUniqueViolation, withTenant, type Tx } from '../platform/db.js';
import { idempotent } from '../platform/idempotency.js';
import { newId } from '../platform/ids.js';
import { afterCursor, employeeRefs, page, pageLimit, parseCursor, stamp } from '../platform/present.js';
import { problems } from '../platform/problem.js';
import { idempotencyKey, ifMatch, V } from '../platform/validate.js';

export const TYPES = ['service', 'license', 'hardware', 'other'] as const;
const SKU = /^[A-Z0-9][A-Z0-9-]{1,39}$/;
const MAX_AMOUNT = 1e15;

export async function presentProducts(tx: Tx, rows: ProductRow[]) {
  const ref = await employeeRefs(tx, rows[0]?.tenantId ?? '', rows.flatMap((p) => [p.createdById, p.updatedById]));
  return rows.map((p) => ({ id: p.id, sku: p.sku, name: p.name, type: p.type, unit: p.unit, unitPrice: { amount: Number(p.unitPrice), currency: p.currency },
    description: p.description, active: p.active, audit: stamp(p, ref), version: p.version }));
}

export function readSku(v: V, required: boolean) {
  const s = v.str('sku', { required, min: 2, max: 40 });
  if (typeof s !== 'string') return undefined;
  const up = s.toUpperCase();
  if (!SKU.test(up)) v.fail('sku', 'pattern', 'SKU gồm chữ in hoa, số và dấu gạch ngang (2–40 ký tự).');
  return up;
}
export function readPrice(v: V, required: boolean) {
  const o = v.object('unitPrice', required);
  if (!o) return undefined;
  if (!Number.isSafeInteger(o.amount) || (o.amount as number) < 0 || (o.amount as number) > MAX_AMOUNT) { v.fail('unitPrice.amount', 'range', 'Đơn giá là số nguyên không âm.'); return undefined; }
  if (o.currency !== 'VND') { v.fail('unitPrice.currency', 'currency', 'Hiện chỉ hỗ trợ VND.'); return undefined; }
  return o.amount as number;
}
const skuTaken = () => problems.validation([{ field: 'sku', code: 'PRODUCT_SKU_EXISTS', message: 'SKU đã tồn tại trong không gian làm việc.' }]);

@Controller('products')
export class ProductsController {
  @Get()
  async list(@Req() req: Request, @Query() q: Record<string, string | undefined>) {
    const c = await requireTenant(req, { permission: 'product:read', module: 'sales' });
    const limit = pageLimit(q.limit); const cur = parseCursor(q.cursor);
    if (q.active && q.active !== 'true' && q.active !== 'false') throw problems.validation([{ field: 'active', code: 'enum', message: 'Giá trị hợp lệ: true, false.' }]);
    const text = (q.q ?? '').trim().slice(0, 200);
    return withTenant(c.tenantId, async (tx) => {
      const rows = await tx.product.findMany({
        where: { ...(q.active ? { active: q.active === 'true' } : {}),
          AND: [text ? { OR: [{ name: { contains: text, mode: 'insensitive' as const } }, { sku: { contains: text.toUpperCase() } }] } : {}, afterCursor(cur)] },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: limit + 1,
      });
      const p = page(rows, limit);
      return { items: await presentProducts(tx, p.items), page: p.page };
    });
  }

  @Get(':id')
  async get(@Req() req: Request, @Param('id') id: string, @Res({ passthrough: true }) res: Response) {
    const c = await requireTenant(req, { permission: 'product:read', module: 'sales' });
    return withTenant(c.tenantId, async (tx) => {
      const row = await tx.product.findUnique({ where: { id } });
      if (!row) throw problems.notFound('Sản phẩm');
      res.setHeader('ETag', `"${row.version}"`);
      return (await presentProducts(tx, [row]))[0];
    });
  }

  @Post()
  async create(@Req() req: Request, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const c = await requireTenant(req, { permission: 'product:write', module: 'sales' });
    const key = idempotencyKey(req.header('idempotency-key'), true);
    const v = new V(body);
    const input = {
      sku: readSku(v, true)!, name: v.str('name', { required: true, min: 2, max: 200 })!, type: v.oneOf('type', TYPES)!,
      unit: v.str('unit', { required: true, min: 1, max: 30 })!, unitPrice: readPrice(v, true)!, description: v.str('description', { max: 2000, nullable: true }) ?? null,
    };
    v.done();
    try {
      const out = await idempotent<Awaited<ReturnType<typeof presentProducts>>[number]>({ key, scope: `product.create:${c.tenantId}`, actorId: c.userId, fingerprint: input },
        (run) => withTenant(c.tenantId, run), async (tx) => {
          if (await tx.product.findFirst({ where: { sku: input.sku } })) throw skuTaken();
          const row = await tx.product.create({ data: { id: newId('prd'), tenantId: c.tenantId, sku: input.sku, name: input.name, type: input.type, unit: input.unit,
            currency: 'VND', unitPrice: BigInt(input.unitPrice), description: input.description, createdById: c.memberId, updatedById: c.memberId } });
          const [dto] = await presentProducts(tx, [row]);
          await audit(tx, { tenantId: c.tenantId, actorUserId: c.userId, action: 'product.created', entity: 'product', entityId: row.id, after: dto, requestId: c.requestId });
          return { status: 201, body: dto };
        });
      res.status(out.status); res.setHeader('ETag', `"${out.body.version}"`);
      return out.body;
    } catch (e) { if (isUniqueViolation(e)) throw skuTaken(); throw e; }
  }

  @Patch(':id')
  async update(@Req() req: Request, @Param('id') id: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const c = await requireTenant(req, { permission: 'product:write', module: 'sales' });
    const version = ifMatch(req.header('if-match'));
    const v = new V(body);
    const data: Record<string, unknown> = {};
    if (v.has('sku')) data.sku = readSku(v, true);
    if (v.has('name')) data.name = v.str('name', { required: true, min: 2, max: 200 });
    if (v.has('type')) data.type = v.oneOf('type', TYPES);
    if (v.has('unit')) data.unit = v.str('unit', { required: true, min: 1, max: 30 });
    if (v.has('unitPrice')) { const p = readPrice(v, true); if (p !== undefined) data.unitPrice = BigInt(p); }
    if (v.has('description')) data.description = v.str('description', { max: 2000, nullable: true }) ?? null;
    if (v.has('active')) data.active = v.bool('active');
    if (!Object.keys(data).length && !v.errors.length) v.fail('', 'empty', 'Không có trường nào để cập nhật.');
    v.done();
    try {
      const dto = await withTenant(c.tenantId, async (tx) => {
        const cur = await tx.product.findUnique({ where: { id } });
        if (!cur) throw problems.notFound('Sản phẩm');
        if (cur.version !== version) throw problems.versionMismatch();
        if (data.sku && data.sku !== cur.sku && (await tx.product.findFirst({ where: { sku: data.sku as string } }))) throw skuTaken();
        const n = await tx.product.updateMany({ where: { id, version }, data: { ...data, version: { increment: 1 }, updatedAt: new Date(), updatedById: c.memberId } });
        if (n.count !== 1) throw problems.versionMismatch();
        const [before, after] = await presentProducts(tx, [cur, await tx.product.findUniqueOrThrow({ where: { id } })]);
        await audit(tx, { tenantId: c.tenantId, actorUserId: c.userId, action: 'product.updated', entity: 'product', entityId: id, before, after, requestId: c.requestId });
        return after;
      });
      res.setHeader('ETag', `"${dto.version}"`);
      return dto;
    } catch (e) { if (isUniqueViolation(e)) throw skuTaken(); throw e; }
  }
}

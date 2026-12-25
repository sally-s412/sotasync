import { Body, Controller, Get, Param, Patch, Post, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import type { Quotation as QuotationRow, SalesOrder as SalesOrderRow, Tenant } from '../generated/prisma/client.js';
import { audit } from '../platform/audit.js';
import { deliverAll, mailMembers, membersWith } from '../platform/notify-email.js';
import { appOrigin } from './sso.controller.js';
import { requireTenant, type TenantCtx } from '../platform/auth.js';
import { Prisma, withTenant, type Tx } from '../platform/db.js';
import { idempotent } from '../platform/idempotency.js';
import { newId } from '../platform/ids.js';
import { afterCursor, employeeRefs, isoDate, page, pageLimit, parseCursor, splitAction, stamp, todayIn, type Ref } from '../platform/present.js';
import { Problem, problems } from '../platform/problem.js';
import { nextNumber } from '../platform/sequence.js';
import { idempotencyKey, ifMatch, V } from '../platform/validate.js';

/*
 * Quotations: contracts/openapi/quotations.yaml (W2 approval, W3 customer response) and the draft extension
 * contracts/openapi/erp-controls.yaml (second-person verification of acceptance evidence, workspace controls).
 * Draft sales orders: contracts/openapi/sales-orders.yaml.
 */

const STATUSES = ['draft', 'pending_approval', 'approved', 'changes_requested'] as const;
const EDITABLE = new Set(['draft', 'changes_requested']);
const HTTPS = /^https:\/\/[^/?#\s]+/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_AMOUNT = 1_000_000_000_000_000; // 10^15 đồng: far above any real quote, well inside double precision.

type Money = { amount: number; currency: string };
type LineIn = { productId: string | null; description: string; unit: string | null; quantity: number; unitPrice: Money; discountPercent: number };
type Line = LineIn & { lineNo: number; lineTotal: Money };
type Totals = { subtotal: Money; discountTotal: Money; taxTotal: Money; grandTotal: Money };
type Stamped = { at: string; by: string };
type Verification = { status: 'awaiting' | 'verified' | 'rejected'; at?: string; by?: string; note?: string | null };
type CustomerResponse = { decision: 'accepted' | 'rejected'; note: string; evidenceUrl: string } & Stamped & { verification?: Verification };
type Delivery = { channel: string; note?: string | null } & Stamped;

/** Round half up to whole đồng per line (proposal D-W2-5). Tax is 0 until the VAT rule is decided. */
const round = (x: number) => Math.round(Number(x.toFixed(6)));
export function computeTotals(lines: LineIn[], currency: string): { lines: Line[]; totals: Totals } {
  let gross = 0; let net = 0;
  const out = lines.map((l, i) => {
    const g = round(l.quantity * l.unitPrice.amount);
    const t = round((l.quantity * l.unitPrice.amount * (100 - l.discountPercent)) / 100);
    gross += g; net += t;
    return { ...l, lineNo: i + 1, lineTotal: { amount: t, currency } };
  });
  const m = (amount: number) => ({ amount, currency });
  return { lines: out, totals: { subtotal: m(net), discountTotal: m(gross - net), taxTotal: m(0), grandTotal: m(net) } };
}

function readLines(v: V, currency: string): LineIn[] | undefined {
  const raw = v.obj.lines;
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > 200) { v.fail('lines', 'count', 'Cần từ 1 đến 200 dòng.'); return undefined; }
  return raw.map((r, i) => {
    const p = `lines[${i}]`;
    if (typeof r !== 'object' || r === null || Array.isArray(r)) { v.fail(p, 'type', 'Dòng không hợp lệ.'); return undefined as never; }
    const o = r as Record<string, unknown>;
    const description = v.str('description', { from: o, path: `${p}.description`, required: true, min: 1, max: 500 });
    const unit = v.str('unit', { from: o, path: `${p}.unit`, max: 30, nullable: true }) ?? null;
    const productId = v.str('productId', { from: o, path: `${p}.productId`, max: 100, nullable: true }) ?? null;
    const q = o.quantity;
    if (typeof q !== 'number' || !Number.isFinite(q) || q <= 0 || q > 1e9) v.fail(`${p}.quantity`, 'range', 'Số lượng phải lớn hơn 0.');
    const d = o.discountPercent ?? 0;
    if (typeof d !== 'number' || !Number.isFinite(d) || d < 0 || d > 100) v.fail(`${p}.discountPercent`, 'range', 'Chiết khấu từ 0 đến 100%.');
    const up = o.unitPrice as Record<string, unknown> | undefined;
    if (!up || typeof up !== 'object' || !Number.isSafeInteger(up.amount) || (up.amount as number) < 0 || (up.amount as number) > MAX_AMOUNT) v.fail(`${p}.unitPrice.amount`, 'range', 'Đơn giá là số nguyên không âm.');
    else if (up.currency !== currency) v.fail(`${p}.unitPrice.currency`, 'currency', `Đơn giá phải cùng tiền tệ ${currency}.`);
    return { productId, description: description ?? '', unit, quantity: q as number, unitPrice: { amount: (up?.amount as number) ?? 0, currency }, discountPercent: d as number };
  });
}
/** Lines that reference the catalogue must point at an active product of this workspace (RLS scopes the lookup). */
async function assertProducts(tx: Tx, v: V, lines: { productId?: string | null }[]) {
  const ids = [...new Set(lines.map((l) => l.productId).filter((x): x is string => !!x))];
  if (!ids.length) return;
  const ok = new Set((await tx.product.findMany({ where: { id: { in: ids }, active: true }, select: { id: true } })).map((p) => p.id));
  lines.forEach((l, i) => { if (l.productId && !ok.has(l.productId)) v.fail(`lines[${i}].productId`, 'unknown_product', 'Sản phẩm không tồn tại hoặc đã ngừng bán.'); });
}
function readValidUntil(v: V, required: boolean, today: string) {
  const s = v.str('validUntil', { required, max: 10 });
  if (typeof s !== 'string') return undefined;
  if (!DATE.test(s) || Number.isNaN(Date.parse(`${s}T00:00:00Z`))) { v.fail('validUntil', 'date', 'Ngày không hợp lệ (YYYY-MM-DD).'); return undefined; }
  if (s < today) v.fail('validUntil', 'past', 'Ngày hiệu lực không được ở quá khứ.');
  return s;
}
const httpsUrl = (v: V, k: string) => {
  const s = v.str(k, { required: true, min: 9, max: 2048 });
  if (typeof s === 'string' && (!HTTPS.test(s) || !URL.canParse(s))) v.fail(k, 'https', 'Cần một đường dẫn https hợp lệ.');
  return s ?? undefined;
};


interface View { c: TenantCtx; tenant: Pick<Tenant, 'allowSelfApproval' | 'acceptanceVerification'>; today: string; origin: string; mail: string[] }

/** What the caller may do now. Mirrors the checks in each action, so the UI never offers a button that would fail. */
function actionsFor(q: QuotationRow, hasContract: boolean, hasOrder: boolean, x: View) {
  const can = (p: string) => x.c.permissions.includes(p);
  const isOwner = q.ownerId === x.c.memberId;
  const valid = x.today <= isoDate(q.validUntil);
  const allowed: string[] = [];
  if (EDITABLE.has(q.status) && isOwner && can('quotation:create')) allowed.push('edit', 'submit');
  if (q.status === 'pending_approval' && can('quotation:approve') && (x.tenant.allowSelfApproval || !isSelf(q, x.c))) allowed.push('approve', 'request_changes');
  const post: string[] = [];
  if (q.status === 'approved') {
    const recorder = isOwner && can('quotation:record-customer-response');
    const r = q.customerResponse as CustomerResponse | null;
    if (recorder && q.deliveryStatus === 'not_sent' && valid) post.push('mark_sent');
    if (recorder && q.deliveryStatus === 'sent') post.push('record_response');
    if (recorder && (q.deliveryStatus === 'not_sent' || q.deliveryStatus === 'sent') && !valid) post.push('expire');
    if (q.deliveryStatus === 'accepted' && x.tenant.acceptanceVerification && r?.verification?.status === 'awaiting'
      && can('quotation:verify-response') && r.by !== x.c.memberId && !isOwner) post.push('verify_response');
    if (q.deliveryStatus === 'accepted' && !hasContract && isOwner && can('sales-order:create')) post.push('record_contract');
    if (q.deliveryStatus === 'accepted' && hasContract && !hasOrder && verified(q, x) && can('sales-order:create')) post.push('create_order');
  }
  return { allowed, post };
}
const isSelf = (q: QuotationRow, c: TenantCtx) => q.ownerId === c.memberId || q.createdById === c.memberId;
const verified = (q: QuotationRow, x: View) => !x.tenant.acceptanceVerification || (q.customerResponse as CustomerResponse | null)?.verification?.status === 'verified';

async function present(tx: Tx, q: QuotationRow, x: View) {
  const [events, contract, order, customer] = await Promise.all([
    tx.quotationEvent.findMany({ where: { quotationId: q.id }, orderBy: [{ at: 'asc' }, { id: 'asc' }] }),
    tx.contract.findFirst({ where: { quotationId: q.id } }),
    tx.salesOrder.findFirst({ where: { quotationId: q.id } }),
    tx.customer.findUnique({ where: { id: q.customerId } }),
  ]);
  const r = q.customerResponse as CustomerResponse | null; const d = q.delivery as Delivery | null;
  const ref = await employeeRefs(tx, q.tenantId, [q.ownerId, q.createdById, q.updatedById, r?.by, r?.verification?.by, d?.by, contract?.recordedById, ...events.map((e) => e.byId)]);
  const recorded = <T extends Stamped>(s: T) => ({ ...s, by: ref(s.by) });
  const { allowed, post } = actionsFor(q, !!contract, !!order, x);
  return {
    id: q.id, number: q.number, title: q.title, ...(q.opportunityId ? { opportunityId: q.opportunityId } : {}),
    customer: { id: q.customerId, name: customer?.name ?? '' }, status: q.status, currency: q.currency, validUntil: isoDate(q.validUntil),
    paymentTerms: q.paymentTerms, owner: ref(q.ownerId), lines: q.lines as Line[], totals: q.totals as Totals,
    ...(q.deliveryStatus ? { deliveryStatus: q.deliveryStatus, postApprovalActions: post } : {}),
    ...(d ? { delivery: recorded(d) } : {}),
    ...(r ? { customerResponse: { ...recorded(r), ...(r.verification ? { verification: r.verification.by ? { ...r.verification, by: ref(r.verification.by) } : r.verification } : {}) } } : {}),
    ...(contract ? { contract: { id: contract.id, number: contract.number, documentUrl: contract.documentUrl, at: contract.recordedAt.toISOString(), by: ref(contract.recordedById) } } : {}),
    ...(order ? { salesOrderId: order.id } : {}),
    history: events.map((e) => ({ at: e.at.toISOString(), by: ref(e.byId), action: e.action, fromStatus: e.fromStatus, toStatus: e.toStatus, note: e.note,
      ...(e.data && typeof e.data === 'object' && 'deliveryStatus' in e.data ? { deliveryStatus: (e.data as { deliveryStatus: string }).deliveryStatus } : {}) })),
    allowedActions: allowed,
    audit: stamp(q, ref), version: q.version,
  };
}
export type QuotationDto = Awaited<ReturnType<typeof present>>;

function presentOrder(o: SalesOrderRow, ref: (id: string) => Ref) {
  return { id: o.id, number: o.number, quotationId: o.quotationId, contractId: o.contractId, customer: { id: o.customerId, name: o.customerName },
    status: o.status, grandTotal: (o.totals as Totals).grandTotal, paymentTerms: o.paymentTerms, currency: o.currency, lines: o.lines as Line[],
    totals: o.totals as Totals, audit: stamp(o, ref), version: o.version };
}
export async function presentOrders(tx: Tx, rows: SalesOrderRow[]) {
  const ref = await employeeRefs(tx, rows[0]?.tenantId ?? '', rows.flatMap((o) => [o.createdById, o.updatedById]));
  return rows.map((o) => presentOrder(o, ref));
}

const invalid = (detail: string) => problems.conflict('QUOTATION_INVALID_TRANSITION', detail);

@Controller('quotations')
export class QuotationsController {
  private async view(req: Request, permission: string): Promise<View> {
    const c = await requireTenant(req, { permission, module: 'sales' });
    const tenant = await withTenant(c.tenantId, (tx) => tx.tenant.findUniqueOrThrow({ where: { id: c.tenantId }, select: { allowSelfApproval: true, acceptanceVerification: true } }));
    return { c, tenant, today: todayIn(c.timeZone), origin: appOrigin(req), mail: [] };
  }

  @Get()
  async list(@Req() req: Request, @Query() q: Record<string, string | undefined>) {
    const { c } = await this.view(req, 'quotation:read');
    const limit = pageLimit(q.limit);
    if (q.status && !STATUSES.includes(q.status as never)) throw problems.validation([{ field: 'status', code: 'enum', message: 'Trạng thái không hợp lệ.' }]);
    const cur = parseCursor(q.cursor);
    const text = (q.q ?? '').trim().slice(0, 200);
    return withTenant(c.tenantId, async (tx) => {
      const rows = await tx.quotation.findMany({
        where: {
          ...(q.status ? { status: q.status } : {}), ...(q.customerId ? { customerId: q.customerId } : {}),
          AND: [text ? { OR: [{ title: { contains: text, mode: 'insensitive' as const } }, { number: { contains: text, mode: 'insensitive' as const } }] } : {}, afterCursor(cur)],
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: limit + 1,
      });
      const p = page(rows, limit);
      const ref = await employeeRefs(tx, c.tenantId, p.items.map((r) => r.ownerId));
      const names = new Map((await tx.customer.findMany({ where: { id: { in: p.items.map((r) => r.customerId) } }, select: { id: true, name: true } })).map((x) => [x.id, x.name]));
      return {
        items: p.items.map((r) => ({ id: r.id, number: r.number, title: r.title, customer: { id: r.customerId, name: names.get(r.customerId) ?? '' }, status: r.status,
          ...(r.deliveryStatus ? { deliveryStatus: r.deliveryStatus } : {}), grandTotal: (r.totals as Totals).grandTotal, validUntil: isoDate(r.validUntil), owner: ref(r.ownerId) })),
        page: p.page,
      };
    });
  }

  @Get(':id')
  async get(@Req() req: Request, @Param('id') id: string, @Res({ passthrough: true }) res: Response) {
    const x = await this.view(req, 'quotation:read');
    return withTenant(x.c.tenantId, async (tx) => {
      const q = await tx.quotation.findUnique({ where: { id } });
      if (!q) throw problems.notFound('Báo giá');
      res.setHeader('ETag', `"${q.version}"`);
      return present(tx, q, x);
    });
  }

  @Post()
  async create(@Req() req: Request, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const x = await this.view(req, 'quotation:create'); const { c } = x;
    const key = idempotencyKey(req.header('idempotency-key'), true);
    const v = new V(body);
    const currency = v.str('currency', { max: 3 }) ?? 'VND';
    if (!/^[A-Z]{3}$/.test(currency)) v.fail('currency', 'pattern', 'Mã tiền tệ gồm 3 chữ in hoa.');
    const input = {
      customerId: v.str('customerId', { required: true, min: 1, max: 64 })!,
      title: v.str('title', { required: true, min: 3, max: 200 })!,
      opportunityId: v.str('opportunityId', { max: 100, nullable: true }) ?? null,
      validUntil: readValidUntil(v, true, x.today)!,
      paymentTerms: v.str('paymentTerms', { max: 1000, nullable: true }) ?? null,
      ownerId: v.str('ownerId', { max: 64 }) ?? c.memberId,
      currency, lines: readLines(v, currency)!,
    };
    v.done();
    const out = await idempotent<QuotationDto>({ key, scope: `quotation.create:${c.tenantId}`, actorId: c.userId, fingerprint: input },
      (run) => withTenant(c.tenantId, run), async (tx) => {
        if (!(await tx.customer.findUnique({ where: { id: input.customerId } }))) v.fail('customerId', 'unknown_customer', 'Khách hàng không tồn tại.');
        if (!(await tx.membership.findFirst({ where: { tenantId: c.tenantId, id: input.ownerId, active: true } }))) v.fail('ownerId', 'unknown_owner', 'Người phụ trách không thuộc không gian làm việc này.');
        await assertProducts(tx, v, input.lines);
        v.done();
        const { lines, totals } = computeTotals(input.lines, currency);
        const id = newId('quo');
        const number = await nextNumber(tx, c.tenantId, 'quotation', 'BG', Number(x.today.slice(0, 4)));
        const q = await tx.quotation.create({ data: { id, tenantId: c.tenantId, number, title: input.title, customerId: input.customerId, opportunityId: input.opportunityId,
          status: 'draft', currency, validUntil: new Date(`${input.validUntil}T00:00:00Z`), paymentTerms: input.paymentTerms, ownerId: input.ownerId,
          lines, totals, grandTotal: BigInt(totals.grandTotal.amount), createdById: c.memberId, updatedById: c.memberId } });
        await tx.quotationEvent.create({ data: { id: newId('qev'), tenantId: c.tenantId, quotationId: id, byId: c.memberId, action: 'create', toStatus: 'draft' } });
        const dto = await present(tx, q, x);
        await audit(tx, { tenantId: c.tenantId, actorUserId: c.userId, action: 'quotation.created', entity: 'quotation', entityId: id, after: dto, requestId: c.requestId });
        return { status: 201, body: dto };
      });
    res.status(out.status); res.setHeader('ETag', `"${out.body.version}"`); res.setHeader('Location', `/api/v1/quotations/${out.body.id}`);
    return out.body;
  }

  @Patch(':id')
  async update(@Req() req: Request, @Param('id') id: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const x = await this.view(req, 'quotation:create'); const { c } = x;
    const version = ifMatch(req.header('if-match'));
    const v = new V(body);
    const patch: Record<string, unknown> = {};
    if (v.has('title')) patch.title = v.str('title', { required: true, min: 3, max: 200 });
    if (v.has('validUntil')) patch.validUntil = readValidUntil(v, true, x.today);
    if (v.has('paymentTerms')) patch.paymentTerms = v.str('paymentTerms', { max: 1000, nullable: true }) ?? null;
    if (v.has('ownerId')) patch.ownerId = v.str('ownerId', { required: true, min: 1, max: 64 });
    if (!Object.keys(patch).length && !v.has('lines') && !v.errors.length) v.fail('', 'empty', 'Không có trường nào để cập nhật.');
    v.done();
    return this.act(res, x, id, version, async (tx, q) => {
      if (!EDITABLE.has(q.status)) throw problems.conflict('QUOTATION_NOT_EDITABLE', 'Chỉ sửa được báo giá ở trạng thái nháp hoặc cần sửa.');
      if (q.ownerId !== c.memberId) throw problems.forbidden('Chỉ người phụ trách báo giá mới sửa được.');
      const data: Record<string, unknown> = { ...patch };
      if (patch.validUntil) data.validUntil = new Date(`${patch.validUntil}T00:00:00Z`);
      if (v.has('lines')) {
        const lines = readLines(v, q.currency); v.done();
        await assertProducts(tx, v, lines!); v.done();
        const t = computeTotals(lines!, q.currency); data.lines = t.lines; data.totals = t.totals; data.grandTotal = BigInt(t.totals.grandTotal.amount);
      }
      if (patch.ownerId && !(await tx.membership.findFirst({ where: { tenantId: c.tenantId, id: patch.ownerId as string, active: true } }))) v.fail('ownerId', 'unknown_owner', 'Người phụ trách không thuộc không gian làm việc này.');
      v.done();
      return { data, event: { action: 'update', toStatus: q.status } };
    });
  }

  @Post(':ref')
  async action(@Req() req: Request, @Param('ref') ref: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const [id, verb] = splitAction(ref);
    const handler = ({
      submit: () => this.submit(req, id, body, res),
      approve: () => this.approve(req, id, body, res),
      'request-changes': () => this.requestChanges(req, id, body, res),
      'mark-sent': () => this.markSent(req, id, body, res),
      'record-response': () => this.recordResponse(req, id, body, res),
      'verify-response': () => this.verifyResponse(req, id, body, res),
      expire: () => this.expire(req, id, res),
      'record-contract': () => this.recordContract(req, id, body, res),
      'create-order': () => this.createOrder(req, id, body, res),
    } as Record<string, () => Promise<unknown>>)[verb];
    if (!handler) throw problems.notFound('Thao tác');
    res.status(200);
    return handler();
  }

  private note(body: unknown, field = 'note', required = false) {
    const v = new V(body ?? {});
    const n = v.str(field, { required, min: required ? 3 : 0, max: 1000, nullable: !required }) ?? null;
    v.done();
    return n;
  }

  private async submit(req: Request, id: string, body: unknown, res: Response) {
    const x = await this.view(req, 'quotation:create');
    const version = ifMatch(req.header('if-match')); const note = this.note(body);
    return this.act(res, x, id, version, async (_tx, q) => {
      if (!EDITABLE.has(q.status)) throw invalid('Chỉ gửi duyệt được báo giá nháp hoặc cần sửa.');
      if (q.ownerId !== x.c.memberId) throw problems.forbidden('Chỉ người phụ trách báo giá mới gửi duyệt được.');
      if (!(q.lines as Line[]).length) throw problems.conflict('QUOTATION_INCOMPLETE', 'Báo giá chưa có dòng nào.');
      if (isoDate(q.validUntil) < x.today) throw problems.conflict('QUOTATION_INCOMPLETE', 'Ngày hiệu lực đã qua. Cập nhật ngày hiệu lực trước khi gửi duyệt.');
      return { data: { status: 'pending_approval' }, event: { action: 'submit', toStatus: 'pending_approval', note } };
    });
  }

  private async approve(req: Request, id: string, body: unknown, res: Response) {
    const x = await this.view(req, 'quotation:approve');
    const version = ifMatch(req.header('if-match')); const note = this.note(body);
    return this.act(res, x, id, version, async (_tx, q) => {
      if (q.status !== 'pending_approval') throw invalid('Báo giá không ở trạng thái chờ duyệt.');
      if (!x.tenant.allowSelfApproval && isSelf(q, x.c)) throw new Problem(403, 'QUOTATION_SELF_APPROVAL', 'Forbidden', 'Người lập hoặc phụ trách báo giá không tự duyệt được.');
      return { data: { status: 'approved', deliveryStatus: 'not_sent', approvedById: x.c.memberId }, event: { action: 'approve', toStatus: 'approved', note, data: { deliveryStatus: 'not_sent' } } };
    });
  }

  private async requestChanges(req: Request, id: string, body: unknown, res: Response) {
    const x = await this.view(req, 'quotation:approve');
    const version = ifMatch(req.header('if-match')); const reason = this.note(body, 'reason', true);
    return this.act(res, x, id, version, async (_tx, q) => {
      if (q.status !== 'pending_approval') throw invalid('Báo giá không ở trạng thái chờ duyệt.');
      if (!x.tenant.allowSelfApproval && isSelf(q, x.c)) throw new Problem(403, 'QUOTATION_SELF_APPROVAL', 'Forbidden', 'Người lập hoặc phụ trách báo giá không tự duyệt được.');
      return { data: { status: 'changes_requested' }, event: { action: 'request_changes', toStatus: 'changes_requested', note: reason } };
    });
  }

  /** W3 actions are taken by the quotation owner with quotation:record-customer-response. */
  private ownerW3(q: QuotationRow, x: View) {
    if (q.status !== 'approved') throw invalid('Báo giá chưa được duyệt.');
    if (q.ownerId !== x.c.memberId) throw problems.forbidden('Chỉ người phụ trách báo giá mới ghi nhận được.');
  }

  private async markSent(req: Request, id: string, body: unknown, res: Response) {
    const x = await this.view(req, 'quotation:record-customer-response');
    const version = ifMatch(req.header('if-match'));
    const v = new V(body);
    const channel = v.str('channel', { required: true, min: 1, max: 100 }); const note = v.str('note', { max: 1000, nullable: true }) ?? null;
    v.done();
    return this.act(res, x, id, version, async (_tx, q) => {
      this.ownerW3(q, x);
      if (q.deliveryStatus !== 'not_sent') throw invalid('Báo giá đã được ghi nhận gửi.');
      if (x.today > isoDate(q.validUntil)) throw invalid('Báo giá đã quá ngày hiệu lực.');
      const delivery: Delivery = { channel: channel!, note, at: new Date().toISOString(), by: x.c.memberId };
      return { data: { deliveryStatus: 'sent', delivery }, event: { action: 'mark_sent', toStatus: 'approved', note, data: { deliveryStatus: 'sent', channel } } };
    });
  }

  private async recordResponse(req: Request, id: string, body: unknown, res: Response) {
    const x = await this.view(req, 'quotation:record-customer-response');
    const version = ifMatch(req.header('if-match'));
    const v = new V(body);
    const decision = v.oneOf('decision', ['accepted', 'rejected'] as const);
    const note = v.str('note', { required: true, min: 1, max: 1000 }); const evidenceUrl = httpsUrl(v, 'evidenceUrl');
    v.done();
    return this.act(res, x, id, version, async (_tx, q) => {
      this.ownerW3(q, x);
      if (q.deliveryStatus !== 'sent') throw invalid('Chỉ ghi nhận phản hồi cho báo giá đã gửi.');
      if (decision === 'accepted' && x.today > isoDate(q.validUntil)) throw invalid('Không ghi nhận chấp nhận sau ngày hiệu lực.');
      const response: CustomerResponse = { decision: decision!, note: note!, evidenceUrl: evidenceUrl!, at: new Date().toISOString(), by: x.c.memberId,
        ...(decision === 'accepted' && x.tenant.acceptanceVerification ? { verification: { status: 'awaiting' as const } } : {}) };
      return { data: { deliveryStatus: decision, customerResponse: response }, event: { action: 'record_response', toStatus: 'approved', note, data: { deliveryStatus: decision, evidenceUrl } } };
    });
  }

  /** Extension (erp-controls.yaml): a second person checks the acceptance evidence before an order can be created. */
  private async verifyResponse(req: Request, id: string, body: unknown, res: Response) {
    const x = await this.view(req, 'quotation:verify-response');
    const version = ifMatch(req.header('if-match'));
    const v = new V(body);
    const decision = v.oneOf('decision', ['verified', 'rejected'] as const);
    const note = v.str('note', { required: decision === 'rejected', min: decision === 'rejected' ? 3 : 0, max: 1000, nullable: decision !== 'rejected' }) ?? null;
    v.done();
    return this.act(res, x, id, version, async (_tx, q) => {
      const r = q.customerResponse as CustomerResponse | null;
      if (q.status !== 'approved' || q.deliveryStatus !== 'accepted' || r?.verification?.status !== 'awaiting') throw invalid('Không có bằng chứng chấp nhận nào đang chờ xác minh.');
      if (r.by === x.c.memberId || q.ownerId === x.c.memberId) throw new Problem(403, 'VERIFIER_NOT_INDEPENDENT', 'Forbidden', 'Người ghi nhận và người phụ trách báo giá không tự xác minh được.');
      const verification: Verification = { status: decision!, at: new Date().toISOString(), by: x.c.memberId, note };
      // Rejected evidence goes back to "sent" so the owner records new evidence; the history keeps the rejected one.
      const data = decision === 'verified' ? { customerResponse: { ...r, verification } } : { deliveryStatus: 'sent', customerResponse: null };
      return { data, event: { action: 'verify_response', toStatus: 'approved', note, data: { deliveryStatus: decision === 'verified' ? 'accepted' : 'sent', verification: decision, rejectedResponse: decision === 'rejected' ? r : undefined } } };
    });
  }

  private async expire(req: Request, id: string, res: Response) {
    const x = await this.view(req, 'quotation:record-customer-response');
    const version = ifMatch(req.header('if-match'));
    return this.act(res, x, id, version, async (_tx, q) => {
      this.ownerW3(q, x);
      if (q.deliveryStatus !== 'not_sent' && q.deliveryStatus !== 'sent') throw invalid('Báo giá đã có phản hồi hoặc đã hết hạn.');
      if (x.today <= isoDate(q.validUntil)) throw invalid('Báo giá vẫn còn hiệu lực.');
      return { data: { deliveryStatus: 'expired' }, event: { action: 'expire', toStatus: 'approved', data: { deliveryStatus: 'expired' } } };
    });
  }

  private async recordContract(req: Request, id: string, body: unknown, res: Response) {
    const x = await this.view(req, 'sales-order:create');
    const version = ifMatch(req.header('if-match'));
    const v = new V(body);
    const number = v.str('number', { required: true, min: 1, max: 100 }); const documentUrl = httpsUrl(v, 'documentUrl');
    v.done();
    return this.act(res, x, id, version, async (tx, q) => {
      if (q.status !== 'approved' || q.deliveryStatus !== 'accepted') throw invalid('Chỉ ghi nhận hợp đồng cho báo giá khách đã chấp nhận.');
      if (q.ownerId !== x.c.memberId) throw problems.forbidden('Chỉ người phụ trách báo giá mới ghi nhận hợp đồng.');
      if (await tx.contract.findFirst({ where: { quotationId: q.id } })) throw problems.conflict('CONTRACT_ALREADY_RECORDED', 'Báo giá đã có hợp đồng.');
      const contractId = newId('con');
      await tx.contract.create({ data: { id: contractId, tenantId: x.c.tenantId, quotationId: q.id, number: number!, documentUrl: documentUrl!, recordedById: x.c.memberId } });
      return { data: {}, event: { action: 'record_contract', toStatus: 'approved', data: { contractId, number } } };
    });
  }

  private async createOrder(req: Request, id: string, body: unknown, res: Response) {
    const x = await this.view(req, 'sales-order:create'); const { c } = x;
    const version = ifMatch(req.header('if-match'));
    const key = idempotencyKey(req.header('idempotency-key'), true);
    const v = new V(body);
    const extra = Object.keys(v.obj).filter((k) => k !== 'contractId');
    if (extra.length) v.fail(extra[0], 'unknown_field', 'Trường không được hỗ trợ.');
    const contractId = v.str('contractId', { required: true, min: 1, max: 64 });
    v.done();
    const out = await idempotent<ReturnType<typeof presentOrder>>({ key, scope: `sales-order.create:${c.tenantId}`, actorId: c.userId, fingerprint: { id, contractId }, conflictCode: 'IDEMPOTENCY_KEY_REUSED' },
      (run) => withTenant(c.tenantId, run), async (tx) => {
        const q = await tx.quotation.findUnique({ where: { id } });
        if (!q) throw problems.notFound('Báo giá');
        if (q.version !== version) throw problems.versionMismatch();
        const contract = await tx.contract.findUnique({ where: { id: contractId! } });
        if (!contract) throw problems.notFound('Hợp đồng');
        if (q.status !== 'approved' || q.deliveryStatus !== 'accepted') throw invalid('Chỉ tạo đơn từ báo giá đã duyệt và khách đã chấp nhận.');
        if (!verified(q, x)) throw problems.conflict('ACCEPTANCE_NOT_VERIFIED', 'Bằng chứng chấp nhận chưa được người thứ hai xác minh.');
        if (contract.quotationId !== q.id) throw problems.conflict('CONTRACT_NOT_LINKED', 'Hợp đồng không thuộc báo giá này.');
        if (await tx.salesOrder.findFirst({ where: { quotationId: q.id } })) throw problems.conflict('SALES_ORDER_ALREADY_EXISTS', 'Báo giá đã có đơn hàng.');
        const customer = await tx.customer.findUniqueOrThrow({ where: { id: q.customerId } });
        const orderId = newId('ord');
        const number = await nextNumber(tx, c.tenantId, 'sales_order', 'DH', Number(x.today.slice(0, 4)));
        const order = await tx.salesOrder.create({ data: { id: orderId, tenantId: c.tenantId, number, quotationId: q.id, contractId: contract.id, customerId: q.customerId,
          customerName: customer.name, status: 'draft', currency: q.currency, paymentTerms: q.paymentTerms, lines: q.lines as object, totals: q.totals as object,
          grandTotal: q.grandTotal, createdById: c.memberId, updatedById: c.memberId } });
        await this.write(tx, x, q, {}, { action: 'create_order', toStatus: 'approved', data: { salesOrderId: orderId, number } });
        const [dto] = await presentOrders(tx, [order]);
        await audit(tx, { tenantId: c.tenantId, actorUserId: c.userId, action: 'sales_order.created', entity: 'sales_order', entityId: orderId, after: dto, requestId: c.requestId });
        return { status: 201, body: dto };
      });
    res.status(out.status); res.setHeader('ETag', `"${out.body.version}"`); res.setHeader('Location', `/api/v1/sales-orders/${out.body.id}`);
    return out.body;
  }

  /** Load → version check → decide → optimistic write + history + audit, in one tenant transaction. */
  private async act(res: Response, x: View, id: string, version: number,
    decide: (tx: Tx, q: QuotationRow) => Promise<{ data: Record<string, unknown>; event: Ev }>) {
    const dto = await withTenant(x.c.tenantId, async (tx) => {
      const q = await tx.quotation.findUnique({ where: { id } });
      if (!q) throw problems.notFound('Báo giá');
      if (q.version !== version) throw problems.versionMismatch();
      const { data, event } = await decide(tx, q);
      return this.write(tx, x, q, data, event);
    });
    await deliverAll(x.c.tenantId, x.mail);
    res.setHeader('ETag', `"${dto.version}"`);
    return dto;
  }

  private async write(tx: Tx, x: View, q: QuotationRow, data: Record<string, unknown>, ev: Ev) {
    const fixed = Object.fromEntries(Object.entries(data).map(([k, val]) => [k, val === null && (k === 'customerResponse' || k === 'delivery') ? Prisma.DbNull : val]));
    const n = await tx.quotation.updateMany({ where: { id: q.id, version: q.version }, data: { ...fixed, version: { increment: 1 }, updatedAt: new Date(), updatedById: x.c.memberId } });
    if (n.count !== 1) throw problems.versionMismatch();
    await tx.quotationEvent.create({ data: { id: newId('qev'), tenantId: x.c.tenantId, quotationId: q.id, byId: x.c.memberId, action: ev.action, fromStatus: q.status,
      toStatus: ev.toStatus, note: ev.note ?? null, data: (ev.data ?? undefined) as object | undefined } });
    const row = await tx.quotation.findUniqueOrThrow({ where: { id: q.id } });
    const after = await present(tx, row, x);
    await audit(tx, { tenantId: x.c.tenantId, actorUserId: x.c.userId, action: `quotation.${ev.action}`, entity: 'quotation', entityId: q.id,
      before: { status: q.status, deliveryStatus: q.deliveryStatus, version: q.version }, after: { status: row.status, deliveryStatus: row.deliveryStatus, version: row.version, ...(ev.data ?? {}) }, requestId: x.c.requestId });
    x.mail.push(...await this.mail(tx, x, row, ev));
    return after;
  }

  /** Email the people who now have to act: approvers when submitted, the owner when decided. */
  private async mail(tx: Tx, x: View, q: QuotationRow, ev: Ev) {
    const name = `${q.number} · ${q.title}`; const path = `/app/sales/quotations/${q.id}`;
    const who = (await tx.user.findUnique({ where: { id: x.c.userId }, select: { displayName: true } }))?.displayName ?? 'Một đồng nghiệp';
    const base = { path, entityType: 'quotation', entityId: q.id };
    if (ev.action === 'submit') {
      const approvers = (await membersWith(tx, x.c.tenantId, 'quotation:approve')).filter((id) => x.tenant.allowSelfApproval || (id !== q.ownerId && id !== q.createdById));
      return mailMembers(tx, x.c, x.origin, { ...base, memberIds: approvers, subject: `Báo giá cần duyệt: ${q.number}`, line: `${who} đã gửi duyệt báo giá ${name}.` });
    }
    if (ev.action === 'approve') return mailMembers(tx, x.c, x.origin, { ...base, memberIds: [q.ownerId], subject: `Báo giá đã được duyệt: ${q.number}`, line: `${who} đã duyệt báo giá ${name}. Bạn có thể gửi cho khách.` });
    if (ev.action === 'request_changes') return mailMembers(tx, x.c, x.origin, { ...base, memberIds: [q.ownerId], subject: `Báo giá cần sửa: ${q.number}`, line: `${who} yêu cầu sửa báo giá ${name}. Xem lý do trong ứng dụng.` });
    return [];
  }
}
type Ev = { action: string; toStatus: string; note?: string | null; data?: Record<string, unknown> };

@Controller('sales-orders')
export class SalesOrdersController {
  @Get()
  async list(@Req() req: Request, @Query() q: Record<string, string | undefined>) {
    const c = await requireTenant(req, { permission: 'sales-order:read', module: 'sales' });
    const limit = pageLimit(q.limit); const cur = parseCursor(q.cursor);
    const text = (q.q ?? '').trim().slice(0, 200);
    return withTenant(c.tenantId, async (tx) => {
      const rows = await tx.salesOrder.findMany({
        where: { ...(q.customerId ? { customerId: q.customerId } : {}),
          AND: [text ? { OR: [{ number: { contains: text, mode: 'insensitive' as const } }, { customerName: { contains: text, mode: 'insensitive' as const } }] } : {}, afterCursor(cur)] },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: limit + 1,
      });
      const p = page(rows, limit);
      return { items: p.items.map((o) => ({ id: o.id, number: o.number, quotationId: o.quotationId, contractId: o.contractId, customer: { id: o.customerId, name: o.customerName },
        status: o.status, grandTotal: (o.totals as Totals).grandTotal })), page: p.page };
    });
  }

  @Get(':id')
  async get(@Req() req: Request, @Param('id') id: string, @Res({ passthrough: true }) res: Response) {
    const c = await requireTenant(req, { permission: 'sales-order:read', module: 'sales' });
    return withTenant(c.tenantId, async (tx) => {
      const o = await tx.salesOrder.findUnique({ where: { id } });
      if (!o) throw problems.notFound('Đơn hàng');
      res.setHeader('ETag', `"${o.version}"`);
      return (await presentOrders(tx, [o]))[0];
    });
  }
}

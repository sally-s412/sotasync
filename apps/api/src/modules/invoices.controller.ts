import { Body, Controller, Get, Param, Post, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import type { Invoice as InvoiceRow, Payment as PaymentRow } from '../generated/prisma/client.js';
import { audit } from '../platform/audit.js';
import { emit } from '../platform/events.js';
import { requireTenant, type TenantCtx } from '../platform/auth.js';
import { isUniqueViolation, withTenant, type Tx } from '../platform/db.js';
import { idempotent } from '../platform/idempotency.js';
import { newId } from '../platform/ids.js';
import { afterCursor, employeeRefs, isoDate, page, pageLimit, parseCursor, splitAction, stamp, todayIn, type Ref } from '../platform/present.js';
import { problems } from '../platform/problem.js';
import { nextNumber } from '../platform/sequence.js';
import { idempotencyKey, ifMatch, V } from '../platform/validate.js';

/*
 * Receivables (contracts/openapi/invoices.yaml, draft). SotaSync records payments an accountant has already
 * confirmed (bank statement, cash receipt); it does not move money. Payments are never edited or deleted:
 * a correction is a reversal entry with the negative amount that points at the original.
 */

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const FILTERS = ['outstanding', 'overdue', 'paid', 'cancelled'] as const;
const DUE_SOON_DAYS = 7;

const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
/** Same states as the Demo's receivables list. */
export function invoiceState(inv: Pick<InvoiceRow, 'amount' | 'paidAmount' | 'dueDate' | 'cancelledAt'>, today: string) {
  if (inv.cancelledAt) return 'cancelled';
  if (inv.paidAmount >= inv.amount) return 'paid';
  const due = isoDate(inv.dueDate);
  if (due < today) return 'overdue';
  if (inv.paidAmount > 0n) return 'partial';
  return days(today, due) <= DUE_SOON_DAYS ? 'due_soon' : 'open';
}

const money = (amount: bigint | number, currency: string) => ({ amount: Number(amount), currency });

function presentPayment(p: PaymentRow, reversedBy: Map<string, string>, ref: (id: string) => Ref) {
  return { id: p.id, number: p.number, invoiceId: p.invoiceId, amount: money(p.amount, p.currency), receivedOn: isoDate(p.receivedOn), method: p.method,
    reference: p.reference, note: p.note, reversalOf: p.reversalOfId, reversedBy: reversedBy.get(p.id) ?? null, recordedAt: p.recordedAt.toISOString(), recordedBy: ref(p.recordedById) };
}

interface Ctx { c: TenantCtx; today: string }

async function presentInvoice(tx: Tx, inv: InvoiceRow, x: Ctx, withPayments: boolean) {
  const [payments, order, customer] = await Promise.all([
    withPayments ? tx.payment.findMany({ where: { invoiceId: inv.id }, orderBy: [{ recordedAt: 'asc' }, { id: 'asc' }] }) : Promise.resolve([] as PaymentRow[]),
    tx.salesOrder.findUnique({ where: { id: inv.salesOrderId }, select: { number: true } }),
    tx.customer.findUnique({ where: { id: inv.customerId }, select: { name: true } }),
  ]);
  const ref = await employeeRefs(tx, inv.tenantId, [inv.createdById, inv.updatedById, inv.cancelledById, ...payments.map((p) => p.recordedById)]);
  const reversedBy = new Map(payments.filter((p) => p.reversalOfId).map((p) => [p.reversalOfId!, p.id]));
  const status = invoiceState(inv, x.today);
  const can = (p: string) => x.c.permissions.includes(p);
  return {
    id: inv.id, number: inv.number, salesOrder: { id: inv.salesOrderId, number: order?.number ?? '' }, customer: { id: inv.customerId, name: customer?.name ?? '' },
    description: inv.description, amount: money(inv.amount, inv.currency), issueDate: isoDate(inv.issueDate), dueDate: isoDate(inv.dueDate), status,
    paid: money(inv.paidAmount, inv.currency), remaining: money(inv.amount - inv.paidAmount, inv.currency),
    cancellation: inv.cancelledAt ? { at: inv.cancelledAt.toISOString(), by: ref(inv.cancelledById!), reason: inv.cancelReason } : null,
    ...(withPayments ? { payments: payments.map((p) => presentPayment(p, reversedBy, ref)) } : {}),
    allowedActions: [
      ...(status !== 'cancelled' && status !== 'paid' && can('payment:record') ? ['record_payment'] : []),
      ...(status !== 'cancelled' && inv.paidAmount === 0n && can('invoice:create') ? ['cancel'] : []),
    ],
    audit: stamp(inv, ref), version: inv.version,
  };
}
type InvoiceDto = Awaited<ReturnType<typeof presentInvoice>>;

function readMoney(v: V, field: string, currency: string) {
  const m = v.obj[field] as Record<string, unknown> | undefined;
  if (!m || typeof m !== 'object' || !Number.isSafeInteger(m.amount) || (m.amount as number) <= 0) { v.fail(`${field}.amount`, 'range', 'Số tiền là số nguyên lớn hơn 0.'); return 0; }
  if (m.currency !== currency) { v.fail(`${field}.currency`, 'currency', `Tiền tệ phải là ${currency}.`); return 0; }
  return m.amount as number;
}
function readDate(v: V, field: string, required: boolean) {
  const s = v.str(field, { required, max: 10 });
  if (typeof s !== 'string') return undefined;
  if (!DATE.test(s) || Number.isNaN(Date.parse(`${s}T00:00:00Z`))) { v.fail(field, 'date', 'Ngày không hợp lệ (YYYY-MM-DD).'); return undefined; }
  return s;
}
const day = (s: string) => new Date(`${s}T00:00:00Z`);
/** Row lock so two concurrent payments (or invoices) cannot both pass the balance check. */
const lock = (tx: Tx, table: 'Invoice' | 'SalesOrder', id: string) =>
  table === 'Invoice' ? tx.$queryRaw`SELECT 1 FROM "Invoice" WHERE id = ${id} FOR UPDATE` : tx.$queryRaw`SELECT 1 FROM "SalesOrder" WHERE id = ${id} FOR UPDATE`;

/** Keeps paidAmount in step with the payment rows, bumps the invoice version and audits, in the payment's transaction. */
async function settle(tx: Tx, x: Ctx, inv: InvoiceRow, p: PaymentRow, delta: bigint, action: string) {
  await tx.invoice.update({ where: { id: inv.id }, data: { paidAmount: { increment: delta }, version: { increment: 1 }, updatedAt: new Date(), updatedById: x.c.memberId } });
  const invoice = await presentInvoice(tx, await tx.invoice.findUniqueOrThrow({ where: { id: inv.id } }), x, true);
  const payment = invoice.payments!.find((q) => q.id === p.id)!;
  await audit(tx, { tenantId: x.c.tenantId, actorUserId: x.c.userId, action, entity: 'invoice', entityId: inv.id,
    before: { paid: Number(inv.paidAmount), status: invoiceState(inv, x.today) }, after: { paid: invoice.paid.amount, status: invoice.status, payment }, requestId: x.c.requestId });
  if (action === 'payment.recorded') await emit(tx, x.c.tenantId, 'payment.recorded', { paymentId: p.id, invoiceId: inv.id, customerId: inv.customerId, amount: payment.amount, invoiceStatus: invoice.status });
  return { status: 201, body: { payment, invoice } };
}

@Controller('invoices')
export class InvoicesController {
  private async ctx(req: Request, permission: string): Promise<Ctx> {
    const c = await requireTenant(req, { permission, module: 'sales' });
    return { c, today: todayIn(c.timeZone) };
  }

  @Get()
  async list(@Req() req: Request, @Query() q: Record<string, string | undefined>) {
    const x = await this.ctx(req, 'invoice:read');
    const limit = pageLimit(q.limit); const cur = parseCursor(q.cursor);
    if (q.status && !FILTERS.includes(q.status as never)) throw problems.validation([{ field: 'status', code: 'enum', message: `Giá trị hợp lệ: ${FILTERS.join(', ')}.` }]);
    const text = (q.q ?? '').trim().slice(0, 200);
    return withTenant(x.c.tenantId, async (tx) => {
      // "paid" / "outstanding" compare two columns, which needs raw SQL; collect matching ids first (bounded by RLS to this tenant).
      let ids: string[] | undefined;
      if (q.status === 'paid' || q.status === 'outstanding' || q.status === 'overdue') {
        const rows = q.status === 'paid'
          ? await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "Invoice" WHERE "cancelledAt" IS NULL AND "paidAmount" >= amount`
          : q.status === 'outstanding'
            ? await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "Invoice" WHERE "cancelledAt" IS NULL AND "paidAmount" < amount`
            : await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "Invoice" WHERE "cancelledAt" IS NULL AND "paidAmount" < amount AND "dueDate" < ${day(x.today)}`;
        ids = rows.map((r) => r.id);
      }
      const rows = await tx.invoice.findMany({
        where: {
          ...(ids ? { id: { in: ids } } : {}), ...(q.status === 'cancelled' ? { cancelledAt: { not: null } } : {}),
          ...(q.customerId ? { customerId: q.customerId } : {}), ...(q.salesOrderId ? { salesOrderId: q.salesOrderId } : {}),
          AND: [text ? { OR: [{ number: { contains: text, mode: 'insensitive' as const } }, { description: { contains: text, mode: 'insensitive' as const } }] } : {}, afterCursor(cur)],
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: limit + 1,
      });
      const p = page(rows, limit);
      return { items: await Promise.all(p.items.map((r) => presentInvoice(tx, r, x, false))), page: p.page };
    });
  }

  @Get(':id')
  async get(@Req() req: Request, @Param('id') id: string, @Res({ passthrough: true }) res: Response) {
    const x = await this.ctx(req, 'invoice:read');
    return withTenant(x.c.tenantId, async (tx) => {
      const inv = await tx.invoice.findUnique({ where: { id } });
      if (!inv) throw problems.notFound('Hoá đơn');
      res.setHeader('ETag', `"${inv.version}"`);
      return presentInvoice(tx, inv, x, true);
    });
  }

  @Post()
  async create(@Req() req: Request, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const x = await this.ctx(req, 'invoice:create'); const { c } = x;
    const key = idempotencyKey(req.header('idempotency-key'), true);
    const v = new V(body);
    const salesOrderId = v.str('salesOrderId', { required: true, min: 1, max: 64 });
    const description = v.str('description', { required: true, min: 3, max: 500 });
    const issueDate = readDate(v, 'issueDate', false) ?? x.today;
    const dueDate = readDate(v, 'dueDate', true);
    if (issueDate > x.today) v.fail('issueDate', 'future', 'Ngày lập không được ở tương lai.');
    if (dueDate && dueDate < issueDate) v.fail('dueDate', 'before_issue', 'Hạn thanh toán không được trước ngày lập.');
    v.done();
    const out = await idempotent<InvoiceDto>({ key, scope: `invoice.create:${c.tenantId}`, actorId: c.userId, fingerprint: { salesOrderId, description, issueDate, dueDate, amount: v.obj.amount } },
      (run) => withTenant(c.tenantId, run), async (tx) => {
        const order = await tx.salesOrder.findUnique({ where: { id: salesOrderId! } });
        if (!order) throw problems.validation([{ field: 'salesOrderId', code: 'unknown_order', message: 'Đơn hàng không tồn tại.' }]);
        const amount = readMoney(v, 'amount', order.currency); v.done();
        await lock(tx, 'SalesOrder', order.id);
        const billed = await tx.invoice.aggregate({ where: { salesOrderId: order.id, cancelledAt: null }, _sum: { amount: true } });
        const remaining = order.grandTotal - (billed._sum.amount ?? 0n);
        if (BigInt(amount) > remaining) throw problems.conflict('INVOICE_EXCEEDS_ORDER', `Tổng hoá đơn vượt giá trị đơn hàng. Còn có thể lập: ${Number(remaining).toLocaleString('vi-VN')} ${order.currency}.`);
        const number = await nextNumber(tx, c.tenantId, 'invoice', 'INV', Number(x.today.slice(0, 4)));
        const inv = await tx.invoice.create({ data: { id: newId('inv'), tenantId: c.tenantId, number, salesOrderId: order.id, customerId: order.customerId, description: description!,
          currency: order.currency, amount: BigInt(amount), issueDate: day(issueDate), dueDate: day(dueDate!), createdById: c.memberId, updatedById: c.memberId } });
        const dto = await presentInvoice(tx, inv, x, true);
        await audit(tx, { tenantId: c.tenantId, actorUserId: c.userId, action: 'invoice.created', entity: 'invoice', entityId: inv.id, after: dto, requestId: c.requestId });
        return { status: 201, body: dto };
      });
    res.status(out.status); res.setHeader('ETag', `"${out.body.version}"`); res.setHeader('Location', `/api/v1/invoices/${out.body.id}`);
    return out.body;
  }

  @Post(':ref')
  async action(@Req() req: Request, @Param('ref') ref: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const [id, verb] = splitAction(ref);
    if (verb !== 'cancel') throw problems.notFound('Thao tác');
    const x = await this.ctx(req, 'invoice:create'); const { c } = x;
    const version = ifMatch(req.header('if-match'));
    const v = new V(body ?? {});
    const reason = v.str('reason', { required: true, min: 3, max: 1000 });
    v.done();
    const dto = await withTenant(c.tenantId, async (tx) => {
      const inv = await tx.invoice.findUnique({ where: { id } });
      if (!inv) throw problems.notFound('Hoá đơn');
      await lock(tx, 'Invoice', id);
      const cur = await tx.invoice.findUniqueOrThrow({ where: { id } });
      if (cur.version !== version) throw problems.versionMismatch();
      if (cur.cancelledAt) throw problems.conflict('INVOICE_ALREADY_CANCELLED', 'Hoá đơn đã bị huỷ.');
      if (cur.paidAmount !== 0n) throw problems.conflict('INVOICE_HAS_PAYMENTS', 'Hoá đơn đã có thanh toán. Đảo các phiếu thu trước khi huỷ.');
      await tx.invoice.update({ where: { id }, data: { cancelledAt: new Date(), cancelledById: c.memberId, cancelReason: reason, version: { increment: 1 }, updatedAt: new Date(), updatedById: c.memberId } });
      const after = await presentInvoice(tx, await tx.invoice.findUniqueOrThrow({ where: { id } }), x, true);
      await audit(tx, { tenantId: c.tenantId, actorUserId: c.userId, action: 'invoice.cancelled', entity: 'invoice', entityId: id, before: { status: invoiceState(cur, x.today) }, after: { status: 'cancelled', reason }, requestId: c.requestId });
      return after;
    });
    res.status(200); res.setHeader('ETag', `"${dto.version}"`);
    return dto;
  }

  @Post(':id/payments')
  async recordPayment(@Req() req: Request, @Param('id') id: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const x = await this.ctx(req, 'payment:record'); const { c } = x;
    const key = idempotencyKey(req.header('idempotency-key'), true);
    const v = new V(body);
    const receivedOn = readDate(v, 'receivedOn', true);
    if (receivedOn && receivedOn > x.today) v.fail('receivedOn', 'future', 'Ngày nhận tiền không được ở tương lai.');
    const method = v.oneOf('method', ['bank_transfer', 'cash'] as const);
    const reference = v.str('reference', { max: 100, nullable: true }) ?? null;
    const note = v.str('note', { max: 1000, nullable: true }) ?? null;
    v.done();
    const out = await idempotent<{ payment: ReturnType<typeof presentPayment>; invoice: InvoiceDto }>(
      { key, scope: `payment.record:${c.tenantId}`, actorId: c.userId, fingerprint: { id, receivedOn, method, reference, note, amount: v.obj.amount } },
      (run) => withTenant(c.tenantId, run), async (tx) => {
        if (!(await tx.invoice.findUnique({ where: { id } }))) throw problems.notFound('Hoá đơn');
        await lock(tx, 'Invoice', id);
        const inv = await tx.invoice.findUniqueOrThrow({ where: { id } });
        const amount = readMoney(v, 'amount', inv.currency); v.done();
        if (inv.cancelledAt) throw problems.conflict('INVOICE_CANCELLED', 'Hoá đơn đã bị huỷ.');
        const remaining = inv.amount - inv.paidAmount;
        if (BigInt(amount) > remaining) throw problems.validation([{ field: 'amount.amount', code: 'exceeds_remaining', message: `Vượt số còn phải thu (${Number(remaining).toLocaleString('vi-VN')} ${inv.currency}).` }]);
        const p = await tx.payment.create({ data: { id: newId('pay'), tenantId: c.tenantId, number: await nextNumber(tx, c.tenantId, 'payment', 'PT', Number(x.today.slice(0, 4))),
          invoiceId: id, amount: BigInt(amount), currency: inv.currency, receivedOn: day(receivedOn!), method: method!, reference, note, recordedById: c.memberId } });
        return settle(tx, x, inv, p, BigInt(amount), 'payment.recorded');
      });
    res.status(out.status);
    return out.body;
  }
}

@Controller('payments')
export class PaymentsController {
  /** `POST /payments/{id}:reverse` — adds the negative entry; the original stays and shows `reversedBy`. */
  @Post(':ref')
  async action(@Req() req: Request, @Param('ref') ref: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const [id, verb] = splitAction(ref);
    if (verb !== 'reverse') throw problems.notFound('Thao tác');
    const c = await requireTenant(req, { permission: 'payment:record', module: 'sales' });
    const x: Ctx = { c, today: todayIn(c.timeZone) };
    const key = idempotencyKey(req.header('idempotency-key'), true);
    const v = new V(body ?? {});
    const reason = v.str('reason', { required: true, min: 3, max: 1000 });
    v.done();
    try {
      const out = await idempotent<{ payment: ReturnType<typeof presentPayment>; invoice: InvoiceDto }>(
        { key, scope: `payment.reverse:${c.tenantId}`, actorId: c.userId, fingerprint: { id, reason } },
        (run) => withTenant(c.tenantId, run), async (tx) => {
          const orig = await tx.payment.findUnique({ where: { id } });
          if (!orig) throw problems.notFound('Phiếu thu');
          if (orig.reversalOfId) throw problems.conflict('PAYMENT_IS_REVERSAL', 'Không đảo một bút toán đảo.');
          await lock(tx, 'Invoice', orig.invoiceId);
          const existing = await tx.payment.findFirst({ where: { reversalOfId: id } });
          if (existing) throw problems.conflict('PAYMENT_ALREADY_REVERSED', `Phiếu đã được đảo bởi ${existing.number}.`);
          const inv = await tx.invoice.findUniqueOrThrow({ where: { id: orig.invoiceId } });
          const r = await tx.payment.create({ data: { id: newId('pay'), tenantId: c.tenantId, number: await nextNumber(tx, c.tenantId, 'payment', 'PT', Number(x.today.slice(0, 4))),
            invoiceId: orig.invoiceId, amount: -orig.amount, currency: orig.currency, receivedOn: day(x.today), method: orig.method, reference: `Đảo ${orig.number}`,
            note: reason, reversalOfId: orig.id, recordedById: c.memberId } });
          return settle(tx, x, inv, r, -orig.amount, 'payment.reversed');
        });
      res.status(out.status);
      return out.body;
    } catch (e) {
      // Two reversals racing: the unique index on reversalOfId lets exactly one through.
      if (isUniqueViolation(e)) throw problems.conflict('PAYMENT_ALREADY_REVERSED', 'Phiếu đã được đảo.');
      throw e;
    }
  }
}

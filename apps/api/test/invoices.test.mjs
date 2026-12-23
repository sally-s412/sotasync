import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { appUrl, call, dropDatabase, key, ownerUrl, setupDatabase, sql, startApi, stopApi } from './helpers.mjs';
import { future, H, vnd, withOrder } from './erp-helpers.mjs';

before(async () => { await setupDatabase(); await startApi({ ALLOW_WORKSPACE_CREATION: 'true' }); });
after(async () => { await stopApi(); await dropDatabase(); });

const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
const K = () => ({ 'Idempotency-Key': key() });
async function invoice(t, amount, extra = {}) {
  const r = await call('/invoices', { method: 'POST', token: t.finance.token, headers: K(), body: { salesOrderId: t.order.id, description: 'Đợt 1 · 50% khi ký', amount: vnd(amount), dueDate: future(20), ...extra } });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body;
}
const pay = (t, inv, amount, extra = {}) => call(`/invoices/${inv.id}/payments`, { method: 'POST', token: t.finance.token, headers: K(),
  body: { amount: vnd(amount), receivedOn: today(), method: 'bank_transfer', reference: 'UNC 0001', ...extra } });

describe('invoices', () => {
  test('create from an order; numbers INV-YYYY-NNNN; total cannot exceed the order', async () => {
    const t = await withOrder('inv');
    const a = await invoice(t, 88500000);
    assert.match(a.number, /^INV-\d{4}-0001$/);
    assert.equal(a.status, 'open'); assert.equal(a.remaining.amount, 88500000); assert.equal(a.salesOrder.number, t.order.number);
    assert.deepEqual(a.allowedActions, ['record_payment', 'cancel']); assert.deepEqual(a.payments, []);
    const over = await call('/invoices', { method: 'POST', token: t.finance.token, headers: K(), body: { salesOrderId: t.order.id, description: 'Quá giá trị', amount: vnd(88500001), dueDate: future(40) } });
    assert.equal(over.status, 409); assert.equal(over.body.code, 'INVOICE_EXCEEDS_ORDER');
    const b = await invoice(t, 88500000, { description: 'Đợt 2 · 50% khi nghiệm thu' });
    assert.equal(b.number.slice(-4), '0002');
  });
  test('validation: due before issue, future issue date, wrong currency; sales cannot create', async () => {
    const t = await withOrder('ival');
    const r = await call('/invoices', { method: 'POST', token: t.finance.token, headers: K(), body: { salesOrderId: t.order.id, description: 'x', amount: { amount: 1, currency: 'USD' }, issueDate: future(5), dueDate: future(2) } });
    assert.equal(r.status, 422);
    assert.deepEqual(r.body.errors.map((e) => e.field).sort(), ['description', 'dueDate', 'issueDate']);
    const cur = await call('/invoices', { method: 'POST', token: t.finance.token, headers: K(), body: { salesOrderId: t.order.id, description: 'Sai tiền tệ', amount: { amount: 1, currency: 'USD' }, dueDate: future(2) } });
    assert.equal(cur.body.errors[0].field, 'amount.currency');
    assert.equal((await call('/invoices', { method: 'POST', token: t.sales.token, headers: K(), body: {} })).status, 403);
    assert.equal((await call('/invoices', { token: t.sales.token })).status, 200, 'sales can read receivables');
  });
  test('states follow the due date and payments; list filters', async () => {
    const t = await withOrder('state');
    const soon = await invoice(t, 10000000, { dueDate: future(3) });
    assert.equal(soon.status, 'due_soon');
    const late = await invoice(t, 20000000);
    await sql(ownerUrl, `UPDATE "Invoice" SET "issueDate" = CURRENT_DATE - 40, "dueDate" = CURRENT_DATE - 10 WHERE id=$1`, [late.id]);
    assert.equal((await call(`/invoices/${late.id}`, { token: t.viewer.token })).body.status, 'overdue');
    const paid = await invoice(t, 5000000);
    assert.equal((await pay(t, paid, 5000000)).status, 201);
    const ids = async (s) => (await call(`/invoices?status=${s}`, { token: t.viewer.token })).body.items.map((i) => i.id).sort();
    assert.deepEqual(await ids('paid'), [paid.id]);
    assert.deepEqual(await ids('overdue'), [late.id]);
    assert.deepEqual(await ids('outstanding'), [soon.id, late.id].sort());
    assert.equal((await call('/invoices?status=weird', { token: t.viewer.token })).status, 422);
  });
});

describe('payments', () => {
  test('partial then full payment; cannot overpay; cannot record in the future', async () => {
    const t = await withOrder('pay');
    const inv = await invoice(t, 100000000);
    const p1 = await pay(t, inv, 40000000);
    assert.equal(p1.status, 201); assert.match(p1.body.payment.number, /^PT-\d{4}-0001$/);
    assert.equal(p1.body.invoice.status, 'partial'); assert.equal(p1.body.invoice.remaining.amount, 60000000);
    assert.equal(p1.body.payment.recordedBy.id, t.finance.memberId);
    const over = await pay(t, inv, 60000001);
    assert.equal(over.status, 422); assert.equal(over.body.errors[0].code, 'exceeds_remaining');
    const fut = await pay(t, inv, 1, { receivedOn: future(3) });
    assert.equal(fut.status, 422); assert.equal(fut.body.errors[0].field, 'receivedOn');
    const p2 = await pay(t, inv, 60000000, { method: 'cash', reference: null });
    assert.equal(p2.body.invoice.status, 'paid'); assert.deepEqual(p2.body.invoice.allowedActions, []);
    assert.equal((await pay(t, inv, 1)).status, 422);
    assert.equal((await call(`/invoices/${inv.id}/payments`, { method: 'POST', token: t.sales.token, headers: K(), body: {} })).status, 403);
  });
  test('idempotent recording; concurrent payments never exceed the balance', async () => {
    const t = await withOrder('conc');
    const inv = await invoice(t, 10000000);
    const k = key(); const body = { amount: vnd(3000000), receivedOn: today(), method: 'bank_transfer' };
    const a = await call(`/invoices/${inv.id}/payments`, { method: 'POST', token: t.finance.token, headers: { 'Idempotency-Key': k }, body });
    const b = await call(`/invoices/${inv.id}/payments`, { method: 'POST', token: t.finance.token, headers: { 'Idempotency-Key': k }, body });
    assert.equal(a.body.payment.id, b.body.payment.id);
    const burst = await Promise.all(Array.from({ length: 5 }, () => pay(t, inv, 2000000)));
    assert.equal(burst.filter((r) => r.status === 201).length, 3, JSON.stringify(burst.map((r) => r.status)));
    assert.ok(burst.filter((r) => r.status !== 201).every((r) => r.status === 422));
    const [row] = await sql(ownerUrl, `SELECT amount, "paidAmount", (SELECT sum(amount) FROM "Payment" WHERE "invoiceId"=$1) s FROM "Invoice" WHERE id=$1`, [inv.id]);
    assert.equal(String(row.paidAmount), '9000000'); assert.equal(String(row.s), '9000000');
  });
  test('reversal adds a negative entry, keeps the original, reopens the balance; only once; never a reversal of a reversal', async () => {
    const t = await withOrder('rev');
    const inv = await invoice(t, 50000000);
    const p = (await pay(t, inv, 50000000)).body.payment;
    assert.equal((await call(`/payments/${p.id}:reverse`, { method: 'POST', token: t.finance.token, headers: K(), body: {} })).status, 422, 'reason required');
    const r = await call(`/payments/${p.id}:reverse`, { method: 'POST', token: t.finance.token, headers: K(), body: { reason: 'Nhập nhầm hoá đơn' } });
    assert.equal(r.status, 201);
    assert.equal(r.body.payment.amount.amount, -50000000); assert.equal(r.body.payment.reversalOf, p.id); assert.equal(r.body.payment.reference, `Đảo ${p.number}`);
    assert.equal(r.body.invoice.status, 'open');
    assert.equal(r.body.invoice.remaining.amount, 50000000);
    const orig = r.body.invoice.payments.find((x) => x.id === p.id);
    assert.equal(orig.reversedBy, r.body.payment.id); assert.equal(orig.amount.amount, 50000000);
    const again = await call(`/payments/${p.id}:reverse`, { method: 'POST', token: t.finance.token, headers: K(), body: { reason: 'Lần hai' } });
    assert.equal(again.status, 409); assert.equal(again.body.code, 'PAYMENT_ALREADY_REVERSED');
    const rr = await call(`/payments/${r.body.payment.id}:reverse`, { method: 'POST', token: t.finance.token, headers: K(), body: { reason: 'Đảo của đảo' } });
    assert.equal(rr.body.code, 'PAYMENT_IS_REVERSAL');
    const audits = await sql(ownerUrl, `SELECT action FROM "AuditEvent" WHERE "entityId"=$1 ORDER BY at`, [inv.id]);
    assert.deepEqual(audits.map((a) => a.action), ['invoice.created', 'payment.recorded', 'payment.reversed']);
  });
  test('concurrent reversals of one payment: exactly one succeeds', async () => {
    const t = await withOrder('revrace');
    const inv = await invoice(t, 1000000);
    const p = (await pay(t, inv, 1000000)).body.payment;
    const rs = await Promise.all(Array.from({ length: 4 }, (_, i) => call(`/payments/${p.id}:reverse`, { method: 'POST', token: t.finance.token, headers: K(), body: { reason: `Đảo ${i}` } })));
    assert.equal(rs.filter((r) => r.status === 201).length, 1, JSON.stringify(rs.map((r) => r.status)));
    assert.ok(rs.filter((r) => r.status !== 201).every((r) => r.status === 409));
  });
  test('cancel only without net payments; cancelled invoices take no payments and free the order amount', async () => {
    const t = await withOrder('cancel');
    const inv = await invoice(t, t.order.grandTotal.amount);
    const p = (await pay(t, inv, 1000)).body.payment;
    const v = (await call(`/invoices/${inv.id}`, { token: t.finance.token })).body.version;
    const blocked = await call(`/invoices/${inv.id}:cancel`, { method: 'POST', token: t.finance.token, headers: H(v), body: { reason: 'Lập sai' } });
    assert.equal(blocked.status, 409); assert.equal(blocked.body.code, 'INVOICE_HAS_PAYMENTS');
    await call(`/payments/${p.id}:reverse`, { method: 'POST', token: t.finance.token, headers: K(), body: { reason: 'Hoàn tác' } });
    const cur = (await call(`/invoices/${inv.id}`, { token: t.finance.token })).body;
    assert.equal((await call(`/invoices/${inv.id}:cancel`, { method: 'POST', token: t.finance.token, headers: H(cur.version - 1), body: { reason: 'Lập sai' } })).status, 412);
    const c = await call(`/invoices/${inv.id}:cancel`, { method: 'POST', token: t.finance.token, headers: H(cur.version), body: { reason: 'Lập sai số tiền' } });
    assert.equal(c.status, 200); assert.equal(c.body.status, 'cancelled'); assert.equal(c.body.cancellation.reason, 'Lập sai số tiền');
    assert.equal(c.body.payments.length, 2, 'payments stay on the cancelled invoice');
    assert.equal((await pay(t, inv, 1)).body.code, 'INVOICE_CANCELLED');
    assert.equal((await invoice(t, t.order.grandTotal.amount)).status, 'open', 'cancelled amount can be invoiced again');
  });
});

describe('financial records', () => {
  test('payments cannot be updated or deleted by the app role, nor bypass the reversal rules', async () => {
    const t = await withOrder('rec');
    const inv = await invoice(t, 1000);
    await pay(t, inv, 1000);
    await assert.rejects(sql(appUrl, `UPDATE "Payment" SET amount = 1`), /permission denied/);
    await assert.rejects(sql(appUrl, `DELETE FROM "Payment"`), /permission denied/);
    await assert.rejects(sql(appUrl, `DELETE FROM "Invoice"`), /permission denied/);
    await assert.rejects(sql(ownerUrl, `INSERT INTO "Payment"(id,"tenantId",number,"invoiceId",amount,currency,"receivedOn",method,"recordedById") VALUES ('p_bad',$1,'X',$2,-5,'VND',CURRENT_DATE,'cash','m')`, [t.owner.tenantId, inv.id]), /check constraint/);
    assert.equal((await sql(appUrl, 'SELECT count(*)::int n FROM "Payment"'))[0].n, 0, 'no rows without a tenant');
  });
  test("another workspace's invoice is invisible", async () => {
    const a = await withOrder('iso-inv-a'); const b = await withOrder('iso-inv-b');
    const inv = await invoice(a, 1000);
    assert.equal((await call(`/invoices/${inv.id}`, { token: b.finance.token })).status, 404);
    assert.equal((await pay(b, inv, 1)).status, 404);
    const cross = await call('/invoices', { method: 'POST', token: b.finance.token, headers: K(), body: { salesOrderId: a.order.id, description: 'Mượn đơn', amount: vnd(1), dueDate: future(3) } });
    assert.equal(cross.status, 422);
  });
});

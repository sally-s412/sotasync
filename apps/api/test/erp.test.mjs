import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { appUrl, call, dropDatabase, join, key, ownerUrl, setupDatabase, sql, startApi, stopApi, workspace } from './helpers.mjs';

before(async () => { await setupDatabase(); await startApi({ ALLOW_WORKSPACE_CREATION: 'true' }); });
after(async () => { await stopApi(); await dropDatabase(); });

const future = (days = 30) => new Date(Date.now() + days * 864e5).toISOString().slice(0, 10);
const H = (version, extra = {}) => ({ 'If-Match': `"${version}"`, ...extra });
const vnd = (amount) => ({ amount, currency: 'VND' });
const LINES = [
  { description: 'Triển khai gói chuẩn', unit: 'gói', quantity: 1, unitPrice: vnd(150000000) },
  { description: 'Thuê bao người dùng 12 tháng', unit: 'người dùng', quantity: 50, unitPrice: vnd(600000), discountPercent: 10 },
];

/** Workspace with an owner, a sales rep, an approver and a finance verifier, plus one customer. */
async function team(name) {
  const owner = await workspace(name);
  const sales = await join(owner, `${name}-sales`, 'sales');
  const approver = await join(owner, `${name}-approver`, 'approver');
  const finance = await join(owner, `${name}-finance`, 'finance');
  const viewer = await join(owner, `${name}-viewer`, 'viewer');
  const cus = await call('/customers', { method: 'POST', token: sales.token, body: { name: 'Trường Đại học QA', industry: 'Giáo dục', ownerId: sales.memberId, taxCode: '0101234567' }, headers: { 'Idempotency-Key': key() } });
  assert.equal(cus.status, 201, JSON.stringify(cus.body));
  return { owner, sales, approver, finance, viewer, customerId: cus.body.id };
}
async function draft(t, extra = {}) {
  const r = await call('/quotations', { method: 'POST', token: t.sales.token, body: { customerId: t.customerId, title: 'Triển khai ERP QA', validUntil: future(), paymentTerms: '50/50', lines: LINES, ...extra }, headers: { 'Idempotency-Key': key() } });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body;
}
const act = (token, q, verb, body, headers = {}) => call(`/quotations/${q.id}:${verb}`, { method: 'POST', token, body, headers: H(q.version, headers) });
async function step(token, q, verb, body) { const r = await act(token, q, verb, body); assert.equal(r.status, 200, `${verb}: ${JSON.stringify(r.body)}`); return r.body; }
async function accepted(t) {
  let q = await draft(t);
  q = await step(t.sales.token, q, 'submit');
  q = await step(t.approver.token, q, 'approve', { note: 'OK' });
  q = await step(t.sales.token, q, 'mark-sent', { channel: 'email' });
  return step(t.sales.token, q, 'record-response', { decision: 'accepted', note: 'Khách đồng ý', evidenceUrl: 'https://drive.example/po-123.pdf' });
}

describe('customers', () => {
  test('create, list, read, update with If-Match; tax code unique per workspace', async () => {
    const t = await team('cus');
    const list = await call('/customers?q=QA', { token: t.viewer.token });
    assert.equal(list.status, 200); assert.equal(list.body.items.length, 1); assert.equal(list.body.items[0].pipelineStage, 'lead');
    const dup = await call('/customers', { method: 'POST', token: t.sales.token, body: { name: 'Khác', industry: 'Bán lẻ', ownerId: t.sales.memberId, taxCode: '0101234567' }, headers: { 'Idempotency-Key': key() } });
    assert.equal(dup.status, 422); assert.equal(dup.body.errors[0].code, 'CUSTOMER_TAX_CODE_EXISTS');
    const upd = await call(`/customers/${t.customerId}`, { method: 'PATCH', token: t.sales.token, body: { city: 'Hà Nội', primaryContact: null }, headers: H(1) });
    assert.equal(upd.status, 200); assert.equal(upd.body.city, 'Hà Nội'); assert.equal(upd.body.version, 2); assert.equal(upd.body.primaryContact, null);
    assert.equal((await call(`/customers/${t.customerId}`, { method: 'PATCH', token: t.sales.token, body: { pipelineStage: 'won' }, headers: H(2) })).status, 422);
    assert.equal((await call('/customers', { method: 'POST', token: t.viewer.token, body: {}, headers: { 'Idempotency-Key': key() } })).status, 403);
  });
});

describe('quotations: W2 approval', () => {
  test('create computes totals on the server and numbers BG-YYYY-NNNN', async () => {
    const t = await team('tot');
    const q = await draft(t);
    assert.match(q.number, /^BG-\d{4}-0001$/);
    assert.equal((await draft(t)).number.slice(-4), '0002');
    assert.deepEqual(q.lines.map((l) => l.lineTotal.amount), [150000000, 27000000]);
    assert.deepEqual([q.totals.subtotal.amount, q.totals.discountTotal.amount, q.totals.taxTotal.amount, q.totals.grandTotal.amount], [177000000, 3000000, 0, 177000000]);
    assert.equal(q.status, 'draft'); assert.deepEqual(q.allowedActions, ['edit', 'submit']);
    assert.equal(q.owner.id, t.sales.memberId); assert.equal(q.history[0].action, 'create');
    assert.equal(q.deliveryStatus, undefined);
  });
  test('validation: past date, empty lines, wrong currency, bad discount', async () => {
    const t = await team('qval');
    const r = await call('/quotations', { method: 'POST', token: t.sales.token, headers: { 'Idempotency-Key': key() },
      body: { customerId: t.customerId, title: 'X', validUntil: '2020-01-01', lines: [{ description: 'a', quantity: 0, unitPrice: { amount: 1, currency: 'USD' }, discountPercent: 120 }] } });
    assert.equal(r.status, 422);
    assert.deepEqual(r.body.errors.map((e) => e.field).sort(), ['lines[0].discountPercent', 'lines[0].quantity', 'lines[0].unitPrice.currency', 'title', 'validUntil']);
    const none = await call('/quotations', { method: 'POST', token: t.sales.token, headers: { 'Idempotency-Key': key() }, body: { customerId: t.customerId, title: 'Không dòng', validUntil: future(), lines: [] } });
    assert.equal(none.body.errors[0].field, 'lines');
  });
  test('only the owner edits drafts; lines replace and totals recalculate; stale version → 412', async () => {
    const t = await team('qedit');
    const q = await draft(t);
    assert.equal((await call(`/quotations/${q.id}`, { method: 'PATCH', token: t.owner.token, body: { title: 'Sếp sửa' }, headers: H(1) })).status, 403);
    const e = await call(`/quotations/${q.id}`, { method: 'PATCH', token: t.sales.token, body: { lines: [{ description: 'Một dòng', quantity: 3, unitPrice: vnd(1000), discountPercent: 50 }] }, headers: H(1) });
    assert.equal(e.status, 200); assert.equal(e.body.totals.grandTotal.amount, 1500); assert.equal(e.body.version, 2);
    assert.equal((await call(`/quotations/${q.id}`, { method: 'PATCH', token: t.sales.token, body: { title: 'Cũ quá' }, headers: H(1) })).status, 412);
  });
  test('submit → request changes (reason) → edit → submit → approve; approved is read-only', async () => {
    const t = await team('flow');
    let q = await draft(t);
    q = await step(t.sales.token, q, 'submit');
    assert.equal(q.status, 'pending_approval'); assert.deepEqual(q.allowedActions, []);
    assert.equal((await act(t.approver.token, q, 'request-changes', {})).status, 422);
    q = await step(t.approver.token, q, 'request-changes', { reason: 'Giảm chiết khấu' });
    assert.equal(q.status, 'changes_requested');
    q = (await call(`/quotations/${q.id}`, { method: 'PATCH', token: t.sales.token, body: { title: 'Triển khai ERP QA v2' }, headers: H(q.version) })).body;
    q = await step(t.sales.token, q, 'submit');
    const view = await call(`/quotations/${q.id}`, { token: t.approver.token });
    assert.deepEqual(view.body.allowedActions, ['approve', 'request_changes']);
    q = await step(t.approver.token, q, 'approve', { note: 'Duyệt' });
    assert.equal(q.status, 'approved'); assert.equal(q.deliveryStatus, 'not_sent');
    assert.deepEqual(q.history.map((h) => h.action), ['create', 'submit', 'request_changes', 'update', 'submit', 'approve']);
    assert.equal(q.history[2].note, 'Giảm chiết khấu'); assert.equal(q.history[5].by.id, t.approver.memberId);
    const edit = await call(`/quotations/${q.id}`, { method: 'PATCH', token: t.sales.token, body: { title: 'Sửa sau duyệt' }, headers: H(q.version) });
    assert.equal(edit.status, 409); assert.equal(edit.body.code, 'QUOTATION_NOT_EDITABLE');
    const again = await act(t.approver.token, q, 'approve');
    assert.equal(again.status, 409); assert.equal(again.body.code, 'QUOTATION_INVALID_TRANSITION');
  });
  test('self-approval is blocked unless the workspace allows it; sales cannot approve at all', async () => {
    const t = await team('self');
    let q = await draft(t, { ownerId: t.owner.memberId });
    q = (await call(`/quotations/${q.id}`, { token: t.owner.token })).body;
    q = await step(t.owner.token, q, 'submit');
    const self = await act(t.owner.token, q, 'approve');
    assert.equal(self.status, 403); assert.equal(self.body.code, 'QUOTATION_SELF_APPROVAL');
    assert.equal((await act(t.sales.token, q, 'approve')).status, 403, 'creator (sales) has no approve permission');
    assert.equal((await call('/workspace-settings', { method: 'PATCH', token: t.approver.token, body: { allowSelfApproval: true } })).status, 403);
    assert.deepEqual((await call('/workspace-settings', { method: 'PATCH', token: t.owner.token, body: { allowSelfApproval: true } })).body, { allowSelfApproval: true, acceptanceVerification: true });
    assert.equal((await act(t.owner.token, q, 'approve')).status, 200);
  });
  test('viewer reads but cannot create; module "sales" off → 403', async () => {
    const t = await team('qperm');
    assert.equal((await call('/quotations', { token: t.viewer.token })).status, 200);
    assert.equal((await call('/quotations', { method: 'POST', token: t.viewer.token, body: {}, headers: { 'Idempotency-Key': key() } })).status, 403);
    await call(`/workspaces/${t.owner.tenantId}/modules`, { method: 'PATCH', token: t.owner.userToken, body: { modules: ['crm'] } });
    const r = await call('/quotations', { token: t.sales.token });
    assert.equal(r.status, 403); assert.equal(r.body.code, 'MODULE_DISABLED');
  });
});

describe('quotations: W3 customer response, verification, contract, order', () => {
  test('happy path to a draft sales order that snapshots the quotation', async () => {
    const t = await team('o2c');
    let q = await accepted(t);
    assert.equal(q.deliveryStatus, 'accepted'); assert.equal(q.customerResponse.verification.status, 'awaiting');
    assert.equal(q.customerResponse.by.id, t.sales.memberId);
    assert.ok(!q.postApprovalActions.includes('create_order'));
    q = await step(t.sales.token, q, 'record-contract', { number: 'HD-2026-0001', documentUrl: 'https://drive.example/hd-0001.pdf' });
    assert.equal(q.contract.number, 'HD-2026-0001');
    const early = await call(`/quotations/${q.id}:create-order`, { method: 'POST', token: t.sales.token, body: { contractId: q.contract.id }, headers: H(q.version, { 'Idempotency-Key': key() }) });
    assert.equal(early.status, 409); assert.equal(early.body.code, 'ACCEPTANCE_NOT_VERIFIED');
    const fv = await call(`/quotations/${q.id}`, { token: t.finance.token });
    assert.ok(fv.body.postApprovalActions.includes('verify_response'));
    q = await step(t.finance.token, q, 'verify-response', { decision: 'verified' });
    assert.equal(q.customerResponse.verification.status, 'verified'); assert.equal(q.customerResponse.verification.by.id, t.finance.memberId);
    q = (await call(`/quotations/${q.id}`, { token: t.sales.token })).body;
    assert.ok(q.postApprovalActions.includes('create_order'));
    const k = key();
    const o = await call(`/quotations/${q.id}:create-order`, { method: 'POST', token: t.sales.token, body: { contractId: q.contract.id }, headers: H(q.version, { 'Idempotency-Key': k }) });
    assert.equal(o.status, 201, JSON.stringify(o.body));
    assert.match(o.body.number, /^DH-\d{4}-0001$/); assert.equal(o.body.status, 'draft');
    assert.equal(o.body.grandTotal.amount, 177000000); assert.equal(o.body.lines.length, 2); assert.equal(o.headers.get('location'), `/api/v1/sales-orders/${o.body.id}`);
    const replay = await call(`/quotations/${q.id}:create-order`, { method: 'POST', token: t.sales.token, body: { contractId: q.contract.id }, headers: H(q.version, { 'Idempotency-Key': k }) });
    assert.equal(replay.status, 201); assert.equal(replay.body.id, o.body.id, 'replay returns the original even though the quotation version moved');
    const second = await call(`/quotations/${q.id}:create-order`, { method: 'POST', token: t.sales.token, body: { contractId: q.contract.id }, headers: H(q.version + 1, { 'Idempotency-Key': key() }) });
    assert.equal(second.status, 409); assert.equal(second.body.code, 'SALES_ORDER_ALREADY_EXISTS');
    const reused = await call(`/quotations/${q.id}:create-order`, { method: 'POST', token: t.sales.token, body: { contractId: 'con_other' }, headers: H(q.version, { 'Idempotency-Key': k }) });
    assert.equal(reused.body.code, 'IDEMPOTENCY_KEY_REUSED');
    const fresh = (await call(`/quotations/${q.id}`, { token: t.sales.token })).body;
    assert.equal(fresh.salesOrderId, o.body.id);
    assert.deepEqual(fresh.history.map((h) => h.action).slice(-5), ['mark_sent', 'record_response', 'record_contract', 'verify_response', 'create_order']);
    assert.equal((await call('/sales-orders', { token: t.viewer.token })).body.items[0].id, o.body.id);
    const g = await call(`/sales-orders/${o.body.id}`, { token: t.viewer.token });
    assert.equal(g.status, 200); assert.equal(g.headers.get('etag'), '"1"'); assert.equal(g.body.audit.createdBy.id, t.sales.memberId);
  });
  test('the recorder and the quotation owner cannot verify; rejected evidence returns to "sent" and history keeps it', async () => {
    const t = await team('ver');
    let q = await accepted(t);
    const own = await act(t.sales.token, q, 'verify-response', { decision: 'verified' });
    assert.equal(own.status, 403, 'sales has no verify permission');
    await call(`/workspaces/${t.owner.tenantId}/members`, { method: 'POST', token: t.owner.userToken, body: { email: t.sales.email, role: 'admin', active: true } });
    const self = await act(t.sales.token, q, 'verify-response', { decision: 'verified' });
    assert.equal(self.status, 403); assert.equal(self.body.code, 'VERIFIER_NOT_INDEPENDENT');
    assert.equal((await act(t.finance.token, q, 'verify-response', { decision: 'rejected' })).status, 422, 'reason required');
    q = await step(t.finance.token, q, 'verify-response', { decision: 'rejected', note: 'Link không mở được' });
    assert.equal(q.deliveryStatus, 'sent'); assert.equal(q.customerResponse, undefined);
    const ev = await sql(ownerUrl, `SELECT data->'rejectedResponse'->>'evidenceUrl' u FROM "QuotationEvent" WHERE "quotationId"=$1 AND action='verify_response'`, [q.id]);
    assert.equal(ev[0].u, 'https://drive.example/po-123.pdf');
    q = await step(t.sales.token, q, 'record-response', { decision: 'accepted', note: 'Bản ký mới', evidenceUrl: 'https://drive.example/po-123-signed.pdf' });
    assert.equal(q.customerResponse.verification.status, 'awaiting');
  });
  test('verification off: order needs only acceptance + contract', async () => {
    const t = await team('nover');
    await call('/workspace-settings', { method: 'PATCH', token: t.owner.token, body: { acceptanceVerification: false } });
    let q = await accepted(t);
    assert.equal(q.customerResponse.verification, undefined);
    q = await step(t.sales.token, q, 'record-contract', { number: 'HD-1', documentUrl: 'https://drive.example/hd-1.pdf' });
    assert.ok(q.postApprovalActions.includes('create_order'));
  });
  test('evidence and contract links must be https; contract only once', async () => {
    const t = await team('https');
    let q = await draft(t);
    q = await step(t.sales.token, q, 'submit'); q = await step(t.approver.token, q, 'approve');
    q = await step(t.sales.token, q, 'mark-sent', { channel: 'zalo' });
    const bad = await act(t.sales.token, q, 'record-response', { decision: 'accepted', note: 'x', evidenceUrl: 'http://insecure.example/a' });
    assert.equal(bad.status, 422); assert.equal(bad.body.errors[0].field, 'evidenceUrl');
    q = await step(t.sales.token, q, 'record-response', { decision: 'accepted', note: 'x', evidenceUrl: 'https://ok.example/a' });
    q = await step(t.sales.token, q, 'record-contract', { number: 'HD-9', documentUrl: 'https://ok.example/hd' });
    const twice = await act(t.sales.token, q, 'record-contract', { number: 'HD-10', documentUrl: 'https://ok.example/hd2' });
    assert.equal(twice.status, 409);
  });
  test('rejection by the customer is final; expiry only after the validity date', async () => {
    const t = await team('end');
    let q = await draft(t);
    q = await step(t.sales.token, q, 'submit'); q = await step(t.approver.token, q, 'approve');
    assert.equal((await act(t.sales.token, q, 'expire')).body.code, 'QUOTATION_INVALID_TRANSITION');
    await sql(ownerUrl, `UPDATE "Quotation" SET "validUntil" = CURRENT_DATE - 2 WHERE id=$1`, [q.id]);
    const late = await act(t.sales.token, q, 'mark-sent', { channel: 'email' });
    assert.equal(late.status, 409);
    q = (await call(`/quotations/${q.id}`, { token: t.sales.token })).body;
    assert.deepEqual(q.postApprovalActions, ['expire']);
    q = await step(t.sales.token, q, 'expire');
    assert.equal(q.deliveryStatus, 'expired'); assert.deepEqual(q.postApprovalActions, []);
    let r = await draft(t);
    r = await step(t.sales.token, r, 'submit'); r = await step(t.approver.token, r, 'approve');
    r = await step(t.sales.token, r, 'mark-sent', { channel: 'email' });
    r = await step(t.sales.token, r, 'record-response', { decision: 'rejected', note: 'Chọn nhà cung cấp khác', evidenceUrl: 'https://mail.example/msg/1' });
    assert.equal(r.deliveryStatus, 'rejected');
    assert.equal((await act(t.sales.token, r, 'record-contract', { number: 'HD', documentUrl: 'https://x.example/a' })).status, 409);
  });
  test('only the quotation owner records W3 steps', async () => {
    const t = await team('w3own');
    const other = await join(t.owner, 'w3own-sales2', 'sales');
    let q = await draft(t);
    q = await step(t.sales.token, q, 'submit'); q = await step(t.approver.token, q, 'approve');
    assert.equal((await act(other.token, q, 'mark-sent', { channel: 'email' })).status, 403);
  });
});

describe('ERP isolation and records', () => {
  test("another workspace's quotation and order are invisible", async () => {
    const a = await team('erp-a'); const b = await team('erp-b');
    const q = await draft(a);
    assert.equal((await call(`/quotations/${q.id}`, { token: b.sales.token })).status, 404);
    assert.equal((await call('/quotations', { token: b.sales.token })).body.items.length, 0);
    const cross = await call('/quotations', { method: 'POST', token: b.sales.token, headers: { 'Idempotency-Key': key() }, body: { customerId: a.customerId, title: 'Mượn khách', validUntil: future(), lines: LINES } });
    assert.equal(cross.status, 422); assert.equal(cross.body.errors[0].field, 'customerId');
  });
  test('history and contracts cannot be edited or deleted by the app role; no rows without a tenant', async () => {
    const t = await team('rec');
    const q = await draft(t);
    await assert.rejects(sql(appUrl, `UPDATE "QuotationEvent" SET note='x'`), /permission denied/);
    await assert.rejects(sql(appUrl, `DELETE FROM "Quotation"`), /permission denied/);
    await assert.rejects(sql(appUrl, `DELETE FROM "Contract"`), /permission denied/);
    assert.equal((await sql(appUrl, 'SELECT count(*)::int n FROM "Quotation"'))[0].n, 0);
    const audits = await sql(ownerUrl, `SELECT action FROM "AuditEvent" WHERE "entityId"=$1`, [q.id]);
    assert.deepEqual(audits.map((a) => a.action), ['quotation.created']);
  });
  test('quotation numbers stay unique under concurrent creation', async () => {
    const t = await team('seq');
    const rs = await Promise.all(Array.from({ length: 6 }, () => call('/quotations', { method: 'POST', token: t.sales.token, headers: { 'Idempotency-Key': key() },
      body: { customerId: t.customerId, title: 'Đồng thời', validUntil: future(), lines: LINES } })));
    assert.ok(rs.every((r) => r.status === 201), JSON.stringify(rs.map((r) => r.status)));
    assert.equal(new Set(rs.map((r) => r.body.number)).size, 6);
  });
});

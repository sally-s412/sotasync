import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { appUrl, call, dropDatabase, key, setupDatabase, sql, startApi, stopApi } from './helpers.mjs';
import { future, H, LINES, team, vnd } from './erp-helpers.mjs';

before(async () => { await setupDatabase(); await startApi({ ALLOW_WORKSPACE_CREATION: 'true' }); });
after(async () => { await stopApi(); await dropDatabase(); });
const K = () => ({ 'Idempotency-Key': key() });
const product = (t, body) => call('/products', { method: 'POST', token: t.owner.token, headers: K(), body: { sku: 'svc-crm-impl', name: 'Triển khai CRM', type: 'service', unit: 'gói', unitPrice: vnd(50000000), ...body } });

describe('products', () => {
  test('owner creates; SKU normalised and unique; sales can read but not write', async () => {
    const t = await team('prd');
    const p = await product(t, {});
    assert.equal(p.status, 201, JSON.stringify(p.body));
    assert.equal(p.body.sku, 'SVC-CRM-IMPL'); assert.equal(p.body.unitPrice.amount, 50000000); assert.equal(p.body.active, true);
    const dup = await product(t, { name: 'Khác' });
    assert.equal(dup.status, 422); assert.equal(dup.body.errors[0].code, 'PRODUCT_SKU_EXISTS');
    const bad = await product(t, { sku: 'có dấu', type: 'x', unitPrice: { amount: -1, currency: 'VND' } });
    assert.deepEqual(bad.body.errors.map((e) => e.field).sort(), ['sku', 'type', 'unitPrice.amount']);
    assert.equal((await call('/products', { method: 'POST', token: t.sales.token, headers: K(), body: {} })).status, 403);
    assert.equal((await call('/products', { token: t.sales.token })).body.items.length, 1);
  });
  test('deactivate with If-Match; inactive products are rejected on quotation lines', async () => {
    const t = await team('prd2');
    const p = (await product(t, {})).body;
    const line = { ...LINES[0], productId: p.id };
    const q = await call('/quotations', { method: 'POST', token: t.sales.token, headers: K(), body: { customerId: t.customerId, title: 'Có sản phẩm', validUntil: future(), lines: [line] } });
    assert.equal(q.status, 201, JSON.stringify(q.body));
    assert.equal((await call(`/products/${p.id}`, { method: 'PATCH', token: t.owner.token, headers: H(p.version + 1), body: { active: false } })).status, 412);
    const off = await call(`/products/${p.id}`, { method: 'PATCH', token: t.owner.token, headers: H(p.version), body: { active: false } });
    assert.equal(off.status, 200); assert.equal(off.body.active, false);
    const q2 = await call('/quotations', { method: 'POST', token: t.sales.token, headers: K(), body: { customerId: t.customerId, title: 'Ngừng bán', validUntil: future(), lines: [line, { ...LINES[1], productId: 'prd_unknown' }] } });
    assert.equal(q2.status, 422);
    assert.deepEqual(q2.body.errors.map((e) => e.field), ['lines[0].productId', 'lines[1].productId']);
    assert.deepEqual((await call('/products?active=true', { token: t.viewer.token })).body.items, []);
  });
});

describe('opportunities', () => {
  test('probability follows the stage unless set by hand; losing needs a reason', async () => {
    const t = await team('opp-prob');
    const o = (await call('/opportunities', { method: 'POST', token: t.sales.token, headers: K(), body: { customerId: t.customerId, title: 'Dự báo', amount: 1000 } })).body;
    assert.equal(o.probability, 10); assert.equal(o.probabilityManual, false); assert.equal(o.lostReason, null);
    const m = await call(`/opportunities/${o.id}`, { method: 'PATCH', token: t.sales.token, headers: H(o.version), body: { probability: 40 } });
    assert.equal(m.status, 200, JSON.stringify(m.body)); assert.equal(m.body.probability, 40); assert.equal(m.body.probabilityManual, true);
    const bad = await call(`/opportunities/${o.id}`, { method: 'PATCH', token: t.sales.token, headers: H(m.body.version), body: { probability: 101 } });
    assert.equal(bad.status, 422); assert.equal(bad.body.errors[0].field, 'probability');
    const st = await call(`/opportunities/${o.id}`, { method: 'PATCH', token: t.sales.token, headers: H(m.body.version), body: { stage: 'proposal' } });
    assert.equal(st.body.probability, 50); assert.equal(st.body.probabilityManual, false);
    const noReason = await call(`/opportunities/${o.id}`, { method: 'PATCH', token: t.sales.token, headers: H(st.body.version), body: { stage: 'lost' } });
    assert.equal(noReason.status, 422); assert.equal(noReason.body.errors[0].field, 'lostReason');
    const stray = await call(`/opportunities/${o.id}`, { method: 'PATCH', token: t.sales.token, headers: H(st.body.version), body: { lostReason: 'price' } });
    assert.equal(stray.status, 422);
    const lost = await call(`/opportunities/${o.id}`, { method: 'PATCH', token: t.sales.token, headers: H(st.body.version), body: { stage: 'lost', lostReason: 'competitor', lostNote: 'Đối thủ rẻ hơn 15%' } });
    assert.equal(lost.status, 200, JSON.stringify(lost.body));
    assert.equal(lost.body.probability, 0); assert.equal(lost.body.lostReason, 'competitor'); assert.equal(lost.body.lostNote, 'Đối thủ rẻ hơn 15%');
  });
  test('create, move through stages, close as won; closed cannot change', async () => {
    const t = await team('opp');
    const r = await call('/opportunities', { method: 'POST', token: t.sales.token, headers: K(), body: { customerId: t.customerId, title: 'Mở rộng 200 người dùng', amount: 300000000, expectedClose: future(45) } });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.stage, 'new'); assert.equal(r.body.owner.id, t.sales.memberId);
    assert.deepEqual(Object.keys(r.body).sort(), ['amount', 'customerId', 'expectedClose', 'id', 'lostNote', 'lostReason', 'owner', 'probability', 'probabilityManual', 'stage', 'title', 'updatedAt', 'version'].sort());
    const p = await call(`/opportunities/${r.body.id}`, { method: 'PATCH', token: t.sales.token, headers: H(r.body.version), body: { stage: 'proposal', amount: 280000000 } });
    assert.equal(p.body.stage, 'proposal'); assert.equal(p.body.amount, 280000000);
    const won = await call(`/opportunities/${r.body.id}`, { method: 'PATCH', token: t.sales.token, headers: H(p.body.version), body: { stage: 'won' } });
    assert.equal(won.body.stage, 'won');
    const again = await call(`/opportunities/${r.body.id}`, { method: 'PATCH', token: t.sales.token, headers: H(won.body.version), body: { stage: 'negotiation' } });
    assert.equal(again.status, 409); assert.equal(again.body.code, 'OPPORTUNITY_CLOSED');
    assert.equal((await call(`/opportunities?stage=won&customerId=${t.customerId}`, { token: t.viewer.token })).body.items.length, 1);
    assert.equal((await call('/opportunities', { method: 'POST', token: t.viewer.token, headers: K(), body: {} })).status, 403);
    assert.equal((await call('/opportunities', { method: 'POST', token: t.sales.token, headers: K(), body: { customerId: 'cus_x', title: 'x', amount: 1, ownerId: 'y' } })).body.errors[0].field, 'ownerId');
  });
});

describe('activities', () => {
  test('plan, complete with a result; opportunity must belong to the customer; closed cannot change', async () => {
    const t = await team('act');
    const opp = (await call('/opportunities', { method: 'POST', token: t.sales.token, headers: K(), body: { customerId: t.customerId, title: 'Gia hạn', amount: 10 } })).body;
    const other = await call('/customers', { method: 'POST', token: t.sales.token, headers: K(), body: { name: 'Khách khác QA', industry: 'Khác', ownerId: t.sales.memberId } });
    const due = new Date(Date.now() + 864e5).toISOString();
    const mismatch = await call('/activities', { method: 'POST', token: t.sales.token, headers: K(), body: { customerId: other.body.id, subject: 'Gọi', kind: 'call', dueAt: due, opportunityId: opp.id } });
    assert.equal(mismatch.status, 422); assert.equal(mismatch.body.errors[0].code, 'customer_mismatch');
    const a = await call('/activities', { method: 'POST', token: t.sales.token, headers: K(), body: { customerId: t.customerId, subject: 'Demo sản phẩm', kind: 'meeting', dueAt: due, opportunityId: opp.id } });
    assert.equal(a.status, 201, JSON.stringify(a.body)); assert.equal(a.body.status, 'planned');
    const noResult = await call(`/activities/${a.body.id}`, { method: 'PATCH', token: t.sales.token, headers: H(a.body.version), body: { status: 'done' } });
    assert.equal(noResult.status, 422);
    const done = await call(`/activities/${a.body.id}`, { method: 'PATCH', token: t.sales.token, headers: H(a.body.version), body: { status: 'done', result: 'Khách muốn báo giá 200 người dùng' } });
    assert.equal(done.body.status, 'done');
    const late = await call(`/activities/${a.body.id}`, { method: 'PATCH', token: t.sales.token, headers: H(done.body.version), body: { subject: 'Sửa' } });
    assert.equal(late.body.code, 'ACTIVITY_CLOSED');
    assert.equal((await call('/activities?status=done', { token: t.viewer.token })).body.items.length, 1);
    assert.equal((await call('/activities', { method: 'POST', token: t.sales.token, headers: K(), body: { customerId: t.customerId, subject: 'x', kind: 'call', dueAt: '2026-13-01' } })).body.errors[0].field, 'dueAt');
  });
  test('tenant isolation and no deletes for the app role', async () => {
    const a = await team('iso-p-a'); const b = await team('iso-p-b');
    const opp = (await call('/opportunities', { method: 'POST', token: a.sales.token, headers: K(), body: { customerId: a.customerId, title: 'Riêng A', amount: 1 } })).body;
    assert.equal((await call(`/opportunities/${opp.id}`, { token: b.sales.token })).status, 404);
    assert.equal((await call('/activities', { method: 'POST', token: b.sales.token, headers: K(), body: { customerId: a.customerId, subject: 'x', kind: 'call', dueAt: new Date().toISOString() } })).status, 422);
    for (const tbl of ['Product', 'Opportunity', 'Activity']) await assert.rejects(sql(appUrl, `DELETE FROM "${tbl}"`), /permission denied/);
  });
});

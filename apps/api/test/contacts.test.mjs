import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { appUrl, call, dropDatabase, key, setupDatabase, sql, startApi, stopApi } from './helpers.mjs';
import { H, team } from './erp-helpers.mjs';

before(async () => { await setupDatabase(); await startApi({ ALLOW_WORKSPACE_CREATION: 'true' }); });
after(async () => { await stopApi(); await dropDatabase(); });
const K = () => ({ 'Idempotency-Key': key() });
const create = (t, body, token = t.sales.token, headers = K()) => call('/contacts', { method: 'POST', token, headers, body: { customerId: t.customerId, fullName: 'Phạm Thu Hà', jobTitle: 'Trưởng phòng mua hàng', email: 'Ha.Pham@truong.example', phone: '0912 345 678', ...body } });

describe('contacts', () => {
  test('sales creates (idempotent, email lowercased); viewer reads but cannot write; validation by field', async () => {
    const t = await team('con');
    const h = K();
    const a = await create(t, {}, t.sales.token, h);
    assert.equal(a.status, 201, JSON.stringify(a.body));
    assert.equal(a.body.email, 'ha.pham@truong.example');
    assert.equal(a.body.archived, false); assert.equal(a.body.version, 1);
    assert.equal(a.headers.get('etag'), '"1"');
    const again = await create(t, {}, t.sales.token, h);
    assert.equal(again.body.id, a.body.id);
    assert.equal((await call(`/contacts/${a.body.id}`, { token: t.viewer.token })).body.fullName, 'Phạm Thu Hà');
    assert.equal((await create(t, {}, t.viewer.token)).status, 403);
    const bad = await create(t, { fullName: '', email: 'x', phone: 'abc', customerId: 'cus_missing' });
    assert.equal(bad.status, 422);
    assert.deepEqual(bad.body.errors.map((e) => e.field).sort(), ['email', 'fullName', 'phone']);
    const noCus = await create(t, { customerId: 'cus_missing' });
    assert.equal(noCus.status, 422); assert.equal(noCus.body.errors[0].code, 'unknown_customer');
    assert.equal((await call('/contacts', { method: 'POST', token: t.sales.token, body: { customerId: t.customerId, fullName: 'X' } })).status, 400);
  });

  test('list filters by customer, search and archived; cursor paging; archive with If-Match', async () => {
    const t = await team('con2');
    const ids = [];
    for (const n of ['Lê Minh', 'Trần Bình', 'Võ Châu']) ids.push((await create(t, { fullName: n, email: null, phone: null })).body);
    const all = await call(`/contacts?customerId=${t.customerId}&limit=2`, { token: t.viewer.token });
    assert.equal(all.body.items.length, 2); assert.equal(all.body.page.hasMore, true);
    const next = await call(`/contacts?customerId=${t.customerId}&limit=2&cursor=${all.body.page.nextCursor}`, { token: t.viewer.token });
    assert.equal(next.body.items.length, 1);
    assert.equal((await call('/contacts?q=bình', { token: t.viewer.token })).body.items[0].fullName, 'Trần Bình');
    const c = ids[0];
    assert.equal((await call(`/contacts/${c.id}`, { method: 'PATCH', token: t.sales.token, headers: H(c.version + 1), body: { archived: true } })).status, 412);
    assert.equal((await call(`/contacts/${c.id}`, { method: 'PATCH', token: t.sales.token, body: { archived: true } })).status, 428);
    const arch = await call(`/contacts/${c.id}`, { method: 'PATCH', token: t.sales.token, headers: H(c.version), body: { archived: true, jobTitle: 'Giám đốc' } });
    assert.equal(arch.status, 200); assert.equal(arch.body.archived, true); assert.equal(arch.body.version, 2); assert.equal(arch.body.jobTitle, 'Giám đốc');
    assert.equal((await call(`/contacts?customerId=${t.customerId}`, { token: t.viewer.token })).body.items.length, 2);
    assert.equal((await call(`/contacts?customerId=${t.customerId}&archived=true`, { token: t.viewer.token })).body.items[0].id, c.id);
    assert.equal((await call(`/contacts/${c.id}`, { method: 'PATCH', token: t.sales.token, headers: H(2), body: { customerId: 'other' } })).status, 422);
    assert.equal((await call(`/contacts/${c.id}`, { method: 'PATCH', token: t.sales.token, headers: H(2), body: {} })).status, 422);
    assert.equal((await call('/contacts?archived=maybe', { token: t.viewer.token })).status, 422);
  });

  test('tenant isolation: another workspace cannot see or edit the contact (RLS)', async () => {
    const a = await team('conA'); const b = await team('conB');
    const c = (await create(a, {})).body;
    assert.equal((await call(`/contacts/${c.id}`, { token: b.owner.token })).status, 404);
    assert.equal((await call(`/contacts/${c.id}`, { method: 'PATCH', token: b.owner.token, headers: H(1), body: { fullName: 'Hack' } })).status, 404);
    assert.equal((await call('/contacts', { token: b.owner.token })).body.items.length, 0);
    assert.equal((await create(b, { customerId: a.customerId })).status, 422);
    assert.equal((await sql(appUrl, 'SELECT count(*)::int AS n FROM "Contact"'))[0].n, 0, 'no tenant set: RLS hides every row');
  });
});

describe('customer timeline', () => {
  test('newest first: customer, contact, opportunity stage change; actor and status transitions; paging; 404 and isolation', async () => {
    const t = await team('tl');
    const c = (await create(t, {})).body;
    await call(`/contacts/${c.id}`, { method: 'PATCH', token: t.sales.token, headers: H(1), body: { archived: true } });
    const o = await call('/opportunities', { method: 'POST', token: t.sales.token, headers: K(), body: { customerId: t.customerId, title: 'Gói CRM', amount: 1000000 } });
    assert.equal(o.status, 201, JSON.stringify(o.body));
    const moved = await call(`/opportunities/${o.body.id}`, { method: 'PATCH', token: t.sales.token, headers: H(o.body.version), body: { stage: 'proposal' } });
    assert.equal(moved.status, 200, JSON.stringify(moved.body));
    const r = await call(`/customers/${t.customerId}/timeline`, { token: t.viewer.token });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const actions = r.body.items.map((e) => e.action);
    assert.equal(actions[actions.length - 1], 'customer.created');
    assert.ok(actions.includes('contact.created') && actions.includes('contact.archived') && actions.includes('opportunity.created'));
    const stage = r.body.items.find((e) => e.resourceId === o.body.id && e.toStatus === 'proposal');
    assert.ok(stage, JSON.stringify(r.body.items));
    assert.equal(stage.fromStatus, 'new');
    assert.equal(stage.actor.id, t.sales.memberId); assert.match(stage.actor.displayName, /QA/);
    const times = r.body.items.map((e) => e.at); assert.deepEqual([...times].sort().reverse(), times);
    const p1 = await call(`/customers/${t.customerId}/timeline?limit=2`, { token: t.viewer.token });
    const p2 = await call(`/customers/${t.customerId}/timeline?limit=2&cursor=${p1.body.page.nextCursor}`, { token: t.viewer.token });
    assert.equal(p1.body.items.length, 2); assert.ok(p2.body.items.length >= 1);
    assert.equal(new Set([...p1.body.items, ...p2.body.items].map((e) => e.id)).size, p1.body.items.length + p2.body.items.length);
    assert.equal((await call('/customers/cus_missing/timeline', { token: t.viewer.token })).status, 404);
    const other = await team('tl2');
    assert.equal((await call(`/customers/${t.customerId}/timeline`, { token: other.owner.token })).status, 404);
  });
});

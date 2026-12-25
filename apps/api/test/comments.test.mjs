import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { call, dropDatabase, key, ownerUrl, setupDatabase, sql, startApi, stopApi } from './helpers.mjs';
import { draft, team } from './erp-helpers.mjs';

before(async () => { await setupDatabase(); await startApi({ ALLOW_WORKSPACE_CREATION: 'true' }); });
after(async () => { await stopApi(); await dropDatabase(); });
const one = async (q) => { const r = await sql(ownerUrl, q); return String(Object.values(r[0] ?? {})[0] ?? ''); };
const post = (token, body) => call('/comments', { method: 'POST', token, body });

describe('comments', () => {
  test('comment with a mention: listed in order, mentioned member sees it in the bell, owner sees the comment', async () => {
    const t = await team('cmt');
    const q = await draft(t);
    const people = (await call('/comments/people', { token: t.sales.token })).body.items;
    assert.ok(people.some((p) => p.id === t.approver.memberId));
    const c1 = await post(t.approver.token, { entityType: 'quotation', entityId: q.id, body: '@sales QA xem lại điều khoản thanh toán giúp mình', mentions: [t.sales.memberId] });
    assert.equal(c1.status, 201, JSON.stringify(c1.body));
    assert.equal(c1.body.mentions[0].id, t.sales.memberId); assert.equal(c1.body.mine, true);
    const c2 = await post(t.sales.token, { entityType: 'quotation', entityId: q.id, body: 'Đã sửa, cảm ơn @approver QA', mentions: [t.approver.memberId] });
    assert.equal(c2.status, 201);
    const list = (await call(`/comments?entityType=quotation&entityId=${q.id}`, { token: t.finance.token })).body.items;
    assert.deepEqual(list.map((x) => x.id), [c1.body.id, c2.body.id]);
    assert.equal(list[0].mine, false); assert.equal(list[0].author.id, t.approver.memberId);
    // The approver does not own the quotation; the mention brings it to their bell.
    const bell = (await call('/notifications', { token: t.approver.token })).body;
    const m = bell.feed.find((f) => f.action === 'comment.mention');
    assert.ok(m, JSON.stringify(bell.feed)); assert.equal(m.link, `/app/sales/quotations/${q.id}`); assert.match(m.verb, /nhắc đến bạn/);
    // The sales owner sees the approver's comment on their quotation (as a mention, since they were mentioned too).
    const sb = (await call('/notifications', { token: t.sales.token })).body;
    assert.ok(sb.feed.some((f) => f.link === `/app/sales/quotations/${q.id}` && f.actor === 'cmt-approver QA'), JSON.stringify(sb.feed));
    assert.equal(await one(`select count(*) from "AuditEvent" where action='comment.created' and "entityId"='${q.id}'`), '2');
  });
  test('access follows the record; mentions must be members who can see it; only the author withdraws', async () => {
    const t = await team('cmt2');
    const q = await draft(t);
    const other = await team('cmt2b');
    assert.equal((await post(other.sales.token, { entityType: 'quotation', entityId: q.id, body: 'x' })).status, 404);
    assert.equal((await post(t.sales.token, { entityType: 'invoice', entityId: q.id, body: 'x' })).status, 422);
    assert.equal((await post(t.sales.token, { entityType: 'quotation', entityId: q.id, body: '' })).status, 422);
    const foreign = await post(t.sales.token, { entityType: 'quotation', entityId: q.id, body: 'x', mentions: [other.sales.memberId] });
    assert.equal(foreign.status, 422); assert.equal(foreign.body.errors[0].code, 'unknown_member');
    const c = (await post(t.sales.token, { entityType: 'customer', entityId: t.customerId, body: 'Khách muốn demo thứ Sáu' })).body;
    assert.equal((await call(`/comments/${c.id}`, { method: 'DELETE', token: t.approver.token })).status, 403);
    assert.equal((await call(`/comments/${c.id}`, { method: 'DELETE', token: t.sales.token })).status, 204);
    const after = (await call(`/comments?entityType=customer&entityId=${t.customerId}`, { token: t.sales.token })).body.items[0];
    assert.equal(after.deleted, true); assert.equal(after.body, null);
    assert.equal(await one(`select body from "Comment" where id='${c.id}'`), '');
  });
});

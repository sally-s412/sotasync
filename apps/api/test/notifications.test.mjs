import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { call, dropDatabase, join, setupDatabase, startApi, stopApi, workspace } from './helpers.mjs';

before(async () => { await setupDatabase(); await startApi({ ALLOW_WORKSPACE_CREATION: 'true' }); });
after(async () => { await stopApi(); await dropDatabase(); });

describe('Notifications', () => {
  test('pending leave shows for the manager; the decision reaches the requester as an unread update', async () => {
    const o = await workspace('nt1');
    await call(`/workspaces/${o.tenantId}/modules`, { method: 'PATCH', token: o.userToken, body: { modules: ['hrm'] } });
    const boss = await join(o, 'nt1-boss', 'sales');
    const staff = await join(o, 'nt1-staff', 'sales');
    const dir = (await call('/hr/employees', { token: o.token })).body.items;
    const eb = dir.find((e) => e.memberId === boss.memberId), es = dir.find((e) => e.memberId === staff.memberId);
    await call(`/hr/employees/${es.id}`, { method: 'PATCH', token: o.token, headers: { 'If-Match': `"${es.version}"` }, body: { managerId: eb.id } });

    const n0 = await call('/notifications', { token: boss.token });
    assert.equal(n0.status, 200);
    assert.deepEqual(n0.body.groups.find((g) => g.key === 'leave'), { key: 'leave', label: 'Duyệt nghỉ phép', link: '/app/approvals', late: 0, today: 0, future: 0 });
    assert.equal(n0.body.pending, 0);
    // Staff (no reports, no HR manage) has no approval group at all.
    assert.equal((await call('/notifications', { token: staff.token })).body.groups.length, 0);

    const lr = await call('/hr/leave-requests', { method: 'POST', token: staff.token, body: { type: 'unpaid', startDate: '2030-03-04', endDate: '2030-03-04' } });
    assert.equal(lr.status, 201);
    const n1 = (await call('/notifications', { token: boss.token })).body;
    assert.equal(n1.groups.find((g) => g.key === 'leave').future, 1);
    assert.equal(n1.pending, 1, 'an approval counts in the badge even when it starts later');
    assert.equal((await call('/notifications', { token: o.token })).body.groups.find((g) => g.key === 'leave').future, 1, 'HR manager sees it too');

    // The staff member's own request is not an update for them; the manager's decision is.
    assert.equal((await call('/notifications', { token: staff.token })).body.unread, 0);
    const ok = await call(`/hr/leave-requests/${lr.body.id}:approve`, { method: 'POST', token: boss.token, body: {} });
    assert.equal(ok.status, 200);
    const s1 = (await call('/notifications', { token: staff.token })).body;
    assert.equal(s1.unread, 1);
    assert.equal(s1.feed[0].action, 'hr.leave_approved');
    assert.equal(s1.feed[0].verb, 'đã duyệt đơn nghỉ');
    assert.equal(s1.feed[0].link, '/app/hr/leave');
    assert.equal((await call('/notifications', { token: boss.token })).body.groups.find((g) => g.key === 'leave').future, 0);

    const seen = await call('/notifications/seen', { method: 'POST', token: staff.token, body: {} });
    assert.equal(seen.status, 200);
    const s2 = (await call('/notifications', { token: staff.token })).body;
    assert.equal(s2.unread, 0); assert.equal(s2.feed.length, 1); assert.equal(s2.feed[0].unread, false);
  });
});

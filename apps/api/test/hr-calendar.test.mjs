import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { call, dropDatabase, join, setupDatabase, startApi, stopApi, workspace } from './helpers.mjs';

before(async () => { await setupDatabase(); await startApi({ ALLOW_WORKSPACE_CREATION: 'true' }); });
after(async () => { await stopApi(); await dropDatabase(); });

async function hrw(name) {
  const o = await workspace(name);
  assert.equal((await call(`/workspaces/${o.tenantId}/modules`, { method: 'PATCH', token: o.userToken, body: { modules: ['crm', 'hrm'] } })).status, 200);
  const boss = await join(o, `${name}-boss`, 'sales'), staff = await join(o, `${name}-staff`, 'sales'), other = await join(o, `${name}-other`, 'viewer');
  const post = (path, body, token = o.token) => call(path, { method: 'POST', token, body });
  const dep = (await post('/hr/departments', { name: 'Kinh doanh' })).body;
  const eBoss = (await post('/hr/employees', { fullName: 'Trần Sếp', memberId: boss.memberId, departmentId: dep.id, annualLeaveDays: 12 })).body;
  const eStaff = (await post('/hr/employees', { fullName: 'Lê Nhân', memberId: staff.memberId, departmentId: dep.id, managerId: eBoss.id, annualLeaveDays: 12 })).body;
  const eOther = (await post('/hr/employees', { fullName: 'Phạm Khác', memberId: other.memberId, annualLeaveDays: 12 })).body;
  return { o, boss, staff, other, eBoss, eStaff, eOther, post };
}

describe('holidays and team leave calendar', () => {
  test('HR managers keep the holiday list; leave days skip holidays', async () => {
    const w = await hrw('hol');
    assert.equal((await w.post('/hr/holidays', { date: '2027-05-03', name: 'Nghỉ bù' }, w.staff.token)).status, 403);
    const h = await w.post('/hr/holidays', { date: '2027-05-04', name: 'Nghỉ bù Quốc tế Lao động' });
    assert.equal(h.status, 201, JSON.stringify(h.body));
    assert.equal((await w.post('/hr/holidays', { date: '2027-05-04', name: 'Trùng' })).status, 409);
    assert.equal((await w.post('/hr/holidays', { date: '2027-02-30', name: 'Sai' })).status, 422);
    const p = await w.post('/hr/holidays/2027/preset', {});
    assert.equal(p.status, 200); assert.equal(p.body.added, 4);
    assert.equal((await w.post('/hr/holidays/2027/preset', {})).body.added, 0);
    const list = (await call('/hr/holidays?year=2027', { token: w.staff.token })).body.items;
    assert.deepEqual(list.map((x) => x.date), ['2027-01-01', '2027-04-30', '2027-05-01', '2027-05-04', '2027-09-02']);
    // Mon 3 – Fri 7 May 2027: five weekdays, one holiday (4 May) → 4 days.
    const l = await w.post('/hr/leave-requests', { type: 'annual', startDate: '2027-05-03', endDate: '2027-05-07' }, w.staff.token);
    assert.equal(l.status, 201, JSON.stringify(l.body)); assert.equal(l.body.days, 4);
    const only = await w.post('/hr/leave-requests', { type: 'annual', startDate: '2027-09-02', endDate: '2027-09-02' }, w.boss.token);
    assert.equal(only.status, 422); assert.equal(only.body.errors[0].code, 'no_working_day');
    assert.equal((await call(`/hr/holidays/${h.body.id}`, { method: 'DELETE', token: w.staff.token })).status, 403);
    assert.equal((await call(`/hr/holidays/${h.body.id}`, { method: 'DELETE', token: w.o.token })).status, 204);
  });
  test('calendar shows who is off; leave type only to the person, their manager and HR', async () => {
    const w = await hrw('cal');
    await w.post('/hr/holidays', { date: '2027-06-01', name: 'Ngày lễ công ty' });
    for (const [who, s, e] of [[w.staff, '2027-06-07', '2027-06-08'], [w.boss, '2027-06-14', '2027-06-14'], [w.other, '2027-06-21', '2027-06-21']]) {
      const r = await w.post('/hr/leave-requests', { type: 'sick', startDate: s, endDate: e }, who.token);
      assert.equal(r.status, 201, JSON.stringify(r.body));
    }
    const get = (token) => call('/hr/calendar?month=2027-06', { token });
    const all = (await get(w.o.token)).body;
    assert.equal(all.start, '2027-06-01'); assert.equal(all.end, '2027-06-30');
    assert.equal(all.holidays[0].name, 'Ngày lễ công ty');
    assert.equal(all.items.length, 3); assert.ok(all.items.every((i) => i.type === 'sick'));
    // Staff: same department as the boss (type hidden), not the colleague outside it.
    const st = (await get(w.staff.token)).body;
    assert.deepEqual(st.items.map((i) => i.employeeName).sort(), ['Lê Nhân', 'Trần Sếp']);
    assert.equal(st.items.find((i) => i.employeeName === 'Trần Sếp').type, null);
    assert.equal(st.items.find((i) => i.employeeName === 'Lê Nhân').type, 'sick');
    assert.ok(!st.people.some((p) => p.name === 'Phạm Khác'));
    // Boss: sees the report's leave type.
    assert.equal((await get(w.boss.token)).body.items.find((i) => i.employeeName === 'Lê Nhân').type, 'sick');
    assert.equal((await call('/hr/calendar?month=2027-13', { token: w.o.token })).status, 422);
  });
});

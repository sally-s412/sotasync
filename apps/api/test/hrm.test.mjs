import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { call, dropDatabase, join, setupDatabase, startApi, stopApi, workspace } from './helpers.mjs';

before(async () => { await setupDatabase(); await startApi({ ALLOW_WORKSPACE_CREATION: 'true' }); });
after(async () => { await stopApi(); await dropDatabase(); });

async function hrWorkspace(name) {
  const o = await workspace(name);
  const m = await call(`/workspaces/${o.tenantId}/modules`, { method: 'PATCH', token: o.userToken, body: { modules: ['crm', 'hrm'] } });
  assert.equal(m.status, 200, JSON.stringify(m.body));
  const boss = await join(o, `${name}-boss`, 'sales');
  const staff = await join(o, `${name}-staff`, 'sales');
  const other = await join(o, `${name}-other`, 'viewer');
  const post = (path, body, token = o.token) => call(path, { method: 'POST', token, body });
  const dep = await post('/hr/departments', { name: 'Kinh doanh' });
  assert.equal(dep.status, 201, JSON.stringify(dep.body));
  const eBoss = (await post('/hr/employees', { fullName: 'Trần Sếp', memberId: boss.memberId, departmentId: dep.body.id, phone: '0903 000 111', annualLeaveDays: 12 })).body;
  const eStaff = (await post('/hr/employees', { fullName: 'Lê Nhân', memberId: staff.memberId, departmentId: dep.body.id, managerId: eBoss.id, annualLeaveDays: 3 })).body;
  const eOther = (await post('/hr/employees', { fullName: 'Phạm Khác', memberId: other.memberId })).body;
  return { o, boss, staff, other, dep: dep.body, eBoss, eStaff, eOther, post };
}

describe('HRM Lite', () => {
  test('module must be enabled; HR data is managed by owner/admin only', async () => {
    const o = await workspace('hr0');
    assert.equal((await call('/hr/me', { token: o.token })).body.code, 'MODULE_DISABLED');
    const w = await hrWorkspace('hr1');
    assert.equal((await w.post('/hr/employees', { fullName: 'X' }, w.staff.token)).status, 403);
    assert.equal((await w.post('/hr/departments', { name: 'Kinh doanh' })).body.code, 'DEPARTMENT_EXISTS');
    assert.equal((await w.post('/hr/employees', { fullName: 'Trùng', memberId: w.staff.memberId })).status, 422);
    // Directory: everyone sees names; phone and leave allowance only for HR managers and the person.
    const dir = await call('/hr/employees', { token: w.other.token });
    const boss = dir.body.items.find((e) => e.id === w.eBoss.id);
    assert.equal(boss.managerName, null); assert.equal(boss.phone, undefined);
    assert.equal(dir.body.items.find((e) => e.id === w.eOther.id).annualLeaveDays, 12);
    assert.equal(dir.body.items.find((e) => e.id === w.eStaff.id).managerName, 'Trần Sếp');
    const deps = await call('/hr/departments', { token: w.staff.token });
    assert.equal(deps.body.items[0].headcount, 2);
    // No management cycles.
    const cyc = await call(`/hr/employees/${w.eBoss.id}`, { method: 'PATCH', token: w.o.token, headers: { 'If-Match': `"${w.eBoss.version}"` }, body: { managerId: w.eStaff.id } });
    assert.equal(cyc.status, 422); assert.equal(cyc.body.errors[0].code, 'cycle');
    assert.equal((await call(`/hr/departments/${w.dep.id}`, { method: 'PATCH', token: w.o.token, body: { archived: true } })).body.code, 'DEPARTMENT_NOT_EMPTY');
  });

  test('check-in / check-out once a day; managers see reports, others only themselves; HR corrects with a reason', async () => {
    const w = await hrWorkspace('hr2');
    // Every member is an employee: the owner never added a profile for themself and can still check in.
    const ownerIn = await call('/hr/attendance:check-in', { method: 'POST', token: w.o.token, body: {} });
    assert.equal(ownerIn.status, 200, JSON.stringify(ownerIn.body));
    assert.equal((await w.post('/hr/attendance:check-out', {}, w.staff.token)).body.code, 'NOT_CHECKED_IN');
    const cin = await call('/hr/attendance:check-in', { method: 'POST', token: w.staff.token, body: {}, headers: { 'User-Agent': 'Mozilla/5.0 (iPhone)' } });
    assert.equal(cin.status, 200, JSON.stringify(cin.body));
    assert.equal(cin.body.checkInDevice, 'mobile'); assert.equal(cin.body.checkOutAt, null);
    assert.equal((await w.post('/hr/attendance:check-in', {}, w.staff.token)).body.code, 'ALREADY_CHECKED_IN');
    const cout = await w.post('/hr/attendance:check-out', { note: 'Gặp khách' }, w.staff.token);
    assert.equal(cout.status, 200); assert.ok(cout.body.workedMinutes >= 0); assert.equal(cout.body.note, 'Gặp khách');
    assert.equal((await w.post('/hr/attendance:check-out', {}, w.staff.token)).body.code, 'ALREADY_CHECKED_OUT');
    const me = await call('/hr/me', { token: w.staff.token });
    assert.equal(me.body.attendance.id, cin.body.id); assert.equal(me.body.employee.fullName, 'Lê Nhân'); assert.equal(me.body.canManage, false);
    assert.deepEqual(me.body.settings.workDays, [1, 2, 3, 4, 5]);
    assert.equal((await call('/hr/me', { token: w.boss.token })).body.reports, 1);
    await w.post('/hr/attendance:check-in', {}, w.other.token);
    const bossView = await call('/hr/attendance', { token: w.boss.token });
    assert.deepEqual(bossView.body.items.map((r) => r.employeeName), ['Lê Nhân']);
    assert.deepEqual((await call('/hr/attendance', { token: w.other.token })).body.items.map((r) => r.employeeName), ['Phạm Khác']);
    assert.equal((await call(`/hr/attendance?employeeId=${w.eStaff.id}`, { token: w.other.token })).status, 404);
    assert.equal((await call('/hr/attendance', { token: w.o.token })).body.items.length, 3);
    // Correction by HR: reason required, kept on the record.
    const r = cin.body.id;
    const v = cout.body.version;
    assert.equal((await call(`/hr/attendance/${r}`, { method: 'PATCH', token: w.staff.token, headers: { 'If-Match': `"${v}"` }, body: { checkInAt: '2026-01-01T01:00:00Z', reason: 'Quên chấm' } })).status, 403);
    assert.equal((await call(`/hr/attendance/${r}`, { method: 'PATCH', token: w.o.token, headers: { 'If-Match': `"${v}"` }, body: { checkInAt: '2026-01-01T01:00:00Z' } })).status, 422);
    const inAt = new Date(new Date(cout.body.checkOutAt).getTime() - 8 * 3600_000).toISOString();
    const adj = await call(`/hr/attendance/${r}`, { method: 'PATCH', token: w.o.token, headers: { 'If-Match': `"${v}"` }, body: { checkInAt: inAt, reason: 'Quên chấm công vào' } });
    assert.equal(adj.status, 200, JSON.stringify(adj.body));
    assert.equal(adj.body.adjusted, true); assert.equal(adj.body.adjustReason, 'Quên chấm công vào'); assert.equal(adj.body.workedMinutes, 480);
    const add = await w.post('/hr/attendance', { employeeId: w.eBoss.id, workDate: '2026-12-01', checkInAt: '2026-12-01T01:30:00Z', checkOutAt: '2026-12-01T10:30:00Z', reason: 'Đi công tác' });
    assert.equal(add.status, 201, JSON.stringify(add.body));
    assert.equal(add.body.lateMinutes, 0); assert.equal(add.body.earlyLeaveMinutes, 0); // 08:30–17:30 Asia/Ho_Chi_Minh
    const late = await w.post('/hr/attendance', { employeeId: w.eBoss.id, workDate: '2026-12-02', checkInAt: '2026-12-02T02:00:00Z', checkOutAt: '2026-12-02T09:30:00Z', reason: 'Bổ sung' });
    assert.equal(late.body.lateMinutes, 30); assert.equal(late.body.earlyLeaveMinutes, 60);
    assert.equal((await w.post('/hr/attendance', { employeeId: w.eBoss.id, workDate: '2026-12-01', checkInAt: '2026-12-01T01:30:00Z', reason: 'Lại' })).body.code, 'ATTENDANCE_EXISTS');
    const s = await call('/hr/settings', { method: 'PATCH', token: w.o.token, body: { workStart: '09:00', graceMinutes: 0 } });
    assert.equal(s.status, 200); assert.equal(s.body.workStart, '09:00');
    assert.equal((await call('/hr/settings', { method: 'PATCH', token: w.o.token, body: { workEnd: '08:00' } })).status, 422);
  });

  test('every member gets a profile automatically, a new member included; links cannot be moved', async () => {
    const o = await workspace('hr4');
    await call(`/workspaces/${o.tenantId}/modules`, { method: 'PATCH', token: o.userToken, body: { modules: ['hrm'] } });
    const a = await join(o, 'hr4-a', 'viewer');
    const me = await call('/hr/me', { token: a.token });
    assert.equal(me.status, 200); assert.ok(me.body.employee.fullName);
    assert.ok(me.body.employee.memberId === a.memberId);
    const leave = await call('/hr/leave-requests', { method: 'POST', token: a.token, body: { type: 'unpaid', startDate: '2027-05-03', endDate: '2027-05-03' } });
    assert.equal(leave.status, 201);
    const b = await join(o, 'hr4-b', 'sales');
    const dir = await call('/hr/employees', { token: o.token });
    assert.deepEqual(dir.body.items.map((e) => e.memberId).sort(), [o.memberId, a.memberId, b.memberId].sort());
    const ea = dir.body.items.find((e) => e.memberId === a.memberId);
    const move = await call(`/hr/employees/${ea.id}`, { method: 'PATCH', token: o.token, headers: { 'If-Match': `"${ea.version}"` }, body: { memberId: null } });
    assert.equal(move.status, 422); assert.equal(move.body.errors[0].code, 'linked');
    const left = await call(`/hr/employees/${ea.id}`, { method: 'PATCH', token: o.token, headers: { 'If-Match': `"${ea.version}"` }, body: { status: 'left' } });
    assert.equal(left.status, 200);
    assert.equal((await call('/hr/employees?status=all', { token: o.token })).body.items.length, 3);
    assert.equal((await call('/hr/attendance:check-in', { method: 'POST', token: a.token, body: {} })).body.code, 'NOT_AN_EMPLOYEE');
  });

  test('leave: working days only, balance, no overlap, manager decides, nobody decides their own', async () => {
    const w = await hrWorkspace('hr3');
    const ask = (body, who = w.staff) => w.post('/hr/leave-requests', body, who.token);
    assert.equal((await ask({ type: 'annual', startDate: '2027-03-06', endDate: '2027-03-07' })).body.errors[0].code, 'no_working_day');
    assert.equal((await ask({ type: 'annual', startDate: '2027-03-01', endDate: '2027-03-05' })).body.errors[0].code, 'balance'); // 5 > 3 days
    const a = await ask({ type: 'annual', startDate: '2027-03-01', endDate: '2027-03-03', reason: 'Về quê' });
    assert.equal(a.status, 201, JSON.stringify(a.body)); assert.equal(a.body.days, 3); assert.equal(a.body.status, 'pending');
    assert.equal((await ask({ type: 'sick', startDate: '2027-03-03', endDate: '2027-03-03' })).body.code, 'LEAVE_OVERLAP');
    assert.equal((await ask({ type: 'annual', startDate: '2027-03-08', endDate: '2027-03-08', halfDay: true })).body.errors[0].code, 'balance');
    const half = await ask({ type: 'sick', startDate: '2027-03-08', endDate: '2027-03-08', halfDay: true });
    assert.equal(half.body.days, 0.5);
    const bal = await call('/hr/me?year=2027', { token: w.staff.token });
    assert.deepEqual(bal.body.leave, { year: 2027, allowance: 3, used: 0, pending: 3, remaining: 0 });
    // Only the line manager or HR managers decide; never the requester; other members cannot even see it.
    assert.equal((await w.post(`/hr/leave-requests/${a.body.id}:approve`, {}, w.other.token)).status, 404);
    assert.equal((await w.post(`/hr/leave-requests/${a.body.id}:approve`, {}, w.staff.token)).status, 403);
    assert.equal((await w.post(`/hr/leave-requests/${a.body.id}:reject`, {}, w.boss.token)).status, 422);
    const team = await call('/hr/leave-requests?scope=team&status=pending', { token: w.boss.token });
    assert.equal(team.body.items.length, 2);
    const ok = await w.post(`/hr/leave-requests/${a.body.id}:approve`, { note: 'Đồng ý' }, w.boss.token);
    assert.equal(ok.status, 200); assert.equal(ok.body.status, 'approved'); assert.equal(ok.body.decidedBy, 'Trần Sếp');
    assert.equal((await w.post(`/hr/leave-requests/${a.body.id}:approve`, {}, w.boss.token)).body.code, 'LEAVE_NOT_PENDING');
    assert.equal((await w.post(`/hr/leave-requests/${half.body.id}:cancel`, {}, w.boss.token)).status, 403);
    assert.equal((await w.post(`/hr/leave-requests/${half.body.id}:cancel`, {}, w.staff.token)).body.status, 'cancelled');
    assert.deepEqual((await call('/hr/me?year=2027', { token: w.staff.token })).body.leave, { year: 2027, allowance: 3, used: 3, pending: 0, remaining: 0 });
    // The boss's own request goes to HR managers (owner), not to the boss.
    const b = await ask({ type: 'unpaid', startDate: '2027-04-01', endDate: '2027-04-01' }, w.boss);
    assert.equal((await w.post(`/hr/leave-requests/${b.body.id}:approve`, {}, w.boss.token)).status, 403);
    assert.equal((await call('/hr/leave-requests?scope=all', { token: w.boss.token })).status, 403);
    assert.equal((await call('/hr/leave-requests?scope=all', { token: w.o.token })).body.items.length, 3);
    assert.equal((await w.post(`/hr/leave-requests/${b.body.id}:reject`, { note: 'Trùng lịch dự án' })).body.status, 'rejected');
  });
});

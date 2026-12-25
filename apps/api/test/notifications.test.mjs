import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, beforeEach, describe, test } from 'node:test';
import { call, dropDatabase, join, setupDatabase, startApi, stopApi, workspace } from './helpers.mjs';
import { draft, step, team } from './erp-helpers.mjs';

// Local stand-in for the email provider (Resend-compatible). Never reaches the internet.
const sent = [];
const provider = createServer((req, res) => {
  let b = ''; req.on('data', (d) => (b += d)); req.on('end', () => {
    sent.push(JSON.parse(b || '{}'));
    res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ id: `prov_${sent.length}` }));
  });
});
const configure = () => Object.assign(process.env, { EMAIL_PROVIDER: 'resend', EMAIL_API_KEY: 'test-key-not-secret', EMAIL_FROM: 'SotaSync QA <noreply@qa.sotasync.test>', EMAIL_API_URL: `http://127.0.0.1:${provider.address().port}/emails`, APP_URL: 'https://app.example' });
const unconfigure = () => { for (const k of ['EMAIL_PROVIDER', 'EMAIL_API_KEY', 'EMAIL_FROM', 'EMAIL_API_URL', 'APP_URL']) delete process.env[k]; };

before(async () => { await new Promise((r) => provider.listen(0, '127.0.0.1', r)); await setupDatabase(); await startApi({ ALLOW_WORKSPACE_CREATION: 'true' }); });
after(async () => { await stopApi(); await dropDatabase(); provider.close(); unconfigure(); });
beforeEach(() => { sent.length = 0; unconfigure(); });
const to = (m) => { const a = Array.isArray(m.to) ? m.to[0] : m.to; return (a.match(/<([^>]+)>/)?.[1] ?? a).toLowerCase(); };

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

  test('emails: manager on a new leave request, requester on the decision; a member can turn email off', async () => {
    configure();
    const o = await workspace('nt2');
    await call(`/workspaces/${o.tenantId}/modules`, { method: 'PATCH', token: o.userToken, body: { modules: ['hrm'] } });
    const boss = await join(o, 'nt2-boss', 'sales');
    const staff = await join(o, 'nt2-staff', 'sales');
    const dir = (await call('/hr/employees', { token: o.token })).body.items;
    const eb = dir.find((e) => e.memberId === boss.memberId), es = dir.find((e) => e.memberId === staff.memberId);
    await call(`/hr/employees/${es.id}`, { method: 'PATCH', token: o.token, headers: { 'If-Match': `"${es.version}"` }, body: { managerId: eb.id } });
    const bossEmail = (await call('/me', { token: boss.token })).body.email ?? (await call('/workspaces', { token: boss.token })).body.user.email;
    const staffEmail = (await call('/workspaces', { token: staff.token })).body.user.email;

    const lr = await call('/hr/leave-requests', { method: 'POST', token: staff.token, body: { type: 'unpaid', startDate: '2030-03-04', endDate: '2030-03-05', reason: 'Việc riêng tư' } });
    assert.equal(lr.status, 201);
    assert.equal(sent.length, 1, 'only the line manager is emailed');
    assert.equal(to(sent[0]), bossEmail.toLowerCase());
    assert.match(sent[0].subject, /^Đơn nghỉ cần duyệt/);
    assert.match(sent[0].text, /https:\/\/app\.example\/app\/approvals/);
    assert.ok(!sent[0].text.includes('Việc riêng tư'), 'the leave reason stays in the app');

    // The requester turns email off: the decision is still in the bell, but no email.
    const n = (await call('/notifications', { token: staff.token })).body;
    assert.deepEqual(n.email, { enabled: true, configured: true });
    const off = await call('/notifications/settings', { method: 'PATCH', token: staff.token, body: { email: false } });
    assert.equal(off.status, 200); assert.equal(off.body.email.enabled, false);
    sent.length = 0;
    assert.equal((await call(`/hr/leave-requests/${lr.body.id}:approve`, { method: 'POST', token: boss.token, body: {} })).status, 200);
    assert.equal(sent.length, 0);
    assert.equal((await call('/notifications', { token: staff.token })).body.unread, 1);

    // Back on: a rejection is emailed to the requester.
    await call('/notifications/settings', { method: 'PATCH', token: staff.token, body: { email: true } });
    const lr2 = await call('/hr/leave-requests', { method: 'POST', token: staff.token, body: { type: 'unpaid', startDate: '2030-04-01', endDate: '2030-04-01' } });
    sent.length = 0;
    await call(`/hr/leave-requests/${lr2.body.id}:reject`, { method: 'POST', token: boss.token, body: { note: 'Trùng lịch' } });
    assert.equal(sent.length, 1);
    assert.equal(to(sent[0]), staffEmail.toLowerCase());
    assert.equal(sent[0].subject, 'Đơn nghỉ bị từ chối');
    assert.equal((await call('/notifications/settings', { method: 'PATCH', token: staff.token, body: {} })).status, 422);
  });

  test('without an email provider, notifications still work and emails wait in the outbox', async () => {
    const o = await workspace('nt3');
    await call(`/workspaces/${o.tenantId}/modules`, { method: 'PATCH', token: o.userToken, body: { modules: ['hrm'] } });
    const staff = await join(o, 'nt3-staff', 'sales');
    assert.equal((await call('/hr/leave-requests', { method: 'POST', token: staff.token, body: { type: 'unpaid', startDate: '2030-05-06', endDate: '2030-05-06' } })).status, 201);
    assert.equal(sent.length, 0);
    assert.deepEqual((await call('/notifications', { token: o.token })).body.email, { enabled: true, configured: false });
    assert.equal((await call('/notifications', { token: o.token })).body.groups.find((g) => g.key === 'leave').future, 1);
  });

  test('emails: approvers (not the owner) when a quotation is submitted, the owner when it is decided', async () => {
    configure();
    const t = await team('nt4');
    const emailOf = async (m) => (await call('/workspaces', { token: m.token })).body.user.email.toLowerCase();
    const [ownerMail, approverMail, salesMail] = await Promise.all([emailOf(t.owner), emailOf(t.approver), emailOf(t.sales)]);
    let q = await draft(t);
    sent.length = 0;
    q = await step(t.sales.token, q, 'submit');
    assert.deepEqual(sent.map(to).sort(), [ownerMail, approverMail].sort(), 'owner and approver roles, never the submitter');
    assert.equal(sent[0].subject, `Báo giá cần duyệt: ${q.number}`);
    assert.match(sent[0].text, new RegExp(`/app/sales/quotations/${q.id}`));
    sent.length = 0;
    q = await step(t.approver.token, q, 'request-changes', { reason: 'Giảm chiết khấu' });
    assert.deepEqual(sent.map(to), [salesMail]);
    assert.equal(sent[0].subject, `Báo giá cần sửa: ${q.number}`);
    assert.ok(!sent[0].text.includes('Giảm chiết khấu'));
    q = await step(t.sales.token, q, 'submit');
    sent.length = 0;
    await step(t.approver.token, q, 'approve', { note: 'OK' });
    assert.deepEqual(sent.map(to), [salesMail]);
  });
});

import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { appUrl, call, dropDatabase, join, key, setupDatabase, sql, startApi, stopApi } from './helpers.mjs';
import { H, team, withOrder } from './erp-helpers.mjs';

before(async () => { await setupDatabase(); await startApi({ ALLOW_WORKSPACE_CREATION: 'true' }); });
after(async () => { await stopApi(); await dropDatabase(); });
const K = () => ({ 'Idempotency-Key': key() });
async function careTeam(name) {
  const t = await team(name);
  const m = await call(`/workspaces/${t.owner.tenantId}/modules`, { method: 'PATCH', token: t.owner.token, body: { modules: ['crm', 'sales', 'care'] } });
  assert.equal(m.status, 200, JSON.stringify(m.body));
  t.agent = await join(t.owner, `${name}-agent`, 'support');
  return t;
}
const ticket = (t, body = {}) => call('/tickets', { method: 'POST', token: t.agent.token, headers: K(), body: { customerId: t.customerId, subject: 'Không đăng nhập được', description: 'Người dùng báo lỗi 500 khi đăng nhập', channel: 'email', ...body } });
const act = (token, x, verb, body) => call(`/tickets/${x.id}:${verb}`, { method: 'POST', token, headers: H(x.version), body });

describe('care tickets', () => {
  test('create with SLA due times from the default policy; numbering; sellers read but cannot work tickets', async () => {
    const t = await careTeam('care1');
    const r = await ticket(t, { priority: 'P1' });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.match(r.body.number, /^TK-\d{4}-0001$/);
    assert.equal(r.body.status, 'open');
    const fr = Date.parse(r.body.sla.firstResponseDue) - Date.parse(r.body.audit.createdAt);
    assert.equal(fr, 60 * 60000);
    assert.equal(r.body.sla.firstResponseBreached, false);
    assert.equal((await call('/tickets', { token: t.sales.token })).body.items.length, 1);
    assert.equal((await ticket({ ...t, agent: t.sales })).status, 403);
    assert.equal((await call(`/tickets/${r.body.id}`, { token: t.viewer.token })).body.events[0].kind, 'created');
  });
  test('public reply stops first-response clock; waiting pauses and resume extends due; resolve needs a note; reopen; close is final', async () => {
    const t = await careTeam('care2');
    let x = (await ticket(t)).body;
    x = (await act(t.agent.token, x, 'note', { body: 'Kiểm tra log' })).body;
    assert.equal(x.sla.firstRespondedAt, null);
    const rep = await act(t.agent.token, x, 'reply', { body: 'Chúng tôi đang kiểm tra' });
    assert.equal(rep.status, 200, JSON.stringify(rep.body)); x = rep.body;
    assert.ok(x.sla.firstRespondedAt); assert.equal(x.status, 'in_progress');
    x = (await act(t.agent.token, x, 'transition', { status: 'waiting_customer' })).body;
    assert.equal(x.sla.paused, true);
    const due = Date.parse(x.sla.resolutionDue);
    await new Promise((r) => setTimeout(r, 1100));
    x = (await act(t.agent.token, x, 'transition', { status: 'in_progress' })).body;
    assert.ok(Date.parse(x.sla.resolutionDue) - due >= 1000, 'due time moved by the paused time');
    const noNote = await act(t.agent.token, x, 'transition', { status: 'resolved' });
    assert.equal(noNote.status, 422);
    x = (await act(t.agent.token, x, 'transition', { status: 'resolved', resolution: 'Đặt lại mật khẩu cho người dùng' })).body;
    assert.equal(x.status, 'resolved'); assert.deepEqual(x.allowedActions, ['closed', 'open']);
    const late = await act(t.agent.token, x, 'reply', { body: 'x' });
    assert.equal(late.body.code, 'TICKET_NOT_ACTIVE');
    x = (await act(t.agent.token, x, 'transition', { status: 'open' })).body;
    assert.equal(x.reopenCount, 1);
    x = (await act(t.agent.token, x, 'transition', { status: 'resolved', resolution: 'Đã xử lý lại' })).body;
    x = (await act(t.agent.token, x, 'transition', { status: 'closed' })).body;
    const after = await act(t.agent.token, x, 'transition', { status: 'open' });
    assert.equal(after.status, 409); assert.equal(after.body.code, 'TICKET_CLOSED');
    const d = await call(`/tickets/${x.id}`, { token: t.agent.token });
    assert.deepEqual(d.body.events.map((e) => e.kind), ['created', 'note', 'reply', 'status', 'status', 'status', 'status', 'status', 'status']);
    assert.equal(d.body.events.find((e) => e.kind === 'note').public, false);
  });
  test('assign, reprioritise, breached view, stale version, invalid transition', async () => {
    const t = await careTeam('care3');
    let x = (await ticket(t, { priority: 'P4' })).body;
    x = (await act(t.agent.token, x, 'assign', { assigneeId: t.agent.memberId })).body;
    assert.equal(x.assignee.id, t.agent.memberId);
    assert.equal((await call('/tickets?view=mine', { token: t.agent.token })).body.items.length, 1);
    x = (await act(t.agent.token, x, 'reprioritize', { priority: 'P1' })).body;
    assert.equal(Date.parse(x.sla.firstResponseDue) - Date.parse(x.audit.createdAt), 60 * 60000);
    assert.equal((await act(t.agent.token, { ...x, version: x.version - 1 }, 'note', { body: 'x' })).status, 412);
    assert.equal((await act(t.agent.token, x, 'transition', { status: 'closed' })).body.code, 'TICKET_TRANSITION_INVALID');
    assert.equal((await call('/tickets?view=breached', { token: t.agent.token })).body.items.length, 0);
  });
  test('SLA policy: owners change targets with If-Match; support cannot; module off hides care', async () => {
    const t = await careTeam('care4');
    const p = (await call('/care/sla-policy', { token: t.agent.token })).body;
    assert.equal(p.isDefault, true); assert.equal(p.targets.P3.firstResponseMin, 480);
    const targets = { ...p.targets, P3: { firstResponseMin: 120, resolutionMin: 60 } };
    assert.equal((await call('/care/sla-policy', { method: 'PATCH', token: t.owner.token, headers: H(0), body: { targets } })).body.errors[0].code, 'order');
    targets.P3 = { firstResponseMin: 120, resolutionMin: 2880 };
    assert.equal((await call('/care/sla-policy', { method: 'PATCH', token: t.agent.token, headers: H(0), body: { targets } })).status, 403);
    const ok = await call('/care/sla-policy', { method: 'PATCH', token: t.owner.token, headers: H(0), body: { targets } });
    assert.equal(ok.status, 200, JSON.stringify(ok.body)); assert.equal(ok.body.version, 1);
    assert.equal((await call('/care/sla-policy', { method: 'PATCH', token: t.owner.token, headers: H(0), body: { targets } })).status, 412);
    const x = (await ticket(t)).body;
    assert.equal(Date.parse(x.sla.firstResponseDue) - Date.parse(x.audit.createdAt), 120 * 60000);
    await call(`/workspaces/${t.owner.tenantId}/modules`, { method: 'PATCH', token: t.owner.token, body: { modules: ['crm', 'sales'] } });
    assert.equal((await call('/tickets', { token: t.agent.token })).status, 403);
  });
  test('isolation and insert-only event log', async () => {
    const a = await careTeam('care-iso-a'); const b = await careTeam('care-iso-b');
    const x = (await ticket(a)).body;
    assert.equal((await call(`/tickets/${x.id}`, { token: b.agent.token })).status, 404);
    assert.equal((await ticket(b, { customerId: a.customerId })).status, 422);
    await assert.rejects(sql(appUrl, 'UPDATE "TicketEvent" SET body = $1', ['x']), /permission denied/);
    await assert.rejects(sql(appUrl, 'DELETE FROM "Ticket"'), /permission denied/);
  });
});

describe('dashboard', () => {
  test('figures come from the records; sections follow permissions and modules', async () => {
    const t = await withOrder('dash');
    await call('/opportunities', { method: 'POST', token: t.sales.token, headers: K(), body: { customerId: t.customerId, title: 'Mở rộng', amount: 50000000 } });
    const inv = await call('/invoices', { method: 'POST', token: t.finance.token, headers: K(), body: { salesOrderId: t.order.id, description: 'Đợt 1', amount: { amount: 100000000, currency: 'VND' }, issueDate: new Date().toISOString().slice(0, 10), dueDate: new Date(Date.now() + 864e5 * 10).toISOString().slice(0, 10) } });
    assert.equal(inv.status, 201, JSON.stringify(inv.body));
    const pay = await call(`/invoices/${inv.body.id}/payments`, { method: 'POST', token: t.finance.token, headers: K(), body: { amount: { amount: 40000000, currency: 'VND' }, receivedOn: new Date().toISOString().slice(0, 10), method: 'bank_transfer' } });
    assert.equal(pay.status, 201, JSON.stringify(pay.body));
    const d = (await call('/dashboard', { token: t.owner.token })).body;
    assert.equal(d.sales.openPipeline.amount, 50000000);
    assert.equal(d.receivables.outstanding, 60000000);
    assert.equal(d.receivables.collectedThisMonth, 40000000);
    assert.equal(d.receivables.collectedByMonth.length, 6);
    assert.equal(d.quotations.acceptedThisMonth.count, 1);
    assert.equal(d.care, null, 'care module off');
    const viewerRole = (await call('/dashboard', { token: t.viewer.token })).body;
    assert.ok(viewerRole.receivables, 'viewer has invoice:read by role template');
    await call(`/workspaces/${t.owner.tenantId}/modules`, { method: 'PATCH', token: t.owner.token, body: { modules: ['crm'] } });
    const crmOnly = (await call('/dashboard', { token: t.owner.token })).body;
    assert.equal(crmOnly.receivables, null); assert.equal(crmOnly.quotations, null); assert.ok(crmOnly.sales);
  });
});

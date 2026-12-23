import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, beforeEach, describe, test } from 'node:test';
import { appUrl, call, dropDatabase, join, key, ownerUrl, setupDatabase, sql, startApi, stopApi } from './helpers.mjs';
import { H, team } from './erp-helpers.mjs';

// Local stand-in for the provider's HTTPS API (Resend-compatible shape). Never reaches the internet.
const sent = []; let mode = 'ok';
const provider = createServer((req, res) => {
  let b = ''; req.on('data', (d) => (b += d)); req.on('end', () => {
    const body = JSON.parse(b || '{}');
    sent.push({ auth: req.headers.authorization, idem: req.headers['idempotency-key'], body });
    const [status, out] = mode === 'ok' ? [200, { id: `prov_${sent.length}` }] : mode === 'down' ? [503, { name: 'service_unavailable', message: 'down' }] : [422, { name: 'validation_error', message: 'bad from' }];
    res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(out));
  });
});
const K = () => ({ 'Idempotency-Key': key() });
const configure = () => Object.assign(process.env, { EMAIL_PROVIDER: 'resend', EMAIL_API_KEY: 'test-key-not-secret', EMAIL_FROM: 'SotaSync QA <noreply@qa.sotasync.test>', EMAIL_API_URL: `http://127.0.0.1:${provider.address().port}/emails` });
const unconfigure = () => { for (const k of ['EMAIL_PROVIDER', 'EMAIL_API_KEY', 'EMAIL_FROM', 'EMAIL_API_URL', 'EMAIL_ALLOWED_DOMAINS']) delete process.env[k]; };
const mail = (t, body = {}) => call('/emails', { method: 'POST', token: t.sales.token, headers: K(), body: { to: 'Mua.Hang@Khach.example', toName: 'Trần Mua', subject: 'Báo giá triển khai', body: 'Kính gửi anh chị, ...', entity: { type: 'customer', id: t.customerId }, ...body } });

before(async () => { await new Promise((r) => provider.listen(0, '127.0.0.1', r)); await setupDatabase(); await startApi({ ALLOW_WORKSPACE_CREATION: 'true', CRON_SECRET: 'cron-test-secret' }); });
after(async () => { await stopApi(); await dropDatabase(); provider.close(); unconfigure(); });
beforeEach(() => { sent.length = 0; mode = 'ok'; unconfigure(); });

describe('email outbox', () => {
  test('without a provider the message stays queued and nothing is sent', async () => {
    const t = await team('em1');
    assert.equal((await call('/email/settings', { token: t.viewer.token })).body.configured, false);
    const r = await mail(t);
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.status, 'queued'); assert.equal(r.body.to.address, 'mua.hang@khach.example');
    assert.equal(r.body.sentAt, null); assert.equal(sent.length, 0);
    assert.equal((await call('/internal/cron/email', { headers: { Authorization: 'Bearer cron-test-secret' } })).body.not_configured >= 1, true);
    assert.equal((await call(`/emails/${r.body.id}`, { token: t.sales.token })).body.status, 'queued');
  });
  test('with a provider: accepted message is sent with the provider id; key and idempotency header used', async () => {
    const t = await team('em2'); configure();
    const r = await mail(t);
    assert.equal(r.body.status, 'sent', JSON.stringify(r.body));
    assert.match(r.body.providerMessageId, /^prov_/); assert.ok(r.body.sentAt);
    assert.equal(sent.length, 1); assert.equal(sent[0].auth, 'Bearer test-key-not-secret'); assert.equal(sent[0].idem, r.body.id);
    assert.deepEqual(sent[0].body.to, ['Trần Mua <mua.hang@khach.example>']);
    const s = (await call('/email/settings', { token: t.sales.token })).body;
    assert.equal(s.configured, true); assert.ok(!JSON.stringify(s).includes('test-key'), 'settings leak the key');
  });
  test('provider outage: retry with backoff, then sent by the dispatcher; permanent error fails; manual retry', async () => {
    const t = await team('em3'); configure(); mode = 'down';
    const r = await mail(t);
    assert.equal(r.body.status, 'queued'); assert.equal(r.body.attempts, 1); assert.match(r.body.lastError, /HTTP 503/);
    assert.ok(Date.parse(r.body.nextAttemptAt) > Date.now() + 30_000);
    assert.equal((await call('/internal/cron/email', { headers: { Authorization: 'Bearer wrong' } })).status, 401);
    mode = 'ok';
    await sql(ownerUrl, `UPDATE "EmailMessage" SET "nextAttemptAt" = now() - interval '1 second' WHERE id = $1`, [r.body.id]);
    await sql(ownerUrl, `UPDATE "EmailDispatch" SET "dueAt" = now() - interval '1 second' WHERE "messageId" = $1`, [r.body.id]);
    const cron = await call('/internal/cron/email', { headers: { Authorization: 'Bearer cron-test-secret' } });
    assert.ok(cron.body.sent >= 1, JSON.stringify(cron.body));
    assert.equal((await call(`/emails/${r.body.id}`, { token: t.sales.token })).body.status, 'sent');
    assert.equal((await call(`/emails/${r.body.id}`, { token: t.sales.token })).body.attempts, 2);
    mode = 'reject';
    const f = await mail(t, { subject: 'Thư lỗi' });
    assert.equal(f.body.status, 'failed'); assert.match(f.body.lastError, /422/);
    assert.equal((await call(`/emails/${r.body.id}:retry`, { method: 'POST', token: t.sales.token })).body.code, 'EMAIL_NOT_FAILED');
    mode = 'ok';
    const again = await call(`/emails/${f.body.id}:retry`, { method: 'POST', token: t.sales.token });
    assert.equal(again.status, 200); assert.equal(again.body.status, 'sent');
  });
  test('suppression list blocks sending, withholds queued mail, lift keeps history; Staging allowlist blocks other domains', async () => {
    const t = await team('em4');
    const q = await mail(t, { to: 'stop@khach.example' });
    assert.equal(q.body.status, 'queued');
    assert.equal((await call('/email/suppressions', { method: 'POST', token: t.sales.token, body: { address: 'stop@khach.example', reason: 'unsubscribe' } })).status, 403);
    const s = await call('/email/suppressions', { method: 'POST', token: t.owner.token, body: { address: 'STOP@khach.example', reason: 'unsubscribe', note: 'Khách yêu cầu' } });
    assert.equal(s.status, 201, JSON.stringify(s.body));
    assert.equal((await call(`/emails/${q.body.id}`, { token: t.sales.token })).body.status, 'suppressed');
    configure();
    assert.equal((await mail(t, { to: 'stop@khach.example' })).body.status, 'suppressed');
    assert.equal(sent.length, 0);
    assert.equal((await call('/email/suppressions', { method: 'POST', token: t.owner.token, body: { address: 'stop@khach.example', reason: 'manual' } })).body.errors[0].code, 'EMAIL_ALREADY_SUPPRESSED');
    const lift = await call(`/email/suppressions/${s.body.id}:lift`, { method: 'POST', token: t.owner.token, body: { reason: 'Khách đăng ký lại' } });
    assert.equal(lift.body.active, false);
    assert.equal((await mail(t, { to: 'stop@khach.example' })).body.status, 'sent');
    assert.equal((await call('/email/suppressions', { token: t.viewer.token })).body.items.length, 1);
    process.env.EMAIL_ALLOWED_DOMAINS = 'qa.sotasync.test';
    assert.equal((await mail(t)).body.status, 'blocked');
    assert.equal((await mail(t, { to: 'x@qa.sotasync.test' })).body.status, 'sent');
  });
  test('validation, permissions, related record must be readable and in this workspace; ticket reply can email the contact', async () => {
    const t = await team('em5'); const other = await team('em5b'); configure();
    assert.equal((await mail({ ...t, sales: t.viewer })).status, 403);
    const bad = await mail(t, { to: 'not-an-email', subject: 'a\nb' });
    assert.deepEqual(bad.body.errors.map((e) => e.field).sort(), ['subject', 'to']);
    assert.equal((await mail(t, { entity: { type: 'customer', id: other.customerId } })).body.errors[0].field, 'entity.id');
    await call(`/workspaces/${t.owner.tenantId}/modules`, { method: 'PATCH', token: t.owner.token, body: { modules: ['crm', 'sales', 'care'] } });
    const agent = await join(t.owner, 'em5-agent', 'support');
    await call(`/customers/${t.customerId}`, { method: 'PATCH', token: t.sales.token, headers: H(1), body: { primaryContact: { fullName: 'Lê Hà', email: 'ha@khach.example' } } });
    const tk = (await call('/tickets', { method: 'POST', token: agent.token, headers: K(), body: { customerId: t.customerId, subject: 'Lỗi đăng nhập', description: 'Không vào được', channel: 'email' } })).body;
    const rep = await call(`/tickets/${tk.id}:reply`, { method: 'POST', token: agent.token, headers: H(tk.version), body: { body: 'Đã đặt lại mật khẩu', email: true } });
    assert.equal(rep.status, 200, JSON.stringify(rep.body));
    assert.equal(sent.at(-1).body.subject, `[${tk.number}] Lỗi đăng nhập`);
    const list = (await call(`/emails?entityType=ticket&entityId=${tk.id}`, { token: agent.token })).body.items;
    assert.equal(list.length, 1); assert.equal(list[0].status, 'sent');
    assert.equal((await call(`/emails/${list[0].id}`, { token: other.sales.token })).status, 404);
    await assert.rejects(sql(appUrl, 'DELETE FROM "EmailMessage"'), /permission denied/);
  });
});

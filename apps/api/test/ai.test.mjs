import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { createServer } from 'node:http';
import { after, before, describe, test } from 'node:test';
import { appUrl, call, ownerUrl, dropDatabase, key, setupDatabase, sql, startApi, stopApi } from './helpers.mjs';
import { H, team } from './erp-helpers.mjs';

// Protocol stand-in for the AI service (Tùng's side): accepts runs and remembers what it was given. No AI logic.
const runs = []; let accept = true;
const ai = createServer((req, res) => {
  let b = ''; req.on('data', (d) => (b += d)); req.on('end', () => {
    if (req.url === '/v1/runs' && req.method === 'POST') {
      runs.push({ auth: req.headers.authorization, body: JSON.parse(b) });
      res.writeHead(accept ? 202 : 500, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(accept ? { externalRunId: `ext_${runs.length}` } : {}));
    } else { res.writeHead(200); res.end('{}'); }
  });
});
const ENV = { AI_SERVICE_KEY: 'svc-key-test', AI_TOOLS_TOKEN: 'tools-token-test', AI_CALLBACK_SECRET: 'cb-secret-test', AI_DELEGATION_SECRET: 'deleg-secret-test' };
const connect = () => Object.assign(process.env, ENV, { AI_SERVICE_URL: `http://127.0.0.1:${ai.address().port}` });
const disconnect = () => { for (const k of [...Object.keys(ENV), 'AI_SERVICE_URL']) delete process.env[k]; };
const K = () => ({ 'Idempotency-Key': key() });
const sign = (raw, secret = ENV.AI_CALLBACK_SECRET, ts = Math.floor(Date.now() / 1000)) => `t=${ts},v1=${createHmac('sha256', secret).update(`${ts}.${raw}`).digest('hex')}`;
const callback = (body, sig) => call('/ai/callbacks/runs', { method: 'POST', body, headers: { 'X-SotaSync-Signature': sig ?? sign(JSON.stringify(body)) } });
const tool = (name, deleg, args, token = ENV.AI_TOOLS_TOKEN) => call(`/ai/tools/${name}`, { method: 'POST', body: { args }, headers: { Authorization: `Bearer ${token}`, 'X-Delegation': deleg } });
const enable = async (t, on = true) => {
  const s = (await call('/ai/settings', { token: t.owner.token })).body;
  return call('/ai/settings', { method: 'PATCH', token: t.owner.token, headers: H(s.version), body: { enabled: on } });
};
const start = (t, who = t.sales, body = {}) => call('/ai/runs', { method: 'POST', token: who.token, headers: K(), body: { capability: 'summary', subject: { type: 'customer', id: t.customerId }, ...body } });

before(async () => { await new Promise((r) => ai.listen(0, '127.0.0.1', r)); await setupDatabase(); await startApi({ ALLOW_WORKSPACE_CREATION: 'true' }); });
after(async () => { await stopApi(); await dropDatabase(); ai.close(); disconnect(); });

describe('AI integration (platform side)', () => {
  test('not connected: settings say so and starting a run is 503 AI_NOT_CONFIGURED; viewers cannot use AI', async () => {
    disconnect();
    const t = await team('ai1');
    const s = (await call('/ai/settings', { token: t.viewer.token })).body;
    assert.equal(s.connected, false); assert.equal(s.enabled, false);
    const r = await start(t);
    assert.equal(r.status, 503); assert.equal(r.body.code, 'AI_NOT_CONFIGURED');
    assert.equal((await start(t, t.viewer)).status, 403);
    assert.equal(runs.length, 0);
  });
  test('connected: kill switch, run start with delegation, callback (signed, idempotent, ordered), quota', async () => {
    connect();
    const t = await team('ai2');
    assert.equal((await start(t)).body.code, 'AI_DISABLED');
    assert.equal((await call('/ai/settings', { method: 'PATCH', token: t.sales.token, headers: H(0), body: { enabled: true } })).status, 403);
    const en = await enable(t);
    assert.equal(en.status, 200, JSON.stringify(en.body)); assert.equal(en.body.enabled, true);
    const r = await start(t, t.sales, { instructions: 'Ngắn gọn' });
    assert.equal(r.status, 201, JSON.stringify(r.body)); assert.equal(r.body.status, 'queued');
    const sent = runs.at(-1);
    assert.equal(sent.auth, 'Bearer svc-key-test');
    assert.equal(sent.body.runId, r.body.id); assert.equal(sent.body.capability, 'summary');
    assert.match(sent.body.callbackUrl, /\/api\/v1\/ai\/callbacks\/runs$/);
    assert.ok(sent.body.delegation.token.includes('.')); assert.ok(!JSON.stringify(sent.body).includes('svc-key-test'.slice(0, 0) + 'deleg-secret'));
    const base = { runId: r.body.id, externalRunId: 'ext_' + runs.length };
    assert.equal((await callback({ ...base, seq: 1, status: 'running' }, sign('tampered'))).status, 401);
    assert.equal((await callback({ ...base, seq: 1, status: 'running' }, sign(JSON.stringify({ ...base, seq: 1, status: 'running' }), 'cb-secret-test', Math.floor(Date.now() / 1000) - 600))).status, 401);
    assert.equal((await callback({ ...base, seq: 1, status: 'running' })).body.result, 'applied');
    assert.equal((await callback({ ...base, seq: 1, status: 'running' })).body.result, 'duplicate');
    const done = await callback({ ...base, seq: 3, status: 'succeeded', output: { text: 'Khách hàng đang ở giai đoạn đề xuất.' }, usage: { model: 'reported-by-ai-service', inputTokens: 120, outputTokens: 40, latencyMs: 900 } });
    assert.equal(done.body.result, 'applied');
    assert.equal((await callback({ ...base, seq: 2, status: 'running' })).body.result, 'stale');
    const got = (await call(`/ai/runs/${r.body.id}`, { token: t.sales.token })).body;
    assert.equal(got.status, 'succeeded'); assert.equal(got.output.text, 'Khách hàng đang ở giai đoạn đề xuất.'); assert.equal(got.usage.inputTokens, 120);
    assert.equal((await call(`/ai/runs/${r.body.id}`, { token: t.approver.token })).status, 404, 'another member reads my run');
    assert.equal((await call(`/ai/runs/${r.body.id}`, { token: t.owner.token })).status, 200, 'admin oversight');
    const s = (await call('/ai/settings', { token: t.owner.token })).body;
    await call('/ai/settings', { method: 'PATCH', token: t.owner.token, headers: H(s.version), body: { dailyRunLimit: 1 } });
    assert.equal((await start(t)).body.code, 'AI_QUOTA_EXCEEDED');
    accept = false;
    await call('/ai/settings', { method: 'PATCH', token: t.owner.token, headers: H(s.version + 1), body: { dailyRunLimit: 50 } });
    const bad = await start(t);
    assert.equal(bad.body.status, 'failed'); assert.match(bad.body.error, /HTTP 500/);
    accept = true;
  });
  test('tools: service token + delegation required; permissions of the delegated user apply live; calls are recorded', async () => {
    connect();
    const t = await team('ai3'); await enable(t);
    const r = await start(t, t.sales); const deleg = runs.at(-1).body.delegation.token;
    assert.equal((await tool('crm.get_account_overview', deleg, { customerId: t.customerId }, 'wrong')).status, 401);
    assert.equal((await tool('crm.get_account_overview', 'forged.token', { customerId: t.customerId })).status, 401);
    const ov = await tool('crm.get_account_overview', deleg, { customerId: t.customerId });
    assert.equal(ov.status, 200, JSON.stringify(ov.body)); assert.equal(ov.body.result.customer.name, 'Trường Đại học QA');
    assert.ok(!JSON.stringify(ov.body).includes('@'), 'contact details leaked to AI');
    assert.equal((await tool('crm.search', deleg, { query: 'QA' })).body.result.customers.length, 1);
    const other = await team('ai3b');
    assert.equal((await tool('crm.get_account_overview', deleg, { customerId: other.customerId })).status, 404, 'cross-workspace read');
    assert.equal((await tool('finance.get_receivables', deleg, {})).status, 200);
    // Approver has no email:send → request_send denied. Run as the approver.
    const ra = await start(t, t.approver); const dA = runs.at(-1).body.delegation.token;
    assert.equal((await tool('mail.request_send', dA, { customerId: t.customerId, subject: 'x', body: 'y' })).status, 403);
    // Removing the member takes effect on the very next tool call.
    await sql(ownerUrl, `UPDATE "Membership" SET active = false WHERE id = $1`, [t.approver.memberId]);
    assert.equal((await tool('crm.search', dA, { query: 'QA' })).status, 403);
    const calls = (await call(`/ai/runs/${r.body.id}`, { token: t.sales.token })).body.toolCalls ?? [];
    assert.ok(calls.some((c) => c.tool === 'crm.get_account_overview' && c.decision === 'allowed'));
    const deniedA = (await call(`/ai/runs/${ra.body.id}`, { token: t.owner.token })).body.toolCalls;
    assert.equal(deniedA[0].decision, 'denied');
    await callback({ runId: r.body.id, externalRunId: r.body.id && `ext_${runs.findIndex((x) => x.body.runId === r.body.id) + 1}`, seq: 1, status: 'succeeded', output: {} });
    assert.equal((await tool('crm.search', deleg, { query: 'QA' })).body.code, 'AI_RUN_CLOSED');
  });
  test('mail.request_send creates a pending approval; only the assignee decides; approve sends via the outbox; reject needs a reason', async () => {
    connect();
    const t = await team('ai4'); await enable(t);
    await call(`/customers/${t.customerId}`, { method: 'PATCH', token: t.sales.token, headers: H(1), body: { primaryContact: { fullName: 'Ngô Minh', email: 'minh@khach.example' } } });
    await start(t, t.sales); const deleg = runs.at(-1).body.delegation.token;
    const draft = await tool('mail.create_draft', deleg, { subject: 'Cảm ơn', body: 'Nội dung nháp' });
    assert.equal(draft.body.result.sent, false);
    const req1 = await tool('mail.request_send', deleg, { customerId: t.customerId, subject: 'Lịch hẹn demo', body: 'Kính gửi anh Minh...' });
    assert.equal(req1.status, 200, JSON.stringify(req1.body)); assert.equal(req1.body.result.status, 'pending');
    assert.ok(!JSON.stringify(req1.body).includes('minh@'), 'address returned to AI');
    const req2 = await tool('mail.request_send', deleg, { customerId: t.customerId, subject: 'Thư thứ hai', body: 'Không gửi' });
    const list = (await call('/ai/approvals?status=pending', { token: t.sales.token })).body.items;
    assert.equal(list.length, 2);
    assert.equal((await call('/ai/approvals?status=pending', { token: t.approver.token })).body.items.length, 0);
    const a1 = list.find((a) => a.id === req1.body.result.approvalId);
    assert.equal((await call(`/ai/approvals/${a1.id}:approve`, { method: 'POST', token: t.owner.token, headers: H(a1.version), body: {} })).status, 404, 'non-assignee decides');
    const ok = await call(`/ai/approvals/${a1.id}:approve`, { method: 'POST', token: t.sales.token, headers: H(a1.version), body: { subject: 'Lịch hẹn demo (đã sửa)' } });
    assert.equal(ok.status, 200, JSON.stringify(ok.body)); assert.equal(ok.body.status, 'approved'); assert.match(ok.body.resultRef, /^email:/);
    const mail = (await call(`/emails/${ok.body.resultRef.slice(6)}`, { token: t.sales.token })).body;
    assert.equal(mail.subject, 'Lịch hẹn demo (đã sửa)'); assert.equal(mail.status, 'queued', 'no provider in this test: queued, not sent');
    assert.equal((await call(`/ai/approvals/${a1.id}:approve`, { method: 'POST', token: t.sales.token, headers: H(ok.body.version), body: {} })).body.code, 'APPROVAL_DECIDED');
    const a2 = list.find((a) => a.id === req2.body.result.approvalId);
    assert.equal((await call(`/ai/approvals/${a2.id}:reject`, { method: 'POST', token: t.sales.token, headers: H(a2.version), body: {} })).status, 422);
    const rej = await call(`/ai/approvals/${a2.id}:reject`, { method: 'POST', token: t.sales.token, headers: H(a2.version), body: { reason: 'Không cần gửi' } });
    assert.equal(rej.body.status, 'rejected');
    await assert.rejects(sql(appUrl, 'DELETE FROM "AiToolCall"'), /permission denied/);
    await assert.rejects(sql(appUrl, 'UPDATE "AiToolCall" SET decision = \'allowed\''), /permission denied/);
  });
});

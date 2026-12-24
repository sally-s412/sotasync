import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { createServer } from 'node:http';
import { after, before, describe, test } from 'node:test';
import { appUrl, call, dropDatabase, key, ownerUrl, setupDatabase, sql, startApi, stopApi } from './helpers.mjs';
import { H, team } from './erp-helpers.mjs';

const got = []; let reply = 200;
const receiver = createServer((req, res) => {
  let b = ''; req.on('data', (d) => (b += d)); req.on('end', () => { got.push({ headers: req.headers, body: b }); res.writeHead(reply); res.end(); });
});
const K = () => ({ 'Idempotency-Key': key() });
const url = () => `http://127.0.0.1:${receiver.address().port}/hook`;
const cron = () => call('/internal/cron/webhooks', { headers: { Authorization: 'Bearer cron-test' } });
const dueNow = (id) => Promise.all([
  sql(ownerUrl, `UPDATE "WebhookDelivery" SET "nextAttemptAt" = now() - interval '1 second' WHERE id = $1`, [id]),
  sql(ownerUrl, `UPDATE "WebhookDispatch" SET "dueAt" = now() - interval '1 second' WHERE "deliveryId" = $1`, [id]),
]);

before(async () => {
  await new Promise((r) => receiver.listen(0, '127.0.0.1', r)); await setupDatabase();
  await startApi({ ALLOW_WORKSPACE_CREATION: 'true', CRON_SECRET: 'cron-test', INTEGRATIONS_SECRET: 'integrations-test-secret', WEBHOOK_ALLOW_PRIVATE: 'true' });
});
after(async () => { await stopApi(); await dropDatabase(); receiver.close(); delete process.env.INTEGRATIONS_SECRET; delete process.env.WEBHOOK_ALLOW_PRIVATE; });

describe('API keys', () => {
  test('owner creates a scoped key shown once (hash stored); the key reads within scope, cannot exceed it or manage keys; revoke and owner removal stop it', async () => {
    const t = await team('ik1');
    assert.equal((await call('/integrations/api-keys', { method: 'POST', token: t.sales.token, body: { name: 'Sync', scopes: ['lead:read'] } })).status, 403);
    assert.equal((await call('/integrations/api-keys', { method: 'POST', token: t.owner.token, body: { name: 'Sync', scopes: ['payment:record'] } })).status, 422);
    const r = await call('/integrations/api-keys', { method: 'POST', token: t.owner.token, body: { name: 'Website sync', scopes: ['customer:read', 'lead:read', 'lead:write'], expiresInDays: 90 } });
    assert.equal(r.status, 201, JSON.stringify(r.body)); assert.match(r.body.secret, /^ssk_[0-9a-f]{12}_/);
    const stored = await sql(ownerUrl, 'SELECT "secretHash" FROM "ApiKey" WHERE id = $1', [r.body.key.id]);
    assert.ok(!JSON.stringify(stored).includes(r.body.secret.split('_')[2]), 'secret stored in clear');
    assert.ok(!JSON.stringify((await call('/integrations/api-keys', { token: t.owner.token })).body).includes(r.body.secret.split('_')[2]), 'secret listed again');
    const tk = r.body.secret;
    const cus = await call('/customers', { token: tk });
    assert.equal(cus.status, 200); assert.equal(cus.body.items.length, 1);
    const lead = await call('/leads', { method: 'POST', token: tk, headers: K(), body: { companyName: 'Từ website', contact: { fullName: 'Lê Na', email: 'na@x.example' }, source: 'website', ownerId: t.owner.memberId } });
    assert.equal(lead.status, 201, JSON.stringify(lead.body));
    assert.equal((await call('/quotations', { token: tk })).status, 403, 'outside scope');
    assert.equal((await call('/integrations/api-keys', { token: tk })).status, 403, 'key manages keys');
    assert.equal((await call('/customers', { token: tk.slice(0, -2) + 'xx' })).status, 401, 'tampered key');
    const other = await team('ik1b');
    assert.equal((await call(`/customers/${other.customerId}`, { token: tk })).status, 404, 'cross-workspace');
    assert.ok((await call('/integrations/api-keys', { token: t.owner.token })).body.items[0].lastUsedAt);
    const rv = await call(`/integrations/api-keys/${r.body.key.id}:revoke`, { method: 'POST', token: t.owner.token });
    assert.equal(rv.body.status, 'revoked');
    assert.equal((await call('/customers', { token: tk })).status, 401);
    // A key acts as its creator: removing the creator stops their keys.
    const k2 = (await call('/integrations/api-keys', { method: 'POST', token: t.owner.token, body: { name: 'Second', scopes: ['customer:read'] } })).body.secret;
    assert.equal((await call('/customers', { token: k2 })).status, 200);
    await sql(ownerUrl, `UPDATE "Membership" SET active = false WHERE id = $1`, [t.owner.memberId]);
    assert.equal((await call('/customers', { token: k2 })).status, 401);
    await sql(ownerUrl, `UPDATE "Membership" SET active = true WHERE id = $1`, [t.owner.memberId]);
  });
});

describe('webhooks', () => {
  test('create (secret once, encrypted at rest), events fire from business actions, signed delivery, retry and auto-disable rules', async () => {
    const t = await team('wh1');
    assert.equal((await call('/integrations/webhooks', { method: 'POST', token: t.owner.token, body: { url: 'ftp://x', events: ['lead.created'] } })).status, 422);
    assert.equal((await call('/integrations/webhooks', { method: 'POST', token: t.owner.token, body: { url: url(), events: ['nope'] } })).status, 422);
    const c = await call('/integrations/webhooks', { method: 'POST', token: t.owner.token, body: { url: url(), events: ['lead.created', 'opportunity.stage_changed'] } });
    assert.equal(c.status, 201, JSON.stringify(c.body)); assert.match(c.body.secret, /^whsec_/);
    const enc = await sql(ownerUrl, 'SELECT "secretEnc" FROM "Webhook" WHERE id = $1', [c.body.webhook.id]);
    assert.ok(!JSON.stringify(enc).includes(c.body.secret), 'secret stored in clear');
    got.length = 0;
    const test1 = await call(`/integrations/webhooks/${c.body.webhook.id}:test`, { method: 'POST', token: t.owner.token });
    assert.equal(test1.body.status, 'delivered', JSON.stringify(test1.body));
    const h = got.at(-1).headers; const ts = /t=(\d+)/.exec(h['x-sotasync-signature'])[1];
    assert.equal(h['x-sotasync-signature'], `t=${ts},v1=${createHmac('sha256', c.body.secret).update(`${ts}.${got.at(-1).body}`).digest('hex')}`);
    assert.equal(h['x-sotasync-event'], 'webhook.test');
    // A business action emits; delivery happens on the dispatcher run.
    await call('/leads', { method: 'POST', token: t.sales.token, headers: K(), body: { companyName: 'Sự kiện', contact: { fullName: 'Hà', email: 'ha@x.example' }, source: 'website', ownerId: t.sales.memberId } });
    const before = got.length;
    assert.equal((await call('/internal/cron/webhooks', { headers: { Authorization: 'Bearer wrong' } })).status, 401);
    assert.equal((await cron()).body.delivered, 1);
    const ev = JSON.parse(got[before].body);
    assert.equal(ev.type, 'lead.created'); assert.ok(ev.data.leadId); assert.ok(!got[before].body.includes('ha@x.example'), 'PII in event');
    // Receiver down: retried with backoff, then manual retry succeeds.
    reply = 500;
    const opp = (await call('/opportunities', { method: 'POST', token: t.sales.token, headers: K(), body: { customerId: t.customerId, title: 'Gói A', amount: 1000 } })).body;
    await call(`/opportunities/${opp.id}`, { method: 'PATCH', token: t.sales.token, headers: H(opp.version), body: { stage: 'proposal' } });
    await cron();
    const dl = (await call(`/integrations/webhooks/${c.body.webhook.id}/deliveries`, { token: t.owner.token })).body.items;
    const d = dl.find((x) => x.event === 'opportunity.stage_changed');
    assert.equal(d.status, 'pending'); assert.equal(d.attempts, 1); assert.equal(d.lastStatusCode, 500);
    for (let i = 0; i < 4; i++) { await dueNow(d.id); await cron(); }
    const failed = (await call(`/integrations/webhooks/${c.body.webhook.id}/deliveries`, { token: t.owner.token })).body.items.find((x) => x.id === d.id);
    assert.equal(failed.status, 'failed'); assert.equal(failed.attempts, 5);
    reply = 200;
    const rr = await call(`/integrations/deliveries/${d.id}:retry`, { method: 'POST', token: t.owner.token });
    assert.equal(rr.body.status, 'delivered');
    // 410 Gone disables the webhook; events are no longer queued for it.
    reply = 410;
    await call(`/integrations/webhooks/${c.body.webhook.id}:test`, { method: 'POST', token: t.owner.token });
    const hk = (await call('/integrations/webhooks', { token: t.owner.token })).body.items[0];
    assert.equal(hk.active, false); assert.match(hk.disabledReason, /410/);
    reply = 200;
    const re = await call(`/integrations/webhooks/${hk.id}`, { method: 'PATCH', token: t.owner.token, headers: H(hk.version), body: { active: true } });
    assert.equal(re.body.active, true); assert.equal(re.body.consecutiveFailures, 0);
    // Jobs overview.
    const jobs = (await call('/integrations/jobs', { token: t.owner.token })).body;
    assert.equal(typeof jobs.webhooks.failed, 'number'); assert.ok(Array.isArray(jobs.recentProblems));
    assert.equal((await call('/integrations/jobs', { token: t.sales.token })).status, 403);
    await assert.rejects(sql(appUrl, 'DELETE FROM "WebhookDelivery"'), /permission denied/);
  });
  test('SSRF guard: private and loopback destinations refused when not explicitly allowed', async () => {
    const t = await team('wh2');
    process.env.WEBHOOK_ALLOW_PRIVATE = 'false';
    for (const u of ['https://127.0.0.1/x', 'https://10.0.0.5/x', 'https://localhost/x', 'http://example.com/x', 'https://user:pw@example.com/x']) {
      const r = await call('/integrations/webhooks', { method: 'POST', token: t.owner.token, body: { url: u, events: ['lead.created'] } });
      assert.equal(r.status, 422, u);
    }
    process.env.WEBHOOK_ALLOW_PRIVATE = 'true';
  });
});

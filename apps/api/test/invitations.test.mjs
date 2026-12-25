import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { account, call, dropDatabase, setupDatabase, startApi, stopApi, workspace, join, PW } from './helpers.mjs';

before(async () => { await setupDatabase(); await startApi({ ALLOW_WORKSPACE_CREATION: 'true', APP_URL: 'https://app.example' }); });
after(async () => { await stopApi(); await dropDatabase(); });
const tokenOf = (url) => url.split('/invite/')[1];
const invite = (o, body) => call(`/workspaces/${o.tenantId}/invitations`, { method: 'POST', token: o.userToken, body });

describe('workspace invitations', () => {
  test('new email: link shows the invitation, accepting creates the account, joins with the role, link is single use', async () => {
    const o = await workspace('inv');
    const email = `new.${Date.now()}@qa.sotasync.test`;
    const r = await invite(o, { email: email.toUpperCase(), role: 'sales' });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.match(r.body.inviteUrl, /^https:\/\/app\.example\/invite\/ssi_/);
    assert.equal(r.body.accountExists, false);
    const tok = tokenOf(r.body.inviteUrl);
    const info = await call(`/invitations/${tok}`);
    assert.deepEqual({ ...info.body, inviterName: !!info.body.inviterName }, { workspaceName: 'Công ty inv', inviterName: true, email, role: 'sales', status: 'pending', accountExists: false });
    const weak = await call(`/invitations/${tok}:accept`, { method: 'POST', body: { displayName: 'Mai Lê', password: 'short' } });
    assert.equal(weak.status, 422);
    const ok = await call(`/invitations/${tok}:accept`, { method: 'POST', body: { displayName: 'Mai Lê', password: PW } });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.ok(ok.body.token);
    const ws = await call('/workspaces', { token: ok.body.token });
    assert.equal(ws.body.items[0].id, o.tenantId); assert.equal(ws.body.items[0].role, 'sales');
    assert.equal((await call(`/invitations/${tok}`)).body.status, 'accepted');
    assert.equal((await call(`/invitations/${tok}:accept`, { method: 'POST', body: { displayName: 'X Y', password: PW } })).status, 409);
    const list = await call(`/workspaces/${o.tenantId}/invitations`, { token: o.userToken });
    assert.equal(list.body.items.length, 0);
  });

  test('existing account: must sign in as the invited email; sees the invitation on the picker and joins by id', async () => {
    const o = await workspace('inv2');
    const a = await account('invitee'); const other = await account('other');
    const r = await invite(o, { email: a.email, role: 'viewer' });
    assert.equal(r.body.accountExists, true);
    const tok = tokenOf(r.body.inviteUrl);
    assert.equal((await call(`/invitations/${tok}:accept`, { method: 'POST', body: {} })).body.code, 'LOGIN_REQUIRED');
    assert.equal((await call(`/invitations/${tok}:accept`, { method: 'POST', token: other.token, body: {} })).status, 403);
    const picker = await call('/workspaces', { token: a.token });
    assert.equal(picker.body.invitations.length, 1);
    assert.equal(picker.body.invitations[0].workspaceName, 'Công ty inv2');
    assert.equal((await call(`/invitations/${picker.body.invitations[0].token}:accept`, { method: 'POST', token: other.token, body: {} })).status, 403);
    const j = await call(`/invitations/${picker.body.invitations[0].token}:accept`, { method: 'POST', token: a.token, body: {} });
    assert.equal(j.status, 200);
    const after = await call('/workspaces', { token: a.token });
    assert.equal(after.body.items[0].role, 'viewer'); assert.equal(after.body.invitations.length, 0);
    assert.equal((await invite(o, { email: a.email, role: 'sales' })).body.code, 'ALREADY_MEMBER');
  });

  test('only owner/admin invite; admin cannot invite admins; revoke and re-invite replace links', async () => {
    const o = await workspace('inv3');
    const sales = await join(o, 'inv3-sales', 'sales');
    const admin = await join(o, 'inv3-admin', 'admin');
    assert.equal((await invite({ ...o, userToken: sales.userToken }, { email: 'x@qa.sotasync.test', role: 'viewer' })).status, 403);
    assert.equal((await invite({ ...o, userToken: admin.userToken }, { email: 'x@qa.sotasync.test', role: 'admin' })).status, 403);
    assert.equal((await invite(o, { email: 'x@qa.sotasync.test', role: 'owner' })).status, 422);
    const first = await invite({ ...o, userToken: admin.userToken }, { email: 'x@qa.sotasync.test', role: 'support' });
    const second = await invite(o, { email: 'x@qa.sotasync.test', role: 'finance' });
    assert.equal((await call(`/invitations/${tokenOf(first.body.inviteUrl)}`)).body.status, 'revoked');
    const list = await call(`/workspaces/${o.tenantId}/invitations`, { token: o.userToken });
    assert.deepEqual(list.body.items.map((i) => [i.email, i.role, i.status]), [['x@qa.sotasync.test', 'finance', 'pending']]);
    assert.equal((await call(`/workspaces/${o.tenantId}/invitations/${second.body.id}:revoke`, { method: 'POST', token: o.userToken })).status, 200);
    assert.equal((await call(`/invitations/${tokenOf(second.body.inviteUrl)}`)).body.status, 'revoked');
    assert.equal((await call(`/workspaces/${o.tenantId}/invitations/${second.body.id}:revoke`, { method: 'POST', token: o.userToken })).status, 409);
    assert.equal((await call('/invitations/ssi_nope')).status, 404);
    const otherWs = await workspace('inv4');
    assert.equal((await call(`/workspaces/${otherWs.tenantId}/invitations`, { token: o.userToken })).status, 404);
  });
});

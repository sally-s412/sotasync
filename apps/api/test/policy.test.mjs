import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { account, call, dropDatabase, setupDatabase, startApi, stopApi } from './helpers.mjs';

// Default configuration: organisations are created by the operator, not by self-service.
before(async () => { await setupDatabase(); await startApi({ ALLOW_WORKSPACE_CREATION: '' }); });
after(async () => { await stopApi(); await dropDatabase(); });

test('workspace self-service creation is off by default', async () => {
  const a = await account('nocreate');
  const r = await call('/workspaces', { method: 'POST', token: a.token, body: { name: 'Tự tạo' } });
  assert.equal(r.status, 403);
  assert.equal((await call('/workspaces', { token: a.token })).body.canCreateWorkspace, false);
});

test('operator script creates the first workspace for a registered account (audited)', async () => {
  const { execFileSync } = await import('node:child_process');
  const { ownerUrl, sql } = await import('./helpers.mjs');
  const a = await account('firstowner');
  const out = JSON.parse(execFileSync('node', ['scripts/create-workspace.mjs', '--name', 'Công ty Khởi tạo', '--owner', a.email], { env: { ...process.env, DIRECT_URL: ownerUrl } }).toString());
  const list = await call('/workspaces', { token: a.token });
  assert.deepEqual(list.body.items.map((w) => [w.id, w.role]), [[out.tenantId, 'owner']]);
  const ev = await sql(ownerUrl, `SELECT action FROM "AuditEvent" WHERE "entityId"=$1`, [out.tenantId]);
  assert.deepEqual(ev.map((e) => e.action), ['workspace.created_by_operator']);
  assert.throws(() => execFileSync('node', ['scripts/create-workspace.mjs', '--name', 'Không ai', '--owner', 'nobody@qa.sotasync.test'], { env: { ...process.env, DIRECT_URL: ownerUrl }, stdio: 'pipe' }), /No account/);
});

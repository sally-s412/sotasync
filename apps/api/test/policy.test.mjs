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

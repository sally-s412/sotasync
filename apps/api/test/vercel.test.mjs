import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { account, appUrl, call, dbName, dropDatabase, ownerUrl, setupDatabase, sql, startApi, stopApi } from './helpers.mjs';

// One-click Vercel deployment: the Neon integration gives the owner connection; the app must still run as the
// least-privileged role, and a fresh database lets only the first account create the first workspace.
const { derivedAppPassword, runtimeDatabaseUrl } = await import('../dist/platform/app-role.js');

describe('app role selection', () => {
  test('a URL that is already the app role is used as is; without the Neon markers nothing changes', () => {
    assert.equal(runtimeDatabaseUrl({ DATABASE_URL: appUrl }), appUrl);
    assert.equal(runtimeDatabaseUrl({ DATABASE_URL: ownerUrl }), ownerUrl);
  });
  test('with the Neon integration the owner URL becomes the app role on the same host, derived password by default', () => {
    const owner = 'postgresql://neondb_owner:s3cr%2Bt@ep-x-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require';
    const u = new URL(runtimeDatabaseUrl({ DATABASE_URL: owner, DATABASE_URL_UNPOOLED: 'x' }));
    assert.equal(u.username, 'sotasync_app');
    assert.equal(decodeURIComponent(u.password), derivedAppPassword('s3cr+t'));
    assert.equal(u.host, 'ep-x-pooler.ap-southeast-1.aws.neon.tech');
    assert.equal(u.search, '?sslmode=require');
    assert.notEqual(derivedAppPassword('a'), derivedAppPassword('b'));
  });
});

describe('first workspace on Vercel', () => {
  before(async () => {
    await setupDatabase();
    // Owner URL in, as the Neon integration provides; the app role from the harness stands in for the derived one.
    await startApi({ DATABASE_URL: ownerUrl, DATABASE_URL_UNPOOLED: ownerUrl, APP_DB_USER: 'sotasync_test_app', APP_DB_PASSWORD: 'test-only-password', VERCEL: '1', ALLOW_WORKSPACE_CREATION: '' });
  });
  after(async () => { await stopApi(); await dropDatabase(); });

  test('the first account creates the first workspace; afterwards it is invitation-only; the app never connects as owner', async () => {
    const a = await account('first');
    assert.equal((await call('/workspaces', { token: a.token })).body.canCreateWorkspace, true);
    const r = await call('/workspaces', { method: 'POST', token: a.token, body: { name: 'Công ty Đầu tiên' } });
    assert.equal(r.status, 201);
    const b = await account('second');
    assert.equal((await call('/workspaces', { token: b.token })).body.canCreateWorkspace, false);
    assert.equal((await call('/workspaces', { method: 'POST', token: b.token, body: { name: 'Thứ hai' } })).status, 403);
    const roles = (await sql(ownerUrl, `SELECT DISTINCT usename FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()`, [dbName])).map((x) => x.usename);
    assert.deepEqual(roles, ['sotasync_test_app']);
  });
});

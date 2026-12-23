import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { account, apiBase, appUrl, call, dropDatabase, join, key, leadBody, ownerUrl, PW, select, setupDatabase, sql, startApi, stopApi, workspace } from './helpers.mjs';

before(async () => { await setupDatabase(); await startApi({ ALLOW_WORKSPACE_CREATION: 'true' }); });
after(async () => { await stopApi(); await dropDatabase(); });

describe('platform', () => {
  test('health and readiness', async () => {
    assert.equal((await call('/healthz')).body.status, 'ok');
    assert.equal((await call('/readyz')).body.status, 'ok');
  });
  test('unknown route → problem+json 404', async () => {
    const r = await call('/nope');
    assert.equal(r.status, 404);
    assert.match(r.headers.get('content-type'), /application\/problem\+json/);
    assert.equal(r.body.code, 'ROUTE_NOT_FOUND');
  });
  test('malformed JSON body → 400 problem+json', async () => {
    const r = await fetch(`${apiBase()}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{bad' });
    assert.equal(r.status, 400);
    assert.match(r.headers.get('content-type'), /application\/problem\+json/);
  });
  test('responses carry a request id and no-store', async () => {
    const r = await call('/healthz');
    assert.ok(r.headers.get('x-request-id'));
    assert.equal(r.headers.get('cache-control'), 'no-store');
    assert.equal(r.headers.get('x-powered-by'), null);
  });
});

describe('identity', () => {
  test('register → login → logout revokes the token', async () => {
    const a = await account('login');
    const l = await call('/auth/login', { method: 'POST', body: { email: a.email.toUpperCase(), password: PW } });
    assert.equal(l.status, 200);
    assert.match(l.body.token, /^ss_/);
    assert.equal((await call('/workspaces', { token: l.body.token })).status, 200);
    assert.equal((await call('/auth/logout', { method: 'POST', token: l.body.token })).status, 200);
    assert.equal((await call('/workspaces', { token: l.body.token })).status, 401);
  });
  test('tokens are stored hashed', async () => {
    const a = await account('hash');
    const rows = await sql(ownerUrl, 'SELECT "tokenHash" FROM "Session" WHERE "tokenHash" = $1', [a.token]);
    assert.equal(rows.length, 0);
  });
  test('duplicate email → 409, weak password → 422', async () => {
    const a = await account('dup');
    assert.equal((await call('/auth/register', { method: 'POST', body: { email: a.email, password: PW, displayName: 'Dup' } })).body.code, 'ACCOUNT_EXISTS');
    const w = await call('/auth/register', { method: 'POST', body: { email: 'weak@qa.sotasync.test', password: 'short', displayName: 'W' } });
    assert.equal(w.status, 422);
    assert.deepEqual(w.body.errors.map((e) => e.field).sort(), ['displayName', 'password']);
  });
  test('wrong password and unknown email look the same; 10 failures → 429', async () => {
    const a = await account('rate');
    const bad = await call('/auth/login', { method: 'POST', body: { email: a.email, password: 'wrong-password-1' } });
    const none = await call('/auth/login', { method: 'POST', body: { email: 'nobody@qa.sotasync.test', password: 'wrong-password-1' } });
    assert.equal(bad.status, 401); assert.equal(none.status, 401); assert.equal(bad.body.code, none.body.code);
    for (let i = 0; i < 9; i++) await call('/auth/login', { method: 'POST', body: { email: a.email, password: 'wrong-password-1' } });
    const blocked = await call('/auth/login', { method: 'POST', body: { email: a.email, password: PW } });
    assert.equal(blocked.status, 429);
    assert.equal(blocked.headers.get('retry-after'), '60');
  });
  test('no SSO provider is configured', async () => {
    assert.deepEqual((await call('/auth/sso/providers')).body, { providers: [] });
  });
  test('business APIs need a selected workspace', async () => {
    const a = await account('noselect');
    const r = await call('/me', { token: a.token });
    assert.equal(r.status, 403); assert.equal(r.body.code, 'WORKSPACE_REQUIRED');
  });
  test('selecting a workspace you are not a member of → 404', async () => {
    const o = await workspace('sel');
    const x = await account('stranger');
    assert.equal((await call(`/workspaces/${o.tenantId}/select`, { method: 'POST', token: x.token })).status, 404);
  });
  test('workspace creation is idempotent with a key', async () => {
    const a = await account('wsidem'); const k = key();
    const r1 = await call('/workspaces', { method: 'POST', token: a.token, body: { name: 'Một lần' }, headers: { 'Idempotency-Key': k } });
    const r2 = await call('/workspaces', { method: 'POST', token: a.token, body: { name: 'Một lần' }, headers: { 'Idempotency-Key': k } });
    assert.equal(r1.status, 201); assert.equal(r2.status, 201); assert.equal(r1.body.id, r2.body.id);
    assert.equal((await call('/workspaces', { token: a.token })).body.items.length, 1);
  });
});

describe('members and roles', () => {
  test('only owners grant admin; the owner role cannot be changed', async () => {
    const o = await workspace('roles');
    const adm = await join(o, 'admin', 'admin');
    const s = await account('sales');
    const r = await call(`/workspaces/${o.tenantId}/members`, { method: 'POST', token: adm.userToken, body: { email: s.email, role: 'admin', active: true } });
    assert.equal(r.status, 403);
    const r2 = await call(`/workspaces/${o.tenantId}/members`, { method: 'POST', token: adm.userToken, body: { email: o.email, role: 'viewer', active: true } });
    assert.equal(r2.body.code, 'OWNER_IMMUTABLE');
  });
  test('members list is for owner/admin only', async () => {
    const o = await workspace('mlist');
    const v = await join(o, 'viewer', 'viewer');
    assert.equal((await call(`/workspaces/${o.tenantId}/members`, { token: o.userToken })).body.length, 2);
    assert.equal((await call(`/workspaces/${o.tenantId}/members`, { token: v.userToken })).status, 403);
  });
  test('adding an unknown account → 404, invalid role → 422', async () => {
    const o = await workspace('munk');
    assert.equal((await call(`/workspaces/${o.tenantId}/members`, { method: 'POST', token: o.userToken, body: { email: 'ghost@qa.sotasync.test', role: 'sales', active: true } })).status, 404);
    assert.equal((await call(`/workspaces/${o.tenantId}/members`, { method: 'POST', token: o.userToken, body: { email: 'ghost@qa.sotasync.test', role: 'owner', active: true } })).status, 422);
  });
  test('deactivating a member takes effect on the next request', async () => {
    const o = await workspace('deact');
    const s = await join(o, 'sales', 'sales');
    assert.equal((await call('/leads', { token: s.token })).status, 200);
    await call(`/workspaces/${o.tenantId}/members`, { method: 'POST', token: o.userToken, body: { email: s.email, role: 'sales', active: false } });
    assert.equal((await call('/leads', { token: s.token })).status, 403);
  });
  test('module entitlement is enforced', async () => {
    const o = await workspace('mods');
    assert.equal((await call(`/workspaces/${o.tenantId}/modules`, { method: 'PATCH', token: o.userToken, body: { modules: ['sales'] } })).status, 200);
    const r = await call('/leads', { token: o.token });
    assert.equal(r.status, 403); assert.equal(r.body.code, 'MODULE_DISABLED');
    assert.equal((await call(`/workspaces/${o.tenantId}/modules`, { method: 'PATCH', token: o.userToken, body: { modules: ['erp'] } })).status, 422);
  });
});

describe('leads', () => {
  test('create → 201 with ETag and Location; read; list', async () => {
    const o = await workspace('lead');
    const r = await call('/leads', { method: 'POST', token: o.token, body: leadBody(o.memberId), headers: { 'Idempotency-Key': key() } });
    assert.equal(r.status, 201);
    assert.equal(r.headers.get('etag'), '"1"');
    assert.equal(r.headers.get('location'), `/api/v1/leads/${r.body.id}`);
    assert.equal(r.body.status, 'new'); assert.equal(r.body.owner.id, o.memberId); assert.equal(r.body.owner.displayName, 'lead QA');
    assert.equal(r.body.audit.createdBy.id, o.memberId);
    const g = await call(`/leads/${r.body.id}`, { token: o.token });
    assert.equal(g.status, 200); assert.equal(g.headers.get('etag'), '"1"');
    const l = await call('/leads?q=thép', { token: o.token });
    assert.equal(l.body.items.length, 1); assert.equal(l.body.page.hasMore, false);
  });
  test('Idempotency-Key is required and replays; different body → 409; concurrent duplicates → one row', async () => {
    const o = await workspace('idem');
    assert.equal((await call('/leads', { method: 'POST', token: o.token, body: leadBody(o.memberId) })).body.code, 'IDEMPOTENCY_KEY_REQUIRED');
    const k = key();
    const a = await call('/leads', { method: 'POST', token: o.token, body: leadBody(o.memberId), headers: { 'Idempotency-Key': k } });
    const b = await call('/leads', { method: 'POST', token: o.token, body: leadBody(o.memberId), headers: { 'Idempotency-Key': k } });
    assert.equal(a.body.id, b.body.id); assert.equal(b.status, 201);
    const c = await call('/leads', { method: 'POST', token: o.token, body: leadBody(o.memberId, { companyName: 'Khác hẳn' }), headers: { 'Idempotency-Key': k } });
    assert.equal(c.status, 409); assert.equal(c.body.code, 'IDEMPOTENCY_CONFLICT');
    const k2 = key();
    const burst = await Promise.all(Array.from({ length: 5 }, () => call('/leads', { method: 'POST', token: o.token, body: leadBody(o.memberId, { companyName: 'Đồng thời' }), headers: { 'Idempotency-Key': k2 } })));
    assert.ok(burst.every((x) => x.status === 201));
    assert.equal(new Set(burst.map((x) => x.body.id)).size, 1);
    assert.equal((await sql(ownerUrl, `SELECT count(*)::int n FROM "Lead" WHERE "tenantId"=$1 AND "companyName"='Đồng thời'`, [o.tenantId]))[0].n, 1);
  });
  test('validation errors use field paths', async () => {
    const o = await workspace('val');
    const r = await call('/leads', { method: 'POST', token: o.token, body: { companyName: 'X', contact: { fullName: '', email: 'not-an-email' }, source: 'Web', ownerId: o.memberId }, headers: { 'Idempotency-Key': key() } });
    assert.equal(r.status, 422);
    assert.deepEqual(r.body.errors.map((e) => e.field).sort(), ['companyName', 'contact.email', 'contact.fullName']);
  });
  test('owner must be an active member of the same workspace', async () => {
    const o = await workspace('own'); const x = await workspace('other');
    const r = await call('/leads', { method: 'POST', token: o.token, body: leadBody(x.memberId), headers: { 'Idempotency-Key': key() } });
    assert.equal(r.status, 422); assert.equal(r.body.errors[0].field, 'ownerId');
  });
  test('updates need If-Match; stale version → 412 and nothing is overwritten', async () => {
    const o = await workspace('upd');
    const l = (await call('/leads', { method: 'POST', token: o.token, body: leadBody(o.memberId), headers: { 'Idempotency-Key': key() } })).body;
    assert.equal((await call(`/leads/${l.id}`, { method: 'PATCH', token: o.token, body: { notes: 'a' } })).status, 428);
    const ok = await call(`/leads/${l.id}`, { method: 'PATCH', token: o.token, body: { notes: 'Lần 1' }, headers: { 'If-Match': '"1"' } });
    assert.equal(ok.status, 200); assert.equal(ok.body.version, 2); assert.equal(ok.headers.get('etag'), '"2"');
    const stale = await call(`/leads/${l.id}`, { method: 'PATCH', token: o.token, body: { notes: 'Cũ' }, headers: { 'If-Match': '"1"' } });
    assert.equal(stale.status, 412); assert.equal(stale.body.code, 'VERSION_MISMATCH');
    assert.equal((await sql(ownerUrl, 'SELECT notes FROM "Lead" WHERE id=$1', [l.id]))[0].notes, 'Lần 1');
  });
  test('qualify → convert creates the customer in the same transaction; converted leads are read-only', async () => {
    const o = await workspace('conv');
    const l = (await call('/leads', { method: 'POST', token: o.token, body: leadBody(o.memberId), headers: { 'Idempotency-Key': key() } })).body;
    const early = await call(`/leads/${l.id}:convert`, { method: 'POST', token: o.token, body: { mode: 'create', customer: { name: 'Thép Việt', industry: 'Sản xuất', ownerId: o.memberId } }, headers: { 'Idempotency-Key': key(), 'If-Match': '"1"' } });
    assert.equal(early.status, 409); assert.equal(early.body.code, 'LEAD_NOT_QUALIFIED');
    assert.equal((await sql(ownerUrl, 'SELECT count(*)::int n FROM "Customer" WHERE "tenantId"=$1', [o.tenantId]))[0].n, 0);
    const q = await call(`/leads/${l.id}:qualify`, { method: 'POST', token: o.token, headers: { 'If-Match': '"1"' } });
    assert.equal(q.status, 200); assert.equal(q.body.status, 'qualified');
    const k = key();
    const body = { mode: 'create', customer: { name: 'Thép Việt', industry: 'Sản xuất', ownerId: o.memberId, taxCode: '0312345678' } };
    const c1 = await call(`/leads/${l.id}:convert`, { method: 'POST', token: o.token, body, headers: { 'Idempotency-Key': k, 'If-Match': '"2"' } });
    assert.equal(c1.status, 200); assert.equal(c1.body.lead.status, 'converted'); assert.equal(c1.body.lead.convertedCustomerId, c1.body.customer.id);
    const c2 = await call(`/leads/${l.id}:convert`, { method: 'POST', token: o.token, body, headers: { 'Idempotency-Key': k, 'If-Match': '"2"' } });
    assert.equal(c2.body.customer.id, c1.body.customer.id);
    const edit = await call(`/leads/${l.id}`, { method: 'PATCH', token: o.token, body: { notes: 'x' }, headers: { 'If-Match': '"3"' } });
    assert.equal(edit.status, 409); assert.equal(edit.body.code, 'LEAD_NOT_EDITABLE');
  });
  test('disqualify needs a reason and is final', async () => {
    const o = await workspace('dq');
    const l = (await call('/leads', { method: 'POST', token: o.token, body: leadBody(o.memberId), headers: { 'Idempotency-Key': key() } })).body;
    assert.equal((await call(`/leads/${l.id}:disqualify`, { method: 'POST', token: o.token, body: {}, headers: { 'If-Match': '"1"' } })).status, 422);
    const d = await call(`/leads/${l.id}:disqualify`, { method: 'POST', token: o.token, body: { reason: 'Không có ngân sách' }, headers: { 'If-Match': '"1"' } });
    assert.equal(d.body.status, 'disqualified'); assert.equal(d.body.disqualifyReason, 'Không có ngân sách');
    assert.equal((await call(`/leads/${l.id}:qualify`, { method: 'POST', token: o.token, headers: { 'If-Match': '"2"' } })).status, 409);
  });
  test('cursor paging walks every row once', async () => {
    const o = await workspace('page');
    for (let i = 0; i < 7; i++) await call('/leads', { method: 'POST', token: o.token, body: leadBody(o.memberId, { companyName: `Công ty ${i}` }), headers: { 'Idempotency-Key': key() } });
    const seen = []; let cursor;
    do {
      const r = await call(`/leads?limit=3${cursor ? `&cursor=${cursor}` : ''}`, { token: o.token });
      seen.push(...r.body.items.map((x) => x.id)); cursor = r.body.page.nextCursor;
    } while (cursor);
    assert.equal(seen.length, 7); assert.equal(new Set(seen).size, 7);
    assert.equal((await call('/leads?cursor=garbage', { token: o.token })).status, 400);
    // Search must still apply on page 2+ (regression: the cursor filter used to replace the search filter).
    const s2 = await workspace('page-search');
    for (const name of ['Khác biệt', 'Tìm A', 'Tìm B', 'Tìm C']) await call('/leads', { method: 'POST', token: s2.token, body: leadBody(s2.memberId, { companyName: name }), headers: { 'Idempotency-Key': key() } });
    const hits = []; cursor = undefined;
    do {
      const r = await call(`/leads?q=${encodeURIComponent('Tìm')}&limit=2${cursor ? `&cursor=${cursor}` : ''}`, { token: s2.token });
      hits.push(...r.body.items.map((x) => x.companyName)); cursor = r.body.page.nextCursor;
    } while (cursor);
    assert.deepEqual(hits, ['Tìm C', 'Tìm B', 'Tìm A']);
  });
});

describe('authorization and tenant isolation', () => {
  test('viewer reads but cannot write (403 before validation)', async () => {
    const o = await workspace('perm');
    const v = await join(o, 'viewer', 'viewer');
    assert.equal((await call('/leads', { token: v.token })).status, 200);
    const r = await call('/leads', { method: 'POST', token: v.token, body: { companyName: 'Không được tạo', contact: { fullName: 'X' }, source: 'Web', ownerId: 'x' }, headers: { 'Idempotency-Key': key() } });
    assert.equal(r.status, 403);
  });
  test("another workspace's lead is invisible (404), not forbidden", async () => {
    const a = await workspace('iso-a'); const b = await workspace('iso-b');
    const l = (await call('/leads', { method: 'POST', token: a.token, body: leadBody(a.memberId), headers: { 'Idempotency-Key': key() } })).body;
    assert.equal((await call(`/leads/${l.id}`, { token: b.token })).status, 404);
    assert.equal((await call(`/leads/${l.id}`, { method: 'PATCH', token: b.token, body: { notes: 'x' }, headers: { 'If-Match': '"1"' } })).status, 404);
    assert.equal((await call('/leads', { token: b.token })).body.items.length, 0);
  });
  test('a token bound to workspace A cannot reach workspace B even if the user is a member of both', async () => {
    const a = await workspace('two-a');
    const b = await workspace('two-b');
    await call(`/workspaces/${b.tenantId}/members`, { method: 'POST', token: b.userToken, body: { email: a.email, role: 'sales', active: true } });
    const lb = (await call('/leads', { method: 'POST', token: b.token, body: leadBody(b.memberId), headers: { 'Idempotency-Key': key() } })).body;
    assert.equal((await call(`/leads/${lb.id}`, { token: a.token })).status, 404);
    const aInB = await select(a.userToken, b.tenantId);
    assert.equal((await call(`/leads/${lb.id}`, { token: aInB.token })).status, 200);
  });
});

describe('database guarantees', () => {
  test('RLS: the app role sees nothing without a tenant, and cannot write into another tenant', async () => {
    const a = await workspace('rls-a'); const b = await workspace('rls-b');
    await call('/leads', { method: 'POST', token: a.token, body: leadBody(a.memberId), headers: { 'Idempotency-Key': key() } });
    assert.equal((await sql(appUrl, 'SELECT count(*)::int n FROM "Lead"'))[0].n, 0);
    assert.equal((await sql(appUrl, 'SELECT count(*)::int n FROM "AuditEvent"'))[0].n, 0);
    const pg = (await import('pg')).default;
    const c = new pg.Client({ connectionString: appUrl }); await c.connect();
    try {
      await c.query('BEGIN'); await c.query(`SELECT set_config('app.tenant_id', $1, true)`, [b.tenantId]);
      await assert.rejects(c.query(`INSERT INTO "Lead"(id,"tenantId","companyName",contact,source,status,"ownerId","createdById","updatedById") VALUES ('lead_x',$1,'x','{}','x','new',$2,'x','x')`, [a.tenantId, a.memberId]), /row-level security/);
      await c.query('ROLLBACK');
    } finally { await c.end(); }
  });
  test('RLS context is transaction-local (safe with a transaction pooler)', async () => {
    const a = await workspace('pool');
    await call('/leads', { method: 'POST', token: a.token, body: leadBody(a.memberId), headers: { 'Idempotency-Key': key() } });
    const pg = (await import('pg')).default;
    const c = new pg.Client({ connectionString: appUrl }); await c.connect();
    try {
      await c.query('BEGIN'); await c.query(`SELECT set_config('app.tenant_id', $1, true)`, [a.tenantId]);
      assert.equal((await c.query('SELECT count(*)::int n FROM "Lead"')).rows[0].n, 1);
      await c.query('COMMIT');
      assert.equal((await c.query('SELECT count(*)::int n FROM "Lead"')).rows[0].n, 0, 'same connection, next transaction: no tenant');
    } finally { await c.end(); }
  });
  test('audit is append-only for every role, and writes are audited', async () => {
    const o = await workspace('aud');
    const l = (await call('/leads', { method: 'POST', token: o.token, body: leadBody(o.memberId), headers: { 'Idempotency-Key': key() } })).body;
    await call(`/leads/${l.id}`, { method: 'PATCH', token: o.token, body: { notes: 'Sửa' }, headers: { 'If-Match': '"1"' } });
    const ev = await sql(ownerUrl, `SELECT action, before->>'notes' b, after->>'notes' a FROM "AuditEvent" WHERE "entityId"=$1 ORDER BY at`, [l.id]);
    assert.deepEqual(ev.map((e) => e.action), ['lead.created', 'lead.updated']);
    assert.equal(ev[1].a, 'Sửa');
    await assert.rejects(sql(appUrl, 'DELETE FROM "AuditEvent"'), /permission denied/);
    await assert.rejects(sql(ownerUrl, `UPDATE "AuditEvent" SET action='x' WHERE "entityId"=$1`, [l.id]), /append-only/);
    await assert.rejects(sql(ownerUrl, `DELETE FROM "AuditEvent" WHERE "entityId"=$1`, [l.id]), /append-only/);
  });
  test('the app role cannot delete business records', async () => {
    await assert.rejects(sql(appUrl, 'DELETE FROM "Lead"'), /permission denied/);
  });
  test('an edited migration is refused', async () => {
    const { execFileSync } = await import('node:child_process');
    await sql(ownerUrl, `UPDATE "_sotasync_migrations" SET checksum='tampered'`);
    assert.throws(() => execFileSync('node', ['scripts/migrate.mjs'], { env: { ...process.env, DIRECT_URL: ownerUrl }, stdio: 'pipe' }), /edited after it was applied/);
  });
});


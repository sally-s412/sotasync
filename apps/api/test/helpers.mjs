// Test harness: fresh database per run, migrations applied with the owner, the API served in-process
// with the least-privileged app role (RLS applies), plain fetch against it.
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import pg from 'pg';

const admin = process.env.TEST_ADMIN_URL ?? 'postgresql://postgres@127.0.0.1:5433/postgres';
export const dbName = `sotasync_test_${process.pid}`;
const withDb = (url, name) => { const u = new URL(url); u.pathname = `/${name}`; return u.toString(); };
export const ownerUrl = withDb(admin, dbName);
const appUser = 'sotasync_test_app', appPass = 'test-only-password';
export const appUrl = (() => { const u = new URL(ownerUrl); u.username = appUser; u.password = appPass; return u.toString(); })();

export async function setupDatabase() {
  const c = new pg.Client({ connectionString: admin }); await c.connect();
  await c.query(`DROP DATABASE IF EXISTS ${dbName}`); await c.query(`CREATE DATABASE ${dbName}`); await c.end();
  execFileSync('node', ['scripts/migrate.mjs'], { env: { ...process.env, DIRECT_URL: ownerUrl, APP_DB_USER: appUser, APP_DB_PASSWORD: appPass }, stdio: 'pipe' });
}
export async function dropDatabase() {
  const c = new pg.Client({ connectionString: admin }); await c.connect();
  await c.query(`DROP DATABASE IF EXISTS ${dbName} WITH (FORCE)`); await c.end();
}
export async function sql(url, q, params = []) {
  const c = new pg.Client({ connectionString: url }); await c.connect();
  try { return (await c.query(q, params)).rows; } finally { await c.end(); }
}

let app, base;
export async function startApi(env = {}) {
  Object.assign(process.env, { DATABASE_URL: appUrl, ...env });
  const { createApp } = await import('../dist/app.js');
  app = await createApp(); await app.listen(0, '127.0.0.1');
  base = `http://127.0.0.1:${app.getHttpServer().address().port}/api/v1`;
  return base;
}
export const apiBase = () => base;
export async function stopApi() { await app?.close(); const { closeDb } = await import('../dist/platform/db.js'); await closeDb(); }

export async function call(path, { method = 'GET', token, body, headers = {} } = {}) {
  const r = await fetch(base + path, { method, headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await r.text();
  return { status: r.status, body: text ? JSON.parse(text) : null, headers: r.headers };
}
export const key = () => randomUUID();
export const PW = 'Sotasync-QA-2026!';
let n = 0;
export async function account(name = 'user') {
  const email = `${name}.${++n}.${Date.now().toString(36)}@qa.sotasync.test`;
  const r = await call('/auth/register', { method: 'POST', body: { email, password: PW, displayName: `${name} QA` } });
  if (r.status !== 200 && r.status !== 201) throw new Error(`register ${r.status} ${JSON.stringify(r.body)}`);
  return { email, token: r.body.token };
}
/** Owner account with a selected workspace: { email, token (tenant-bound), tenantId, memberId }. */
export async function workspace(name = 'owner') {
  const a = await account(name);
  const w = await call('/workspaces', { method: 'POST', token: a.token, body: { name: `Công ty ${name}` } });
  if (w.status !== 201) throw new Error(`workspace ${w.status} ${JSON.stringify(w.body)}`);
  return { ...a, userToken: a.token, ...(await select(a.token, w.body.id)) };
}
export async function select(userToken, tenantId) {
  const s = await call(`/workspaces/${tenantId}/select`, { method: 'POST', token: userToken });
  if (s.status !== 200) throw new Error(`select ${s.status}`);
  const me = await call('/me', { token: s.body.token });
  return { token: s.body.token, tenantId, memberId: me.body.id };
}
export async function join(owner, name, role) {
  const a = await account(name);
  const r = await call(`/workspaces/${owner.tenantId}/members`, { method: 'POST', token: owner.userToken, body: { email: a.email, role, active: true } });
  if (r.status !== 200) throw new Error(`member ${r.status} ${JSON.stringify(r.body)}`);
  return { ...a, userToken: a.token, ...(await select(a.token, owner.tenantId)) };
}
export const leadBody = (ownerId, extra = {}) => ({ companyName: 'Thép Việt QA', contact: { fullName: 'Ngô An', email: 'an@thepviet.example', phone: '0903 112 456' }, source: 'Web', ownerId, ...extra });

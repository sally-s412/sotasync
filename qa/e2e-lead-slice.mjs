// E2E for the first real integration slice (api mode): Login → Select tenant → Create lead → Update → Reload → DB.
// Needs: the KimKim-ERP-API baseline running against PostgreSQL, the web app built with VITE_DATA_MODE=api and
// served with API_PROXY_TARGET pointing at the API. Usage:
//   BASE=http://localhost:4175 DATABASE_URL=postgresql://... node qa/e2e-lead-slice.mjs
// DATABASE_URL is used read-only, to prove persistence independently of the API.
import { createRequire } from 'module';
import { execFileSync } from 'node:child_process';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const base = (process.env.BASE || 'http://localhost:4175').replace(/\/$/, '');
const dbUrl = process.env.DATABASE_URL;
const api = `${base}/api/v1`;
const run = Date.now().toString(36);
const pw = 'Sotasync-QA-2026!';
const results = [];
const ok = (c, m) => { if (!c) throw new Error(m); };
const sql = (q) => execFileSync('psql', [dbUrl, '-At', '-c', q]).toString().trim();

async function call(path, { method = 'GET', token, body, headers = {} } = {}) {
  const r = await fetch(api + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text();
  return { status: r.status, body: text ? JSON.parse(text) : null };
}
const register = async (name) => { const email = `${name}.${run}@qa.sotasync.test`; const r = await call('/auth/register', { method: 'POST', body: { email, displayName: name.toUpperCase() + ' QA', password: pw } }); ok(r.status === 201 || r.status === 200, `register ${r.status} ${JSON.stringify(r.body)}`); return { email, token: r.body.token }; };
async function check(name, fn) {
  try { await fn(); results.push(['PASS', name]); } catch (e) { results.push(['FAIL', `${name} — ${e.message}`]); }
}

// ---- Fixtures created through the public API (synthetic accounts, no real data)
const A = await register('alpha'), B = await register('beta'), V = await register('viewer');
const wsA = (await call('/workspaces', { method: 'POST', token: A.token, body: { name: `Công ty Alpha ${run}` } })).body;
const wsB = (await call('/workspaces', { method: 'POST', token: B.token, body: { name: `Công ty Beta ${run}` } })).body;
const addV = await call(`/workspaces/${wsA.id}/members`, { method: 'POST', token: A.token, body: { email: V.email, role: 'viewer', active: true } });
ok(addV.status === 200, 'add viewer ' + addV.status);

const browser = await chromium.launch();
const pageErrors = [];
const newPage = async () => { const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } }); const p = await ctx.newPage(); p.on('pageerror', (e) => pageErrors.push(String(e))); return p; };
const text = (p) => p.evaluate(() => document.body.innerText);
const login = async (p, who, wsName) => {
  await p.goto(base + '/login', { waitUntil: 'networkidle' });
  await p.fill('#login-email', who.email); await p.fill('#login-password', pw);
  await p.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await p.waitForURL(/\/workspaces/);
  await p.getByRole('button', { name: new RegExp(wsName) }).click();
  await p.waitForURL(/\/app$/);
  await p.getByRole('link', { name: 'Lead', exact: true }).click();
  await p.waitForURL(/\/app\/crm\/leads/);
  await p.waitForLoadState('networkidle');
};
const pa = await newPage();
let leadId;

await check('Unauthenticated access to /app redirects to login', async () => {
  await pa.goto(base + '/app/crm/leads', { waitUntil: 'networkidle' });
  ok(new URL(pa.url()).pathname === '/login', 'url ' + pa.url());
});
await check('Wrong password shows an error and no session', async () => {
  await pa.fill('#login-email', A.email); await pa.fill('#login-password', 'wrong-password-123');
  await pa.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await pa.getByRole('alert').waitFor();
  ok(/không đúng/.test(await text(pa)), 'no error text');
  ok(!(await pa.evaluate(() => sessionStorage.getItem('ss-api-session'))), 'session stored');
});
await check('Login → select tenant → leads page shows the active tenant and empty state', async () => {
  await login(pa, A, wsA.name);
  ok((await pa.getByTestId('active-tenant').innerText()).includes(wsA.name), 'tenant not shown');
  await pa.getByText('Chưa có lead').waitFor();
});
await check('Client validation blocks an invalid lead without calling the API', async () => {
  await pa.getByRole('button', { name: 'Thêm lead' }).first().click();
  await pa.fill('#f-company', 'A');
  await pa.getByRole('button', { name: 'Lưu', exact: true }).click();
  await pa.getByText('Tên công ty cần ít nhất 2 ký tự').waitFor();
  ok(sql(`select count(*) from "Lead" where "tenantId"='${wsA.id}'`) === '0', 'lead written');
});
await check('Create lead: double submit creates exactly one record, persisted in PostgreSQL', async () => {
  await pa.fill('#f-company', 'Thép Việt QA');
  await pa.fill('#f-contactName', 'Nguyễn Văn Kiểm');
  await pa.fill('#f-email', `kiem.${run}@example.com`);
  await pa.selectOption('#f-source', 'Giới thiệu');
  const save = pa.getByRole('button', { name: 'Lưu', exact: true });
  await save.click(); await save.click({ force: true }).catch(() => {}); // second click while pending
  await pa.waitForURL(/\/app\/crm\/leads\/[^/]+$/);
  leadId = decodeURIComponent(new URL(pa.url()).pathname.split('/').pop());
  await pa.getByRole('heading', { name: 'Thép Việt QA' }).waitFor();
  ok(sql(`select count(*) from "Lead" where "tenantId"='${wsA.id}'`) === '1', 'expected exactly 1 lead');
  ok(sql(`select "companyName"||'|'||status||'|'||version from "Lead" where "tenantId"='${wsA.id}' and id='${leadId}'`) === 'Thép Việt QA|new|1', 'db row mismatch');
});
await check('Update lead: new values saved with version 2 and survive reload', async () => {
  await pa.getByRole('button', { name: 'Sửa' }).click();
  await pa.fill('#f-phone', '0903 112 457');
  await pa.fill('#f-notes', 'Quan tâm CRM + ERP');
  await pa.getByRole('button', { name: 'Lưu', exact: true }).click();
  await pa.getByText('Đã cập nhật lead').waitFor();
  await pa.reload({ waitUntil: 'networkidle' });
  const t = await text(pa);
  ok(t.includes('0903 112 457') && t.includes('Quan tâm CRM + ERP'), 'values missing after reload');
  ok(sql(`select version||'|'||(contact->>'phone')||'|'||notes from "Lead" where "tenantId"='${wsA.id}' and id='${leadId}'`) === '2|0903 112 457|Quan tâm CRM + ERP', 'db not updated');
});
await check('Concurrent modification: stale edit shows the conflict banner, nothing overwritten, reload shows the other change', async () => {
  const other = await call(`/leads/${leadId}`, { method: 'PATCH', token: (await pa.evaluate(() => JSON.parse(sessionStorage.getItem('ss-api-session')).token)), headers: { 'If-Match': '"2"' }, body: { notes: 'Sửa từ thiết bị khác' } });
  ok(other.status === 200, 'background update ' + other.status);
  await pa.getByRole('button', { name: 'Sửa' }).click();
  await pa.fill('#f-notes', 'Bản sửa cũ');
  await pa.getByRole('button', { name: 'Lưu', exact: true }).click();
  await pa.locator('[data-state=conflict]').waitFor();
  ok(sql(`select notes from "Lead" where id='${leadId}'`) === 'Sửa từ thiết bị khác', 'stale write overwrote data');
  await pa.getByRole('button', { name: 'Tải lại' }).click();
  await pa.getByText('Sửa từ thiết bị khác').waitFor();
});
await check('Lost response on create: retry reuses the Idempotency-Key, still one new record', async () => {
  await pa.goto(base + '/app/crm/leads', { waitUntil: 'networkidle' });
  let dropped = false;
  await pa.route('**/api/v1/leads', async (route) => {
    if (route.request().method() === 'POST' && !dropped) { dropped = true; await route.fetch(); return route.abort('connectionreset'); }
    return route.continue();
  });
  await pa.getByRole('button', { name: 'Thêm lead' }).first().click();
  await pa.fill('#f-company', 'Logistics Sao Mai QA'); await pa.fill('#f-contactName', 'Trần Thu'); await pa.fill('#f-phone', '0912 345 678');
  const save = pa.getByRole('button', { name: 'Lưu', exact: true });
  await save.click();
  await pa.getByText(/Không kết nối được máy chủ/).waitFor();
  ok(sql(`select count(*) from "Lead" where "tenantId"='${wsA.id}' and "companyName"='Logistics Sao Mai QA'`) === '1', 'server should have created it once');
  await save.click(); // user retries
  await pa.waitForURL(/\/app\/crm\/leads\/[^/]+$/);
  ok(sql(`select count(*) from "Lead" where "tenantId"='${wsA.id}' and "companyName"='Logistics Sao Mai QA'`) === '1', 'retry created a duplicate');
  await pa.unroute('**/api/v1/leads');
});
await check('Cross-tenant: another company cannot list or open the lead (404 → not-found state)', async () => {
  const pb = await newPage();
  await login(pb, B, wsB.name);
  await pb.getByText('Chưa có lead').waitFor();
  await pb.goto(`${base}/app/crm/leads/${encodeURIComponent(leadId)}`, { waitUntil: 'networkidle' });
  await pb.getByText('Không tìm thấy lead').waitFor();
  ok(!(await text(pb)).includes('Thép Việt QA'), 'leaked data');
  await pb.context().close();
});
await check('Viewer role: no create action in UI, API rejects the write (403)', async () => {
  const pv = await newPage();
  await login(pv, V, wsA.name);
  await pv.getByText('Thép Việt QA').waitFor();
  ok(!(await pv.getByRole('button', { name: 'Thêm lead' }).count()), 'create button visible to viewer');
  const token = await pv.evaluate(() => JSON.parse(sessionStorage.getItem('ss-api-session')).token);
  const r = await call('/leads', { method: 'POST', token, headers: { 'Idempotency-Key': crypto.randomUUID() }, body: { companyName: 'Không được tạo', contact: { fullName: 'X' }, source: 'Web', ownerId: 'x' } });
  ok(r.status === 403, 'expected 403, got ' + r.status);
  await pv.context().close();
});
await check('Expired/revoked session returns to login with an explanation', async () => {
  await pa.evaluate(() => { const s = JSON.parse(sessionStorage.getItem('ss-api-session')); s.token = 'kk_revoked'; sessionStorage.setItem('ss-api-session', JSON.stringify(s)); });
  await pa.goto(base + '/app/crm/leads', { waitUntil: 'networkidle' });
  await pa.waitForURL(/\/login/);
  ok(/Phiên làm việc đã kết thúc|Đăng nhập/.test(await text(pa)), 'no login screen');
});
await check('Logout revokes the session on the server', async () => {
  await login(pa, A, wsA.name);
  const token = await pa.evaluate(() => JSON.parse(sessionStorage.getItem('ss-api-session')).token);
  await pa.getByRole('button', { name: 'Đăng xuất' }).click();
  await pa.waitForURL(/\/login/);
  ok((await call('/leads', { token })).status === 401, 'token still valid after logout');
});
await check('No uncaught page errors during the run', async () => { ok(!pageErrors.length, pageErrors.slice(0, 2).join(' | ')); });

await browser.close();
for (const [s, n] of results) console.log(s, n);
const failed = results.filter(([s]) => s === 'FAIL').length;
console.log(`${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);

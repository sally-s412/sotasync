// E2E for developer integrations in api mode, through the browser. The API must run with INTEGRATIONS_SECRET,
// CRON_SECRET and WEBHOOK_ALLOW_PRIVATE=true (CI only: the receiver below listens on 127.0.0.1).
// Flow: owner creates a scoped API key (shown once) → the key reads customers and creates a lead → owner adds a
// webhook → test delivery is received with a valid signature → a business event is delivered by the cron →
// key revoked → refused; jobs page renders; sales cannot open the developer page's data.
//   BASE=http://localhost:4175 DATABASE_URL=postgresql://... CRON_SECRET=... node qa/e2e-integrations-slice.mjs
// DATABASE_URL is used read-only, to prove persistence independently of the API. All data is synthetic.
import { createRequire } from 'module';
import { execFileSync } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { createServer } from 'node:http';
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
const call = async (path, { method = 'GET', token, body, headers = {} } = {}) => {
  const r = await fetch(api + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text(); return { status: r.status, body: t ? JSON.parse(t) : null };
};
const register = async (name) => { const email = `${name}.${run}@qa.sotasync.test`; const r = await call('/auth/register', { method: 'POST', body: { email, displayName: `${name} QA`, password: pw } }); ok(r.status < 300, `register ${r.status}`); return { email, token: r.body.token }; };
let stop = false;
async function check(name, fn) {
  if (stop) { results.push(['SKIP', name]); return; }
  try { await fn(); results.push(['PASS', name]); } catch (e) { results.push(['FAIL', `${name} — ${e.message.split('\n')[0]}`]); stop = true; }
}

const received = [];
const receiver = createServer((req, res) => { let b = ''; req.on('data', (d) => (b += d)); req.on('end', () => { received.push({ headers: req.headers, body: b }); res.writeHead(200); res.end(); }); });
await new Promise((r) => receiver.listen(0, '127.0.0.1', r));
const hookUrl = `http://127.0.0.1:${receiver.address().port}/sotasync`;

const O = await register('owner'), A = await register('agent'), S = await register('sales');
const ws = (await call('/workspaces', { method: 'POST', token: O.token, body: { name: `Công ty Tích hợp ${run}` } })).body;
for (const [who, role] of [[A, 'support'], [S, 'sales']]) ok((await call(`/workspaces/${ws.id}/members`, { method: 'POST', token: O.token, body: { email: who.email, role, active: true } })).status === 200, `add ${role}`);
ok((await call(`/workspaces/${ws.id}/modules`, { method: 'PATCH', token: O.token, body: { modules: ['crm', 'sales', 'care'] } })).status === 200, 'enable care');
// Business data through the API as the owner, so the dashboard has real figures to show.
const ot = (await call(`/workspaces/${ws.id}/select`, { method: 'POST', token: O.token })).body.token;
const me = (await call('/me', { token: ot })).body;
const K = () => ({ 'Idempotency-Key': crypto.randomUUID() });
const cus = (await call('/customers', { method: 'POST', token: ot, headers: K(), body: { name: 'Trường Tiểu học Kiểm Thử', industry: 'Giáo dục', ownerId: me.id, primaryContact: { fullName: 'Phạm Lan', email: `lan.${run}@khach.example` } } })).body;
ok((await call('/opportunities', { method: 'POST', token: ot, headers: K(), body: { customerId: cus.id, title: 'LMS cho 20 lớp', amount: 80000000 } })).status === 201, 'opportunity');

const browser = await chromium.launch();
const pageErrors = [];
const login = async (who) => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage(); p.on('pageerror', (e) => pageErrors.push(String(e)));
  await p.goto(base + '/login', { waitUntil: 'networkidle' });
  await p.fill('#login-email', who.email); await p.fill('#login-password', pw);
  await p.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await p.waitForURL(/\/workspaces/);
  await p.getByRole('button', { name: new RegExp(ws.name) }).click();
  await p.waitForURL(/\/app$/);
  return p;
};
const text = (p) => p.evaluate(() => document.body.innerText);
const drawer = (p) => p.locator('.drawer');
const modal = (p) => p.locator('.modal');
const side = (p, n) => p.locator('.side').getByRole('link', { name: n, exact: true });
const save = async (p) => { await drawer(p).getByRole('button', { name: 'Lưu', exact: true }).click(); await drawer(p).waitFor({ state: 'detached' }); };
let apiKey, hookSecret;

const po = await login(O);
await check('Owner creates a scoped API key; the secret is shown once and is not listed again', async () => {
  await side(po, 'Nhà phát triển').click();
  await po.getByRole('button', { name: 'Tạo khoá' }).click();
  await po.fill('#k-name', 'Đồng bộ website');
  for (const s of ['Xem khách hàng', 'Tạo, sửa khách hàng tiềm năng']) await po.locator('label').filter({ hasText: new RegExp(`^${s}$`) }).locator('input').check();
  await po.locator('form').getByRole('button', { name: 'Tạo khoá' }).click();
  apiKey = (await po.locator('[data-secret]').textContent()).trim();
  ok(/^ssk_[0-9a-f]{12}_/.test(apiKey), 'no key shown');
  await po.getByRole('button', { name: 'Tôi đã lưu' }).click();
  await po.locator('table').getByText('Đồng bộ website').waitFor();
  ok(!(await text(po)).includes(apiKey.split('_')[2]), 'secret visible after dismiss');
  ok(!sql(`select "secretHash" from "ApiKey" where "tenantId"='${ws.id}'`).includes(apiKey.split('_')[2]), 'secret stored in clear');
});
await check('The key reads customers and creates a lead within its scope; quotations are refused', async () => {
  const c = await call('/customers', { token: apiKey });
  ok(c.status === 200 && c.body.items.length === 1, 'read ' + c.status);
  const l = await call('/leads', { method: 'POST', token: apiKey, headers: K(), body: { companyName: 'Từ website', contact: { fullName: 'Lê Na', email: `na.${run}@khach.example` }, source: 'website', ownerId: me.id } });
  ok(l.status === 201, 'lead ' + l.status);
  ok((await call('/quotations', { token: apiKey })).status === 403, 'scope not enforced');
});
await check('Owner adds a webhook; the test delivery arrives with a valid signature', async () => {
  await po.getByRole('button', { name: 'Thêm webhook' }).click();
  await po.fill('#w-url', hookUrl);
  await po.locator('label').filter({ hasText: 'Có khách hàng tiềm năng mới' }).locator('input').check();
  await po.getByRole('button', { name: 'Lưu webhook' }).click();
  hookSecret = (await po.locator('[data-secret]').textContent()).trim();
  ok(hookSecret.startsWith('whsec_'), 'no signing secret');
  await po.getByRole('button', { name: 'Tôi đã lưu' }).click();
  await po.getByRole('button', { name: 'Gửi thử' }).click();
  await po.getByText('Bên nhận đã nhận thư thử').waitFor();
  await po.locator('[data-state="deliveries"] .pill').filter({ hasText: 'Bên nhận đã nhận' }).waitFor();
  const r = received.at(-1); const ts = /t=(\d+)/.exec(r.headers['x-sotasync-signature'])[1];
  ok(r.headers['x-sotasync-signature'] === `t=${ts},v1=${createHmac('sha256', hookSecret).update(`${ts}.${r.body}`).digest('hex')}`, 'bad signature');
});
await check('A new lead is delivered by the scheduled dispatcher with ids only', async () => {
  const n = received.length;
  const l = await call('/leads', { method: 'POST', token: apiKey, headers: K(), body: { companyName: 'Sự kiện webhook', contact: { fullName: 'Hà', email: `ha.${run}@khach.example` }, source: 'website', ownerId: me.id } });
  ok(l.status === 201, 'lead');
  const cron = await fetch(`${api}/internal/cron/webhooks`, { headers: { Authorization: `Bearer ${process.env.CRON_SECRET}` } });
  ok(cron.status === 200, 'cron ' + cron.status);
  ok(received.length > n, 'not delivered');
  const ev = JSON.parse(received.at(-1).body);
  ok(ev.type === 'lead.created' && ev.data.leadId === l.body.id, 'wrong event');
  ok(!received.at(-1).body.includes('@khach.example'), 'contact data in event');
});
await check('Revoking the key stops it immediately', async () => {
  await po.getByRole('button', { name: 'Thu hồi' }).click();
  await modal(po).getByRole('button', { name: 'Thu hồi', exact: true }).click();
  await po.locator('table .pill').filter({ hasText: 'Đã thu hồi' }).waitFor();
  ok((await call('/customers', { token: apiKey })).status === 401, 'revoked key works');
});
await check('Jobs page shows the queues; sales gets no developer data', async () => {
  await side(po, 'Tác vụ nền').click();
  await po.getByText('Webhook chờ gửi').waitFor();
  const ps = await login(S);
  ok(!(await ps.locator('.side').getByRole('link', { name: 'Nhà phát triển' }).count()), 'sales sees developer nav');
  const tok = await ps.evaluate(() => JSON.parse(sessionStorage.getItem('ss-api-session')).token);
  ok((await call('/integrations/api-keys', { token: tok })).status === 403, 'sales lists keys');
});
await check('No uncaught page errors during the run', async () => { ok(!pageErrors.length, pageErrors.slice(0, 2).join(' | ')); });

await browser.close(); receiver.close();
for (const [s, n] of results) console.log(s, n);
const failed = results.filter(([s]) => s !== 'PASS').length;
console.log(`${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);

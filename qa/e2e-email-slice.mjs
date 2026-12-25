// E2E for email in api mode with the provider NOT configured (the CI and local default): a message written from the
// customer page stays queued and the UI never claims it was sent; the outbox shows the honest state; a blocked address
// is recorded as suppressed; a ticket reply can queue an email to the customer's contact. Provider acceptance, retries
// and failures are covered by apps/api/test/email.test.mjs against a local provider stand-in.
//   BASE=http://localhost:4175 DATABASE_URL=postgresql://... node qa/e2e-email-slice.mjs
// DATABASE_URL is used read-only, to prove persistence independently of the API. All data is synthetic.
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

const O = await register('owner'), A = await register('agent'), S = await register('sales');
const ws = (await call('/workspaces', { method: 'POST', token: O.token, body: { name: `Công ty Email ${run}` } })).body;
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
let ticketId;

const ps = await login(S);
await check('Compose from the customer page: queued, not sent, with the provider banner', async () => {
  await ps.goto(`${base}/app/crm/customers/${cus.id}`, { waitUntil: 'networkidle' });
  await ps.getByRole('button', { name: 'Gửi email' }).click();
  ok((await ps.inputValue('#f-to')) === `lan.${run}@khach.example`, 'contact email not prefilled');
  await ps.fill('#f-subject', 'Lịch triển khai LMS');
  await ps.fill('#f-body', 'Kính gửi chị Lan, gửi chị lịch triển khai dự kiến.');
  await drawer(ps).getByRole('button', { name: 'Gửi email', exact: true }).click(); await drawer(ps).waitFor({ state: 'detached' });
  await ps.getByText('Thư đang chờ gửi, chưa được gửi đi').waitFor();
  await ps.locator('.pill').filter({ hasText: 'Đang chờ gửi' }).first().waitFor();
  ok(!(await ps.locator('.pill').filter({ hasText: 'Nhà cung cấp đã nhận' }).count()), 'UI claims the email was sent');
  ok(sql(`select status || ':' || coalesce("providerMessageId",'-') from "EmailMessage" where "tenantId"='${ws.id}'`) === 'queued:-', 'DB state');
});
await check('Outbox lists the message with its real state and the not-configured banner', async () => {
  await side(ps, 'Email đã gửi').click();
  await ps.locator('[data-state="email-not-configured"]').waitFor();
  await ps.getByText('Lịch triển khai LMS').waitFor();
  await ps.locator('table .pill').filter({ hasText: 'Đang chờ gửi' }).waitFor();
});
const po = await login(O);
await check('Owner blocks an address; queued mail to it is withheld; sales cannot manage the list', async () => {
  await side(po, 'Danh sách chặn email').click();
  await po.getByRole('button', { name: 'Chặn địa chỉ' }).click();
  await po.fill('#f-address', `lan.${run}@khach.example`);
  await save(po);
  await po.locator('table').getByText(`lan.${run}@khach.example`).waitFor();
  ok(sql(`select status from "EmailMessage" where "tenantId"='${ws.id}'`) === 'suppressed', 'queued mail not withheld');
  await ps.goto(`${base}/app/admin/email-suppressions`, { waitUntil: 'networkidle' });
  await ps.locator('table').getByText(`lan.${run}@khach.example`).waitFor();
  ok(!(await ps.getByRole('button', { name: 'Chặn địa chỉ' }).count()), 'sales offered blocking');
  ok(!(await ps.getByRole('button', { name: 'Gỡ chặn' }).count()), 'sales offered lifting');
});
await check('Owner lifts the block with a reason; the entry stays as history', async () => {
  await po.getByRole('button', { name: 'Gỡ chặn' }).click();
  await modal(po).locator('#ask-in').fill('Khách đồng ý nhận lại');
  await modal(po).getByRole('button', { name: 'Gỡ chặn', exact: true }).click();
  await modal(po).waitFor({ state: 'detached' });
  await po.locator('table .pill').filter({ hasText: 'Đã gỡ' }).waitFor();
  ok(sql(`select count(*) || ':' || bool_or(active)::text from "EmailSuppression" where "tenantId"='${ws.id}'`) === '1:false', 'history kept');
});
const pa = await login(A);
await check('Ticket reply with "send email": reply recorded, email queued and shown under the reply', async () => {
  const tok = await pa.evaluate(() => JSON.parse(sessionStorage.getItem('ss-api-session')).token);
  const tk = await call('/tickets', { method: 'POST', token: tok, headers: K(), body: { customerId: cus.id, subject: 'Không vào được lớp 3B', description: 'Lỗi khi mở lớp', channel: 'email' } });
  ok(tk.status === 201, 'ticket ' + tk.status); ticketId = tk.body.id;
  await pa.goto(`${base}/app/care/tickets/${ticketId}`, { waitUntil: 'networkidle' });
  await pa.fill('#t-msg', 'Đã cấp lại quyền lớp 3B cho cô');
  await pa.locator('label').filter({ hasText: 'Gửi kèm email cho khách' }).locator('input').check();
  await pa.locator('[data-state="email-not-configured"]').waitFor();
  await pa.getByRole('button', { name: 'Ghi nhận trả lời' }).click();
  await pa.getByText('Đã ghi nhận trả lời và đưa email vào hàng gửi').waitFor();
  await pa.locator('[data-state="ticket-events"] .pill').filter({ hasText: 'Đang chờ gửi' }).waitFor();
  ok(sql(`select status || ':' || subject from "EmailMessage" where "entityId"='${ticketId}'`).startsWith('queued:[TK-'), 'ticket email DB state');
});
await check('No uncaught page errors during the run', async () => { ok(!pageErrors.length, pageErrors.slice(0, 2).join(' | ')); });

await browser.close();
for (const [s, n] of results) console.log(s, n);
const failed = results.filter(([s]) => s !== 'PASS').length;
console.log(`${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);

// E2E for comments with @mentions in api mode, two real accounts (owner, sales): comment with the @ picker → bell
// mention for the owner → open the record → author withdraws. All data is synthetic.
//   BASE=http://localhost:4185 DATABASE_URL=postgresql://... node qa/e2e-comments-slice.mjs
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

const O = await register('owner'), S = await register('sales');
const ws = (await call('/workspaces', { method: 'POST', token: O.token, body: { name: `Công ty Bình luận ${run}` } })).body;
ok((await call(`/workspaces/${ws.id}/members`, { method: 'POST', token: O.token, body: { email: S.email, role: 'sales', active: true } })).status === 200, 'add sales');

const browser = await chromium.launch();
const pageErrors = [];
const login = async (who) => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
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

const po = await login(O), ps = await login(S);
const tokenOf = (p) => p.evaluate(() => JSON.parse(sessionStorage.getItem('ss-api-session')).token);
let custId;
await check('Sales comments on a customer and mentions the owner with the @ picker', async () => {
  const token = await tokenOf(ps);
  const me = (await call('/me', { token })).body;
  const c = await call('/customers', { method: 'POST', token, headers: { 'Idempotency-Key': crypto.randomUUID() }, body: { name: 'Bệnh viện Bình Luận', industry: 'Y tế', ownerId: me.id } });
  ok(c.status === 201, 'customer ' + c.status); custId = c.body.id;
  await ps.goto(`${base}/app/crm/customers/${custId}`, { waitUntil: 'networkidle' });
  await ps.getByText('Chưa có bình luận. Gõ @ để nhắc đồng nghiệp.').waitFor();
  const box = ps.getByLabel('Viết bình luận');
  await box.click();
  await box.pressSequentially('Anh chị xem giúp hợp đồng nhé @own');
  await ps.getByRole('option', { name: 'owner QA' }).waitFor();
  await box.press('Enter');
  ok((await box.inputValue()).endsWith('@owner QA '), 'mention not inserted: ' + await box.inputValue());
  await box.pressSequentially('cảm ơn');
  await ps.getByRole('button', { name: 'Gửi bình luận' }).click();
  await ps.locator('[data-state=comments] .cm-at').filter({ hasText: '@owner QA' }).waitFor();
  const om = sql(`select m.id from "Membership" m join "User" u on u.id=m."userId" where m."tenantId"='${ws.id}' and u.email='${O.email}'`);
  ok(sql(`select array_to_string(mentions, ',') from "Comment" where "entityId"='${custId}'`) === om, 'mention not stored');
});
await check('The owner gets the mention in the bell and opens the customer from it', async () => {
  await po.reload({ waitUntil: 'networkidle' });
  await po.locator('.nb-btn').click();
  const item = po.locator('.nb-item').filter({ hasText: 'đã nhắc đến bạn ở' });
  await item.first().waitFor();
  await item.first().click();
  await po.waitForURL(new RegExp(`/crm/customers/${custId}`));
  await po.locator('[data-state=comments]').getByText('Anh chị xem giúp hợp đồng nhé').waitFor();
  ok(sql(`select count(*) from "EmailMessage" where "tenantId"='${ws.id}' and "entityType"='customer' and "entityId"='${custId}'`) === '1', 'mention email not queued');
});
await check('Only the author can withdraw a comment', async () => {
  ok(!(await po.locator('[data-state=comments]').getByRole('button', { name: 'Xoá' }).count()), 'owner can delete sales comment');
  await ps.locator('[data-state=comments]').getByRole('button', { name: 'Xoá' }).click();
  await modal(ps).getByRole('button', { name: 'Xoá' }).click();
  await ps.getByText('Bình luận đã được xoá.').waitFor();
});
await check('No uncaught page errors during the run', async () => { ok(!pageErrors.length, pageErrors.slice(0, 2).join(' | ')); });
await browser.close();
for (const [s, n] of results) console.log(s, n);
const failed = results.filter(([s]) => s !== 'PASS').length;
console.log(`${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);

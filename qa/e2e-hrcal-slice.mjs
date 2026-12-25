// E2E for public holidays and the team leave calendar in api mode: owner adds holidays (one by hand, the fixed national
// ones by preset) → staff's leave skips the holiday → owner sees it on the calendar; staff sees only their own row.
//   BASE=http://localhost:4185 DATABASE_URL=postgresql://... node qa/e2e-hrcal-slice.mjs
// All data is synthetic.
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
const call = async (path, { method = 'GET', token, body } = {}) => {
  const r = await fetch(api + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text(); return { status: r.status, body: t ? JSON.parse(t) : null };
};
const register = async (name, displayName) => { const email = `${name}.${run}@qa.sotasync.test`; const r = await call('/auth/register', { method: 'POST', body: { email, displayName, password: pw } }); ok(r.status < 300, `register ${r.status}`); return { email, token: r.body.token, displayName }; };
let stop = false;
async function check(name, fn) {
  if (stop) { results.push(['SKIP', name]); return; }
  try { await fn(); results.push(['PASS', name]); } catch (e) { results.push(['FAIL', `${name} — ${e.message.split('\n')[0]}`]); stop = true; }
}
const O = await register('owner', 'Chủ QA'), M = await register('boss', 'Trần Quản Lý'), S = await register('staff', 'Lê Nhân Viên');
const ws = (await call('/workspaces', { method: 'POST', token: O.token, body: { name: `Công ty Lịch nghỉ ${run}` } })).body;
for (const u of [M, S]) ok((await call(`/workspaces/${ws.id}/members`, { method: 'POST', token: O.token, body: { email: u.email, role: 'sales', active: true } })).status === 200, 'add member');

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
const side = (p, n) => p.locator('.side').getByRole('link', { name: n, exact: true });
const drawer = (p) => p.locator('.drawer'), modal = (p) => p.locator('.modal');
const submit = async (p, label) => { await drawer(p).getByRole('button', { name: label, exact: true }).click(); await drawer(p).waitFor({ state: 'detached' }); };


const tokenOf = (p) => p.evaluate(() => JSON.parse(sessionStorage.getItem('ss-api-session')).token);
const iso = (d) => d.toISOString().slice(0, 10);
// Next Monday at least 3 days ahead, and the Tuesday after: two working days of leave.
const mon = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate() + 3));
while (mon.getUTCDay() !== 1) mon.setUTCDate(mon.getUTCDate() + 1);
const tue = new Date(mon.getTime() + 86_400_000);
const wed = new Date(mon.getTime() + 2 * 86_400_000);
const target = `Tháng ${mon.getUTCMonth() + 1}/${mon.getUTCFullYear()}`;
const goMonth = async (p) => { for (let i = 0; i < 3 && (await p.locator('[data-state=cal-month]').innerText()) !== target; i++) await p.getByRole('button', { name: 'Tháng sau' }).click(); };

ok((await call(`/workspaces/${ws.id}/modules`, { method: 'PATCH', token: O.token, body: { modules: ['crm', 'hrm'] } })).status === 200, 'modules');
const po = await login(O);
await check('Owner adds a holiday and the fixed national holidays from the calendar tab', async () => {
  await po.goto(`${base}/app/hr/leave?view=calendar`, { waitUntil: 'networkidle' });
  await po.locator('[data-state=leave-calendar]').waitFor();
  await po.getByRole('button', { name: 'Quản lý ngày lễ' }).click();
  await drawer(po).getByRole('button', { name: 'Năm sau' }).click();
  const y = new Date().getUTCFullYear() + 1;
  await drawer(po).getByRole('button', { name: `Thêm ngày lễ cố định ${y}` }).click();
  await drawer(po).locator('[data-state=holidays]').getByText('Quốc khánh').waitFor();
  await drawer(po).getByRole('button', { name: 'Năm trước' }).click();
  if (mon.getUTCFullYear() !== new Date().getUTCFullYear()) await drawer(po).getByRole('button', { name: 'Năm sau' }).click();
  await drawer(po).locator('#hol-date').fill(iso(wed));
  await drawer(po).locator('#hol-name').fill('Ngày hội công ty');
  await drawer(po).getByRole('button', { name: 'Thêm', exact: true }).click();
  await drawer(po).locator('[data-state=holidays]').getByText('Ngày hội công ty').waitFor();
  ok(sql(`select count(*) from "Holiday" where "tenantId"='${ws.id}'`) === '5', 'holidays not stored');
  await po.keyboard.press('Escape');
});
const ps = await login(S);
await check('Staff asks for Monday–Wednesday; the holiday on Wednesday is not counted', async () => {
  const r = await call('/hr/leave-requests', { method: 'POST', token: await tokenOf(ps), body: { type: 'annual', startDate: iso(mon), endDate: iso(wed) } });
  ok(r.status === 201, 'leave ' + r.status + JSON.stringify(r.body)); ok(r.body.days === 2, 'days ' + r.body.days);
});
await check('Owner sees the pending leave and the holiday on the team calendar', async () => {
  await po.reload({ waitUntil: 'networkidle' });
  await goMonth(po);
  const row = po.locator('[data-state=leave-calendar] tbody tr').filter({ hasText: 'Lê Nhân Viên' });
  await row.locator('.cal-bar.pending').first().waitFor();
  ok((await row.locator('.cal-bar').count()) === 2, 'expected 2 leave days, got ' + await row.locator('.cal-bar').count());
  ok(/Phép năm/.test(await row.locator('.cal-bar').first().getAttribute('title')), 'type not shown to owner');
  ok(await po.locator('[data-state=leave-calendar] thead th.hol[title="Ngày hội công ty"]').count() === 1, 'holiday column missing');
  if (process.env.SHOT) await po.screenshot({ path: process.env.SHOT });
});
await check('Staff sees only themselves (no department or reports) and their own leave type', async () => {
  await ps.goto(`${base}/app/hr/leave`, { waitUntil: 'networkidle' });
  await ps.getByRole('tab', { name: 'Lịch nghỉ' }).click();
  await ps.locator('[data-state=leave-calendar]').waitFor();
  await goMonth(ps);
  const rows = ps.locator('[data-state=leave-calendar] tbody tr');
  await rows.first().locator('.cal-bar').first().waitFor();
  ok((await rows.count()) === 1, 'staff sees ' + await rows.count() + ' rows');
  ok(!(await ps.getByRole('button', { name: 'Quản lý ngày lễ' }).count()), 'staff can manage holidays');
});
await check('No uncaught page errors during the run', async () => { ok(!pageErrors.length, pageErrors.slice(0, 2).join(' | ')); });
await browser.close();
for (const [s, n] of results) console.log(s, n);
const failed = results.filter(([s]) => s !== 'PASS').length;
console.log(`${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);

// E2E for bulk import (customers, products, employees) in api mode, through the browser with a real owner account:
// template download → upload → row errors → clean import, checked in the database.
//   BASE=http://localhost:4185 DATABASE_URL=postgresql://... node qa/e2e-import-slice.mjs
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

const O = await register('owner');
const ws = (await call('/workspaces', { method: 'POST', token: O.token, body: { name: `Công ty Nhập liệu ${run}` } })).body;
ok((await call(`/workspaces/${ws.id}/modules`, { method: 'PATCH', token: O.token, body: { modules: ['crm', 'sales', 'hrm'] } })).status === 200, 'modules');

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
import { writeFileSync, readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const dir = mkdtempSync(join(tmpdir(), 'ss-import-'));
const po = await login(O);
const openImport = async () => { await po.getByRole('button', { name: 'Nhập Excel' }).click(); await drawer(po).waitFor(); };
const choose = (path) => drawer(po).locator('input[type=file]').setInputFiles(path);
const template = async () => { const [dl] = await Promise.all([po.waitForEvent('download'), drawer(po).getByRole('button', { name: 'Tải tệp mẫu' }).click()]); const p = join(dir, dl.suggestedFilename()); await dl.saveAs(p); return p; };

await check('Products: the downloaded template imports as-is (xlsx round trip)', async () => {
  await side(po, 'Sản phẩm').click();
  await openImport();
  const t = await template();
  ok(/^mau-nhap-san-pham\.xlsx$/.test(t.split('/').pop()), 'template name');
  await choose(t);
  await drawer(po).getByText('1 dòng hợp lệ, sẵn sàng nhập.').waitFor();
  await drawer(po).getByRole('button', { name: 'Nhập 1 sản phẩm' }).click();
  await drawer(po).waitFor({ state: 'detached' });
  await po.locator('table').getByText('SVC-IMPL-CRM').waitFor();
  ok(sql(`select type || ':' || "unitPrice" from "Product" where "tenantId"='${ws.id}'`) === 'service:50000000', 'product DB state');
});
await check('Customers: CSV with errors is refused row by row; nothing saved until the file is clean', async () => {
  await side(po, 'Khách hàng').click();
  await openImport();
  const bad = join(dir, 'khach-hang.csv');
  writeFileSync(bad, '\uFEFFTên khách hàng *,Ngành *,Mã số thuế,Người liên hệ,Email,Cột lạ\n"Công ty Ánh Dương, chi nhánh 1",Bán lẻ,0312345678,Lê Bình,binh@anhduong.example,x\nNhà sách Minh Khai,,0312345678,Hà My,sai-email,y\n');
  await choose(bad);
  await drawer(po).getByText('1/2 dòng có lỗi').waitFor();
  const t = await drawer(po).innerText();
  ok(t.includes('Bỏ qua các cột không dùng: Cột lạ'), 'ignored column note');
  for (const s of ['Ngành', 'Mã số thuế', 'Email', 'Trùng mã số thuế với dòng 2']) ok(t.includes(s), 'missing error ' + s);
  ok(await drawer(po).getByRole('button', { name: 'Nhập', exact: true }).isDisabled(), 'import enabled with errors');
  ok(sql(`select count(*) from "Customer" where "tenantId"='${ws.id}'`) === '0', 'saved before clean');
  const good = join(dir, 'khach-hang-2.csv');
  writeFileSync(good, 'Tên khách hàng;Ngành;Mã số thuế;Người liên hệ;Email\n"Công ty Ánh Dương, chi nhánh 1";Bán lẻ;0312345678;Lê Bình;binh@anhduong.example\nNhà sách Minh Khai;Bán lẻ;;;\n');
  await choose(good);
  await drawer(po).getByRole('button', { name: 'Nhập 2 khách hàng' }).click();
  await drawer(po).waitFor({ state: 'detached' });
  await po.locator('table').getByRole('link', { name: 'Công ty Ánh Dương, chi nhánh 1' }).waitFor();
  ok(sql(`select count(*) from "Customer" where "tenantId"='${ws.id}'`) === '2', 'customer count');
  ok(sql(`select "primaryContact"->>'email' from "Customer" where "taxCode"='0312345678' and "tenantId"='${ws.id}'`) === 'binh@anhduong.example', 'contact email');
});
await check('Employees: template import creates the profile and its department', async () => {
  await po.goto(`${base}/app/hr/employees`, { waitUntil: 'networkidle' });
  await openImport();
  await choose(await template());
  await drawer(po).getByRole('button', { name: 'Nhập 1 nhân viên' }).click();
  await drawer(po).waitFor({ state: 'detached' });
  await po.locator('table').getByText('Phạm Thu Trang').waitFor();
  ok(sql(`select e."annualLeaveDays"::int || ':' || d.name from "Employee" e join "Department" d on d.id=e."departmentId" where e.email='trang.pham@congty.vn' and e."tenantId"='${ws.id}'`) === '12:Kế toán', 'employee DB state');
});
await check('No uncaught page errors during the run', async () => { ok(!pageErrors.length, pageErrors.join(' | ')); });
await browser.close();
for (const [s, n] of results) console.log(`${s} ${n}`);
const passed = results.filter((r) => r[0] === 'PASS').length;
console.log(`${passed}/${results.length} passed`);
process.exit(passed === results.length ? 0 : 1);

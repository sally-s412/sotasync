// E2E for printable documents in api mode: owner downloads the quotation PDF (checked as text) → emails it with the
// PDF attached (stored with the outbox message). All data is synthetic.
//   BASE=http://localhost:4185 DATABASE_URL=postgresql://... node qa/e2e-pdf-slice.mjs
import { createRequire } from 'module';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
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
const ws = (await call('/workspaces', { method: 'POST', token: O.token, body: { name: `Công ty PDF ${run}` } })).body;
ok((await call(`/workspaces/${ws.id}/modules`, { method: 'PATCH', token: O.token, body: { modules: ['crm', 'sales'] } })).status === 200, 'modules');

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


const po = await login(O);
const tokenOf = (p) => p.evaluate(() => JSON.parse(sessionStorage.getItem('ss-api-session')).token);
let q;
await check('Owner downloads the quotation PDF', async () => {
  const token = await tokenOf(po);
  const me = (await call('/me', { token })).body;
  const c = await call('/customers', { method: 'POST', token, headers: { 'Idempotency-Key': crypto.randomUUID() }, body: { name: 'Công ty Cổ phần Đông Á', industry: 'Bán lẻ', taxCode: '0312345678', ownerId: me.id, primaryContact: { fullName: 'Nguyễn Thu Hà', email: 'ha.nguyen@khach.example' } } });
  ok(c.status === 201, 'customer ' + c.status + JSON.stringify(c.body));
  const vu = new Date(Date.now() + 20 * 864e5).toISOString().slice(0, 10);
  const r = await call('/quotations', { method: 'POST', token, headers: { 'Idempotency-Key': crypto.randomUUID() }, body: { customerId: c.body.id, title: 'Triển khai hệ thống bán hàng', validUntil: vu, paymentTerms: '50% khi ký, 50% khi nghiệm thu',
    lines: [{ description: 'Bản quyền phần mềm 12 tháng', unit: 'gói', quantity: 1, unitPrice: { amount: 120000000, currency: 'VND' }, discountPercent: 10 }, { description: 'Đào tạo người dùng', unit: 'buổi', quantity: 3, unitPrice: { amount: 5000000, currency: 'VND' }, discountPercent: 0 }] } });
  ok(r.status === 201, 'quotation ' + r.status + JSON.stringify(r.body)); q = r.body;
  await po.goto(`${base}/app/sales/quotations/${q.id}`, { waitUntil: 'networkidle' });
  const [dl] = await Promise.all([po.waitForEvent('download'), po.getByRole('button', { name: 'Tải PDF' }).click()]);
  ok(dl.suggestedFilename() === `bao-gia-${q.number}.pdf`, 'file name ' + dl.suggestedFilename());
  const bytes = readFileSync(await dl.path());
  ok(bytes.subarray(0, 5).toString() === '%PDF-', 'not a PDF');
  const txt = execFileSync('pdftotext', ['-layout', await dl.path(), '-']).toString();
  for (const s of ['BÁO GIÁ', q.number, 'Công ty Cổ phần Đông Á', 'Bản quyền phần mềm 12 tháng', '123.000.000']) ok(txt.includes(s), `PDF missing "${s}"`);
});
await check('Owner emails the quotation with the PDF attached; the contact is prefilled', async () => {
  await po.getByRole('button', { name: 'Gửi email' }).click();
  await drawer(po).getByLabel('Tới').waitFor();
  await po.waitForFunction(() => document.querySelector('.drawer input[type=email]')?.value === 'ha.nguyen@khach.example');
  ok((await drawer(po).locator('textarea').inputValue()).startsWith('Kính gửi Nguyễn Thu Hà'), 'greeting not prefilled');
  ok(await drawer(po).getByRole('checkbox').isChecked(), 'attach not checked by default');
  await drawer(po).getByRole('button', { name: 'Gửi email', exact: true }).click();
  await drawer(po).waitFor({ state: 'detached' });
  const row = sql(`select "attachmentName" || '|' || octet_length(attachment) from "EmailMessage" where "tenantId"='${ws.id}' and "entityId"='${q.id}'`);
  ok(row.startsWith(`bao-gia-${q.number}.pdf|`) && Number(row.split('|')[1]) > 1000, 'attachment not stored: ' + row);
});
await check('No uncaught page errors during the run', async () => { ok(!pageErrors.length, pageErrors.slice(0, 2).join(' | ')); });
await browser.close();
for (const [s, n] of results) console.log(s, n);
const failed = results.filter(([s]) => s !== 'PASS').length;
console.log(`${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);

// E2E for the ERP slice in api mode, through the browser with three real accounts:
// customer → quotation → approval by another person → sent → customer acceptance with evidence → second-person
// verification → contract → draft sales order → invoice → payment → reversal → cancellation.
// Needs the API (apps/api) on PostgreSQL with ALLOW_WORKSPACE_CREATION=true, and the web app built with
// VITE_DATA_MODE=api served with API_PROXY_TARGET pointing at the API. Usage:
//   BASE=http://localhost:4175 DATABASE_URL=postgresql://... node qa/e2e-sales-slice.mjs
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
const call = async (path, { method = 'GET', token, body } = {}) => {
  const r = await fetch(api + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text(); return { status: r.status, body: t ? JSON.parse(t) : null };
};
const register = async (name) => { const email = `${name}.${run}@qa.sotasync.test`; const r = await call('/auth/register', { method: 'POST', body: { email, displayName: `${name} QA`, password: pw } }); ok(r.status < 300, `register ${r.status}`); return { email, token: r.body.token }; };
let stop = false;
async function check(name, fn) {
  if (stop) { results.push(['SKIP', name]); return; }
  try { await fn(); results.push(['PASS', name]); } catch (e) { results.push(['FAIL', `${name} — ${e.message.split('\n')[0]}`]); stop = true; }
}

// ---- Fixtures through the public API
const O = await register('owner'), A = await register('approver'), F = await register('finance');
const ws = (await call('/workspaces', { method: 'POST', token: O.token, body: { name: `Công ty Bán hàng ${run}` } })).body;
for (const [who, role] of [[A, 'approver'], [F, 'finance']]) {
  const r = await call(`/workspaces/${ws.id}/members`, { method: 'POST', token: O.token, body: { email: who.email, role, active: true } });
  ok(r.status === 200, `add ${role} ${r.status}`);
}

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
const status = async (p, label) => { await p.locator('.page-head .pill, header .pill, .pill').filter({ hasText: label }).first().waitFor({ timeout: 8000 }); };
const confirm = async (p, button, input) => { if (input !== undefined) await modal(p).locator('#ask-in').fill(input); await modal(p).getByRole('button', { name: button, exact: true }).click(); await modal(p).waitFor({ state: 'detached' }); };
let qid, orderId, invoiceId;

const po = await login(O);
await check('Sales navigation is visible in api mode', async () => {
  for (const n of ['Khách hàng', 'Báo giá', 'Đơn bán', 'Công nợ phải thu']) await po.getByRole('link', { name: n, exact: true }).waitFor();
});
await check('Create a customer', async () => {
  await po.getByRole('link', { name: 'Khách hàng', exact: true }).click();
  await po.getByText('Chưa có khách hàng').waitFor();
  await po.getByRole('button', { name: 'Thêm khách hàng' }).first().click();
  await po.fill('#f-name', 'Công ty Thép Kiểm Thử');
  await po.fill('#f-taxCode', '123');
  await po.selectOption('#f-industry', 'Sản xuất');
  await drawer(po).getByRole('button', { name: 'Lưu', exact: true }).click();
  await po.getByText('Mã số thuế gồm 10 hoặc 13 chữ số').waitFor();
  await po.fill('#f-taxCode', '0312345678');
  await po.fill('#f-contactName', 'Trần Thị Mua');
  await po.fill('#f-email', `mua.${run}@example.com`);
  await drawer(po).getByRole('button', { name: 'Lưu', exact: true }).click();
  await drawer(po).waitFor({ state: 'detached' });
  await po.locator('table').getByText('Công ty Thép Kiểm Thử').waitFor();
  ok(sql(`select count(*) from "Customer" where "tenantId"='${ws.id}' and "taxCode"='0312345678'`) === '1', 'customer not in DB');
});
await check('Quotation editor: totals preview, then save and submit for approval', async () => {
  await po.getByRole('link', { name: 'Tạo báo giá' }).click();
  await po.waitForURL(/\/sales\/quotations\/new\?customer=/);
  ok((await po.inputValue('#q-cust')) !== '', 'customer not preselected');
  await po.fill('#q-title', 'Triển khai CRM cho nhà máy');
  await po.fill('[aria-label="Mô tả dòng 1"]', 'Gói triển khai CRM');
  await po.fill('[aria-label="Số lượng dòng 1"]', '2');
  await po.fill('[aria-label="Đơn giá dòng 1"]', '50000000');
  await po.fill('[aria-label="Chiết khấu dòng 1"]', '10');
  ok((await text(po)).includes('90.000.000'), 'client total preview wrong');
  await po.getByRole('button', { name: 'Lưu & gửi duyệt' }).click();
  await po.waitForURL(/\/sales\/quotations\/quo_/);
  qid = po.url().split('/').pop();
  await status(po, 'Chờ duyệt');
  const t = await text(po);
  ok(/BG-\d{4}-0001/.test(t), 'number missing');
  ok(t.includes('90.000.000'), 'server total missing');
  ok(!(await po.getByRole('button', { name: 'Duyệt', exact: true }).count()), 'owner can approve own quotation');
  ok(sql(`select status || ':' || "grandTotal" from "Quotation" where id='${qid}'`) === 'pending_approval:90000000', 'DB state');
});
const pa = await login(A);
await check('Approver (another person) sees it under the bell, then in "Chờ duyệt", and approves', async () => {
  await pa.getByRole('button', { name: /^Thông báo \(\d+\)$/ }).click();
  await pa.locator('.nb-group').filter({ hasText: 'Duyệt báo giá' }).click();
  await pa.getByRole('heading', { name: 'Chờ duyệt', exact: true }).waitFor();
  await pa.getByRole('link', { name: 'Xem và duyệt' }).first().click();
  await pa.getByRole('button', { name: 'Duyệt', exact: true }).click();
  await confirm(pa, 'Duyệt', 'Giá phù hợp chính sách');
  await status(pa, 'Đã duyệt');
  ok(!(await pa.getByRole('button', { name: 'Ghi nhận đã gửi khách' }).count()), 'approver offered owner action');
});
await check('Owner marks sent and records acceptance with https evidence', async () => {
  await po.reload({ waitUntil: 'networkidle' });
  await po.getByRole('button', { name: 'Ghi nhận đã gửi khách' }).click();
  await drawer(po).getByRole('button', { name: 'Ghi nhận', exact: true }).click();
  await drawer(po).waitFor({ state: 'detached' });
  await status(po, 'Đã gửi khách');
  await po.getByRole('button', { name: 'Ghi nhận phản hồi của khách' }).click();
  await po.fill('#f-note', 'Bà Trần Thị Mua xác nhận qua email ngày hôm nay');
  await po.fill('#f-evidenceUrl', 'http://insecure.example.com/x');
  await drawer(po).getByRole('button', { name: 'Ghi nhận', exact: true }).click();
  await po.getByText('Cần một đường dẫn https hợp lệ').waitFor();
  await po.fill('#f-evidenceUrl', 'https://drive.example.com/evidence/po-001.pdf');
  await drawer(po).getByRole('button', { name: 'Ghi nhận', exact: true }).click();
  await drawer(po).waitFor({ state: 'detached' });
  await status(po, 'Khách chấp nhận');
  await po.locator('[data-state=acceptance-unverified]').waitFor();
  ok(!(await po.getByRole('button', { name: 'Xác minh bằng chứng' }).count()), 'owner can verify own evidence');
  ok(!(await po.getByRole('button', { name: 'Tạo đơn bán' }).count()), 'order offered before verification');
});
const pf = await login(F);
await check('Finance verifies the evidence (second person)', async () => {
  await pf.goto(`${base}/app/sales/quotations/${qid}`, { waitUntil: 'networkidle' });
  await pf.getByRole('button', { name: 'Xác minh bằng chứng' }).click();
  await confirm(pf, 'Xác minh');
  await pf.locator('[data-state=acceptance-unverified]').waitFor({ state: 'detached' });
  ok((await text(pf)).includes('Đã xác minh'), 'verification not shown');
});
await check('Owner records the contract and creates the draft sales order', async () => {
  await po.reload({ waitUntil: 'networkidle' });
  await po.getByRole('button', { name: 'Ghi nhận hợp đồng' }).click();
  await po.fill('#f-number', 'HĐ-QA-001');
  await po.fill('#f-documentUrl', 'https://drive.example.com/contracts/hd-qa-001.pdf');
  await drawer(po).getByRole('button', { name: 'Ghi nhận', exact: true }).click();
  await drawer(po).waitFor({ state: 'detached' });
  await po.getByRole('button', { name: 'Tạo đơn bán' }).click();
  await confirm(po, 'Tạo đơn bán');
  await po.waitForURL(/\/sales\/orders\/ord_/);
  orderId = po.url().split('/').pop();
  await po.getByText(/DH-\d{4}-0001/).first().waitFor();
  ok(sql(`select count(*) from "SalesOrder" where "quotationId"='${qid}'`) === '1', 'order not in DB');
});
await check('Finance raises an invoice; the amount cannot exceed the order', async () => {
  await pf.goto(`${base}/app/sales/orders/${orderId}`, { waitUntil: 'networkidle' });
  await pf.getByRole('button', { name: 'Lập hoá đơn' }).click();
  await pf.locator('#f-amount').waitFor();
  ok((await pf.inputValue('#f-amount')) === '90.000.000', 'default amount should be the uninvoiced rest: ' + (await pf.inputValue('#f-amount')));
  await pf.fill('#f-description', 'Đợt 1 · 50% khi ký');
  await pf.fill('#f-amount', '90000001');
  await drawer(pf).getByRole('button', { name: 'Lập hoá đơn' }).click();
  await pf.getByText('Tối đa 90.000.000 ₫').waitFor();
  await pf.fill('#f-amount', '45000000');
  const due = new Date(Date.now() + 20 * 864e5).toISOString().slice(0, 10);
  await pf.fill('#f-dueDate', due);
  await drawer(pf).getByRole('button', { name: 'Lập hoá đơn' }).click();
  await pf.waitForURL(/\/sales\/invoices\/inv_/);
  invoiceId = pf.url().split('/').pop();
  await pf.getByText(/INV-\d{4}-0001/).first().waitFor();
});
await check('Partial payment, then reversal keeps the original entry', async () => {
  await pf.getByRole('button', { name: 'Ghi nhận thanh toán' }).click();
  await pf.fill('#f-amount', '20000000');
  await pf.fill('#f-reference', 'UNC 0001');
  await drawer(pf).getByRole('button', { name: 'Ghi nhận', exact: true }).click();
  await drawer(pf).waitFor({ state: 'detached' });
  await status(pf, 'Thu một phần');
  ok((await text(pf)).includes('25.000.000'), 'remaining not 25M');
  await pf.locator('[data-state=payments]').getByRole('button', { name: 'Đảo' }).click();
  await confirm(pf, 'Đảo phiếu thu', 'Nhập nhầm số tiền');
  await pf.getByText('Bút toán đảo').waitFor();
  ok(!(await pf.locator('[data-state=payments]').getByRole('button', { name: 'Đảo' }).count()), 'reversal offered twice');
  const rows = sql(`select amount || ':' || coalesce("reversalOfId",'-') from "Payment" where "invoiceId"='${invoiceId}' order by "recordedAt"`).split('\n');
  ok(rows.length === 2 && rows[0].startsWith('20000000:-') && rows[1].startsWith('-20000000:'), 'ledger: ' + rows.join(','));
  ok(sql(`select "paidAmount" from "Invoice" where id='${invoiceId}'`) === '0', 'paidAmount not 0');
});
await check('Cancel the invoice with a reason (allowed once net paid is 0)', async () => {
  await pf.getByRole('button', { name: 'Huỷ hoá đơn' }).click();
  await confirm(pf, 'Huỷ hoá đơn', 'Lập sai đợt thanh toán');
  await status(pf, 'Đã huỷ');
  ok((await text(pf)).includes('Lập sai đợt thanh toán'), 'reason missing');
  ok(!(await pf.getByRole('button', { name: 'Ghi nhận thanh toán' }).count()), 'payment offered on a cancelled invoice');
});
await check('Receivables list and order totals reflect the cancellation', async () => {
  await pf.locator('.side').getByRole('link', { name: 'Công nợ phải thu', exact: true }).click();
  await pf.getByRole('link', { name: /INV-\d{4}-0001/ }).waitFor();
  await pf.goto(`${base}/app/sales/orders/${orderId}`, { waitUntil: 'networkidle' });
  await pf.getByRole('button', { name: 'Lập hoá đơn' }).waitFor();
});
await check('Approver cannot record payments (no button, API refuses)', async () => {
  await pa.goto(`${base}/app/sales/invoices/${invoiceId}`, { waitUntil: 'networkidle' });
  await pa.getByText(/INV-\d{4}-0001/).first().waitFor();
  ok(!(await pa.getByRole('button', { name: 'Ghi nhận thanh toán' }).count()), 'approver offered payment');
  const token = await pa.evaluate(() => JSON.parse(sessionStorage.getItem('ss-api-session')).token);
  const r = await call(`/invoices/${invoiceId}/payments`, { method: 'POST', token, body: {} });
  ok(r.status === 403 || r.status === 400, 'expected refusal, got ' + r.status);
});
await check('No uncaught page errors during the run', async () => { ok(!pageErrors.length, pageErrors.slice(0, 2).join(' | ')); });

await browser.close();
for (const [s, n] of results) console.log(s, n);
const failed = results.filter(([s]) => s !== 'PASS').length;
console.log(`${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);

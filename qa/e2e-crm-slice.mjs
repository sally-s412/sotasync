// E2E for the catalogue + pipeline slice in api mode, through the browser with two real accounts (owner, sales):
// product catalogue (owner only) → customer → opportunity → activity done with a result → quotation from a catalogue
// product → opportunity won (closed) → product deactivated and gone from the picker. Same setup as e2e-sales-slice.mjs:
//   BASE=http://localhost:4175 DATABASE_URL=postgresql://... node qa/e2e-crm-slice.mjs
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

const O = await register('owner'), S = await register('sales');
const ws = (await call('/workspaces', { method: 'POST', token: O.token, body: { name: `Công ty CRM ${run}` } })).body;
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
let oppId, productId;

const po = await login(O);
await check('Catalogue and pipeline navigation is visible', async () => {
  for (const n of ['Khách hàng', 'Cơ hội', 'Hoạt động', 'Sản phẩm', 'Báo giá']) await side(po, n).waitFor();
});
await check('Owner adds a product (SKU validated, normalised to upper case)', async () => {
  await side(po, 'Sản phẩm').click();
  await po.getByText('Chưa có sản phẩm').waitFor();
  await po.getByRole('button', { name: 'Thêm sản phẩm' }).click();
  await po.fill('#f-name', 'Triển khai CRM gói chuẩn');
  await po.fill('#f-sku', 'có dấu');
  await po.fill('#f-unit', 'gói');
  await po.fill('#f-price', '45000000');
  await drawer(po).getByRole('button', { name: 'Lưu', exact: true }).click();
  await po.getByText('SKU gồm chữ, số và dấu gạch ngang').waitFor();
  await po.fill('#f-sku', 'svc-crm-std');
  await save(po);
  await po.locator('table').getByText('SVC-CRM-STD').waitFor();
  productId = sql(`select id from "Product" where "tenantId"='${ws.id}' and sku='SVC-CRM-STD'`);
  ok(productId.startsWith('prd_'), 'product not in DB');
});
const ps = await login(S);
await check('Sales sees the catalogue read-only', async () => {
  await side(ps, 'Sản phẩm').click();
  await ps.locator('table').getByText('SVC-CRM-STD').waitFor();
  ok(!(await ps.getByRole('button', { name: 'Thêm sản phẩm' }).count()), 'sales offered product creation');
  ok(!(await ps.getByRole('button', { name: 'Ngừng bán' }).count()), 'sales offered deactivate');
});
await check('Sales creates a customer and an opportunity from the customer page', async () => {
  const token = await ps.evaluate(() => JSON.parse(sessionStorage.getItem('ss-api-session')).token);
  const me = (await call('/me', { token })).body;
  const c = await call('/customers', { method: 'POST', token, headers: { 'Idempotency-Key': crypto.randomUUID() }, body: { name: 'Bệnh viện Kiểm Thử', industry: 'Y tế', ownerId: me.id } });
  ok(c.status === 201, 'customer ' + c.status);
  await side(ps, 'Khách hàng').click();
  await ps.locator('table').getByRole('link', { name: 'Bệnh viện Kiểm Thử' }).click();
  await ps.waitForURL(/\/crm\/customers\/cus_/);
  await ps.getByText('Chưa có cơ hội.').waitFor();
  await ps.getByRole('button', { name: 'Thêm cơ hội' }).click();
  ok(await ps.locator('#f-customerId').isDisabled(), 'customer should be fixed');
  await ps.fill('#f-title', 'Phần mềm CRM 3 khoa');
  await ps.fill('#f-amount', '135000000');
  await save(ps);
  await ps.getByRole('link', { name: 'Phần mềm CRM 3 khoa' }).waitFor();
  oppId = sql(`select id from "Opportunity" where "tenantId"='${ws.id}'`);
  ok(sql(`select stage || ':' || amount from "Opportunity" where id='${oppId}'`) === 'new:135000000', 'DB state');
});
await check('Opportunity moves through stages; activity planned and completed with a result', async () => {
  await ps.getByRole('link', { name: 'Phần mềm CRM 3 khoa' }).click();
  await ps.waitForURL(/\/crm\/opportunities\/opp_/);
  await ps.locator('.flow li').filter({ hasText: 'Đề xuất' }).getByRole('button', { name: 'Chuyển tới' }).click();
  await ps.locator('.pill').filter({ hasText: 'Đề xuất' }).first().waitFor();
  await ps.getByRole('button', { name: 'Thêm hoạt động' }).click();
  await ps.fill('#f-subject', 'Demo cho ban giám đốc');
  await ps.selectOption('#f-kind', 'meeting');
  await save(ps);
  await ps.getByText('Demo cho ban giám đốc').waitFor();
  await ps.getByRole('button', { name: 'Hoàn thành', exact: true }).click();
  await modal(ps).getByRole('button', { name: 'Hoàn thành', exact: true }).click();
  await modal(ps).getByText(/Bắt buộc|Vui lòng/).first().waitFor({ timeout: 3000 }).catch(() => {});
  ok(await modal(ps).count(), 'completed without a result');
  await modal(ps).locator('#ask-in').fill('Đồng ý nhận báo giá');
  await modal(ps).getByRole('button', { name: 'Hoàn thành', exact: true }).click();
  await modal(ps).waitFor({ state: 'detached' });
  await ps.getByText('Đồng ý nhận báo giá').waitFor();
  ok(sql(`select status || ':' || coalesce("opportunityId",'') from "Activity" where "tenantId"='${ws.id}'`) === `done:${oppId}`, 'activity DB state');
});
await check('Quotation line picks the catalogue product (description, unit, price filled)', async () => {
  await ps.getByRole('button', { name: 'Lập báo giá' }).click();
  await ps.waitForURL(/\/sales\/quotations\/new\?customer=/);
  await ps.fill('#q-title', 'CRM cho 3 khoa');
  await ps.selectOption('[aria-label="Sản phẩm dòng 1"]', productId);
  ok((await ps.inputValue('[aria-label="Mô tả dòng 1"]')) === 'Triển khai CRM gói chuẩn', 'description not filled');
  await ps.fill('[aria-label="Số lượng dòng 1"]', '3');
  ok((await text(ps)).includes('135.000.000'), 'total preview');
  await ps.getByRole('button', { name: 'Lưu nháp' }).click();
  await ps.waitForURL(/\/sales\/quotations\/quo_/);
  ok(sql(`select l->>'productId' from "Quotation", jsonb_array_elements(lines) l where "tenantId"='${ws.id}'`) === productId, 'productId not stored');
});
await check('Opportunity marked won is closed for edits', async () => {
  await ps.goto(`${base}/app/crm/opportunities/${oppId}`, { waitUntil: 'networkidle' });
  await ps.getByRole('button', { name: 'Thắng', exact: true }).click();
  await modal(ps).getByRole('button', { name: 'Đánh dấu thắng' }).click();
  await modal(ps).waitFor({ state: 'detached' });
  await ps.locator('.pill').filter({ hasText: 'Thắng' }).first().waitFor();
  ok(!(await ps.getByRole('button', { name: 'Thua', exact: true }).count()), 'closed opportunity still editable');
  const token = await ps.evaluate(() => JSON.parse(sessionStorage.getItem('ss-api-session')).token);
  const r = await call(`/opportunities/${oppId}`, { method: 'PATCH', token, headers: { 'If-Match': '"3"' }, body: { stage: 'lost', lostReason: 'price' } });
  ok(r.status === 409 && r.body.code === 'OPPORTUNITY_CLOSED', `expected 409, got ${r.status}`);
  await side(ps, 'Cơ hội').click();
  await ps.getByText('100%', { exact: true }).first().waitFor();
});
await check('Pipeline board: move a card, lose with a reason, export the list to Excel', async () => {
  const token = await ps.evaluate(() => JSON.parse(sessionStorage.getItem('ss-api-session')).token);
  const custId = sql(`select id from "Customer" where "tenantId"='${ws.id}' limit 1`);
  const o = await call('/opportunities', { method: 'POST', token, headers: { 'Idempotency-Key': crypto.randomUUID() }, body: { customerId: custId, title: 'Bảo trì năm 2027', amount: 20000000 } });
  ok(o.status === 201, 'opp ' + o.status);
  await ps.goto(`${base}/app/crm/opportunities`, { waitUntil: 'networkidle' });
  const card = ps.locator('.kcard').filter({ hasText: 'Bảo trì năm 2027' });
  ok((await card.innerText()).includes('10%'), 'stage default probability on card');
  await card.locator('select.kmove').selectOption('proposal');
  await ps.locator('section.kcol[aria-label="Đề xuất"] .kcard').filter({ hasText: 'Bảo trì năm 2027' }).waitFor();
  ok(sql(`select stage from "Opportunity" where id='${o.body.id}'`) === 'proposal', 'stage not saved');
  await ps.locator('section.kcol[aria-label="Đề xuất"] .kcard').filter({ hasText: 'Bảo trì năm 2027' }).locator('select.kmove').selectOption('lost');
  await ps.locator('#f-lostReason').selectOption('competitor');
  await ps.fill('#f-lostNote', 'Đối thủ báo giá thấp hơn');
  await save(ps);
  await ps.locator('section.kcol[aria-label="Thua"] .kcard').filter({ hasText: 'Chọn đối thủ' }).waitFor();
  ok(sql(`select stage || ':' || "lostReason" || ':' || "lostNote" from "Opportunity" where id='${o.body.id}'`) === 'lost:competitor:Đối thủ báo giá thấp hơn', 'lost reason not saved');
  await ps.getByRole('button', { name: 'Danh sách' }).click();
  const [dl] = await Promise.all([ps.waitForEvent('download'), ps.getByRole('button', { name: 'Xuất Excel' }).click()]);
  ok(/^co-hoi-\d{4}-\d{2}-\d{2}\.xlsx$/.test(dl.suggestedFilename()), 'file name ' + dl.suggestedFilename());
  const buf = await (await import('node:fs/promises')).readFile(await dl.path());
  ok(buf[0] === 0x50 && buf[1] === 0x4b, 'not a zip/xlsx');
});
await check('Owner deactivates the product; it leaves the quotation picker', async () => {
  await side(po, 'Sản phẩm').click();
  await po.getByRole('button', { name: 'Ngừng bán' }).click();
  await po.locator('table .pill').filter({ hasText: 'Ngừng bán' }).waitFor();
  await ps.goto(`${base}/app/sales/quotations/new`, { waitUntil: 'networkidle' });
  await ps.locator('#q-title').waitFor();
  ok(!(await ps.locator('[aria-label="Sản phẩm dòng 1"]').count()), 'inactive product still offered');
});
await check('No uncaught page errors during the run', async () => { ok(!pageErrors.length, pageErrors.slice(0, 2).join(' | ')); });

await browser.close();
for (const [s, n] of results) console.log(s, n);
const failed = results.filter(([s]) => s !== 'PASS').length;
console.log(`${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);

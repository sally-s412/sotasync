// End-to-end QA for SotaSync (dev tool, not shipped). Usage: npm run build && npx vite preview --port 4173 & BASE=http://localhost:4173 node qa/run-qa.mjs
import { createRequire } from 'module';
import fs from 'fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const base = (process.env.BASE || 'http://localhost:4173').replace(/\/$/, '');
const out = process.env.OUT || 'qa/screens';
fs.mkdirSync(out, { recursive: true });

const ROUTES = ['/', '/demo', '/app', '/app/profile', '/app/preferences', '/app/notifications',
  '/app/crm/leads', '/app/crm/opportunities', '/app/crm/accounts', '/app/crm/accounts/a-thep', '/app/crm/contacts', '/app/crm/activities', '/app/crm/calendar', '/app/crm/reports',
  '/app/erp/products', '/app/erp/quotes', '/app/erp/quotes/new', '/app/erp/approvals', '/app/erp/orders', '/app/erp/receivables', '/app/erp/payments', '/app/erp/tickets',
  '/app/dash/executive', '/app/dash/sales', '/app/dash/finance', '/app/dash/operations',
  '/app/hrm', '/app/hrm/employees', '/app/hrm/departments', '/app/hrm/org', '/app/hrm/leave',
  '/app/ai', '/app/ai/compose', '/app/ai/review', '/app/ai/outbox', '/app/ai/automations', '/app/ai/history', '/app/ai/settings',
  '/app/admin/tenant', '/app/admin/users', '/app/admin/roles', '/app/admin/audit', '/app/admin/integrations', '/app/admin/settings',
  '/app/edu/workspace', '/app/edu/inquiries', '/app/edu/inquiries/q-linh', '/app/edu/pipeline', '/app/edu/applications', '/app/edu/follow-ups', '/app/edu/programs', '/app/edu/dashboard', '/app/edu/reports'];
const FORBIDDEN = /\b(PoC|Prototype|Mock|Fixture|Preview|Sprint|Internal QA|FE Complete|API Not Connected|Under Development|Pending Development)\b|Mô phỏng|giả lập|Bản xem trước|Techfest|Đang phát triển|dữ liệu minh hoạ|Đã gửi email|đã gửi thành công/;

const results = [];
const errs = [];
const ok = (c, m) => { if (!c) throw new Error(m); };
async function check(name, fn) {
  errs.length = 0;
  try { await fn(); ok(!errs.length, 'console: ' + errs.slice(0, 2).join(' | ')); results.push(['PASS', name]); }
  catch (e) { results.push(['FAIL', name, String(e.message).split('\n')[0]]); }
}
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
const p = await ctx.newPage();
p.on('pageerror', (e) => errs.push(e.message));
p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
const go = async (path) => { await p.goto(base + path, { waitUntil: 'networkidle' }); await p.waitForTimeout(350); };
const body = () => p.locator('body').innerText();
const dialog = () => p.locator('[role=dialog]').last();
const reset = async () => { await go('/'); await p.evaluate(() => localStorage.clear()); };
const asUser = async (name) => { await go('/demo'); await p.getByRole('button', { name: new RegExp(name) }).first().click(); await p.waitForTimeout(400); };

await reset();
for (const r of ROUTES) {
  await check(`Route renders: ${r}`, async () => {
    await go(r);
    const t = await body();
    ok(!/Đã xảy ra lỗi|Something went wrong/.test(t), 'error boundary');
    const bad = t.match(FORBIDDEN); ok(!bad, `forbidden label "${bad?.[0]}"`);
  });
}

await check('Landing: products menu opens and closes with Escape', async () => {
  await go('/');
  await p.click('#nav-trigger-products');
  ok(await p.isVisible('#menu-products'), 'menu not visible');
  await p.keyboard.press('Escape');
  ok(!(await p.isVisible('#menu-products')), 'menu still visible');
});

await check('Landing: consultation form never fakes success without an endpoint', async () => {
  await go('/');
  await p.fill('#cs-fullName', 'Nguyễn Văn Test');
  await p.fill('#cs-org', 'Công ty Test');
  await p.fill('#cs-email', 'test@example.com');
  await p.fill('#cs-phone', '0901234567');
  await p.check('#cs-consent');
  await p.click('.cs-submit');
  await p.waitForTimeout(400);
  const t = await body();
  ok(!/Đã gửi yêu cầu của bạn/.test(t), 'claimed success');
  ok(/chưa được gửi đi|đã được gửi|Đã gửi yêu cầu/.test(t) || !!process.env.VITE_CONSULT_ENDPOINT, 'no honest state shown');
});

await check('Demo entry: counselor lands on admissions workspace and cannot open ERP', async () => {
  await reset(); await asUser('^Tư vấn tuyển sinh');
  ok(p.url().endsWith('/app/edu/workspace'), 'url ' + p.url());
  ok((await body()).includes('Nguyễn An'), 'name missing');
  await go('/app/erp/quotes');
  ok(/chưa có quyền/.test(await body()), 'guard not shown');
});

await check('Quote approval → AI email → queued (never “sent”)', async () => {
  await reset(); await asUser('^Ban giám đốc');
  await go('/app/erp/approvals/AP-0142');
  await p.getByRole('button', { name: 'Duyệt', exact: true }).click();
  await dialog().getByRole('button', { name: 'Duyệt', exact: true }).click();
  await p.waitForURL(/\/app\/erp\/quotes\/BG-2026-0142$/);
  ok(/Đã duyệt/.test(await body()), 'quote not approved');
  await p.getByRole('button', { name: 'Soạn email gửi khách' }).click();
  await p.waitForURL(/\/app\/ai\/compose\//);
  await p.getByRole('button', { name: 'Duyệt nội dung' }).click();
  await p.getByRole('button', { name: 'Xác minh người nhận' }).click();
  await p.waitForTimeout(500);
  await p.getByRole('button', { name: 'Xác nhận gửi' }).first().click();
  await dialog().getByRole('button', { name: 'Xác nhận gửi' }).click();
  await p.waitForTimeout(500);
  const t = await body();
  ok(/hàng đợi/i.test(t), 'not queued');
  ok(!/Đã gửi email|đã gửi thành công/.test(t), 'claims sent');
  await p.screenshot({ path: `${out}/ai-queued.png` });
});

await check('Record partial payment on invoice updates balance', async () => {
  await go('/app/erp/receivables/INV-2026-0415');
  const before = await body();
  await p.getByRole('button', { name: 'Ghi nhận thanh toán' }).first().click();
  const amt = dialog().getByLabel(/Số tiền/);
  await amt.fill('500000000');
  await dialog().getByRole('button', { name: 'Ghi nhận', exact: true }).click();
  await p.waitForTimeout(500);
  const after = await body();
  ok(before !== after && /500\.000\.000/.test(after), 'payment not shown');
});

await check('Role matrix toggles a permission and audit records it', async () => {
  await go('/app/admin/roles');
  const cb = p.getByRole('checkbox', { name: /Nhân viên kinh doanh: Dashboard · Tài chính/ });
  const was = await cb.isChecked();
  await cb.click(); await p.waitForTimeout(300);
  ok((await cb.isChecked()) !== was, 'checkbox unchanged');
  await go('/app/admin/audit');
  ok(/Cấp quyền|Thu hồi quyền/.test(await body()), 'no audit entry');
});

await check('HR user sees only HR-relevant suggestions and no ERP/CRM navigation', async () => {
  await reset(); await asUser('^Nhân sự');
  await go('/app');
  const t = await body();
  ok(!/Báo giá BG-|hoá đơn/.test(t), 'shows sales/finance suggestions');
  ok(!(await p.locator('nav >> text=ERP Lite').count()), 'ERP nav visible');
});

for (const [name, vp] of [['mobile', { width: 390, height: 844 }], ['tablet', { width: 834, height: 1112 }]]) {
  await check(`Responsive ${name}: no horizontal overflow on key pages`, async () => {
    await p.setViewportSize(vp);
    for (const r of ['/', '/app', '/app/crm/leads', '/app/erp/quotes/BG-2026-0142', '/app/edu/inquiries']) {
      await go(r);
      const w = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      ok(w <= 1, `${r} overflows by ${w}px`);
      await p.screenshot({ path: `${out}/${name}${r.replace(/\//g, '_') || '_root'}.png` });
    }
    await p.setViewportSize({ width: 1440, height: 900 });
  });
}

await check('Dark mode renders app and landing', async () => {
  await reset(); await p.evaluate(() => localStorage.setItem('ss-theme', 'dark'));
  await go('/');
  ok((await p.evaluate(() => document.documentElement.dataset.theme)) === 'dark', 'theme not applied');
  await p.screenshot({ path: `${out}/landing-dark.png` });
  await go('/app/dash/executive');
  await p.screenshot({ path: `${out}/exec-dark.png` });
  await p.evaluate(() => localStorage.setItem('ss-theme', 'light'));
});

await b.close();
const fails = results.filter((r) => r[0] === 'FAIL');
for (const r of results) if (r[0] === 'FAIL' || process.env.VERBOSE) console.log(r.join(' · '));
console.log(`\n${results.length - fails.length}/${results.length} passed`);
process.exit(fails.length ? 1 : 0);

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
  '/app/admin/tenant', '/app/admin/users', '/app/admin/roles', '/app/admin/audit', '/app/admin/integrations', '/app/admin/settings', '/app/admin/developers', '/app/erp/sla', '/app/ai/runs', '/app/ai/runs/RUN-2026-0412',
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

await check('P1: acceptance needs evidence; recorder cannot verify; another role verifies; contract gate; order created', async () => {
  await reset(); await asUser('^Kinh doanh');
  await go('/app/erp/quotes/BG-2026-0149');
  await p.getByRole('button', { name: 'Ghi nhận khách chấp nhận' }).click();
  await dialog().getByRole('button', { name: 'Ghi nhận', exact: true }).click();
  await p.waitForTimeout(400);
  ok(/Tham chiếu|kiểm tra các trường/i.test(await dialog().innerText()), 'evidence not required');
  await dialog().getByLabel(/Tham chiếu/).fill('Email 20/12 từ khách xác nhận');
  await dialog().getByRole('button', { name: 'Ghi nhận', exact: true }).click();
  await p.waitForSelector('[data-state=acceptance-unverified]');
  ok(!(await p.getByRole('button', { name: 'Xác minh bằng chứng' }).count()), 'recorder can verify');
  ok(await p.getByRole('button', { name: 'Tạo đơn bán' }).isDisabled(), 'order allowed before verification');
  ok(/○/.test(await p.locator('[data-state=order-prereq]').innerText()), 'checklist not shown');
  await asUser('^Kế toán');
  await go('/app/erp/quotes/BG-2026-0149');
  await p.getByRole('button', { name: 'Xác minh bằng chứng' }).click();
  await dialog().getByRole('button', { name: 'Xác minh', exact: true }).click();
  await p.waitForTimeout(400);
  ok(/Đã xác minh/.test(await body()), 'not verified');
  await asUser('^Kinh doanh');
  await go('/app/erp/quotes/BG-2026-0149');
  if (await p.getByRole('button', { name: 'Ghi nhận hợp đồng' }).count() && await p.getByRole('button', { name: 'Tạo đơn bán' }).isDisabled()) {
    await p.getByRole('button', { name: 'Ghi nhận hợp đồng' }).click();
    await dialog().getByLabel(/Số hợp đồng/).fill('HĐ-DD-2026-007');
    await dialog().getByRole('button', { name: 'Ghi nhận', exact: true }).click();
    await p.waitForTimeout(400);
  }
  await p.getByRole('button', { name: 'Tạo đơn bán' }).click();
  await dialog().getByRole('button', { name: 'Tạo đơn bán' }).click();
  await p.waitForURL(/\/app\/erp\/orders\/SO-/);
  await p.screenshot({ path: `${out}/p1-order-created.png` });
});

await check('P1: rejected evidence → resubmit → back to unverified', async () => {
  await reset(); await asUser('^Kinh doanh');
  await go('/app/erp/quotes/BG-2026-0145');
  await p.getByRole('button', { name: 'Ghi nhận khách chấp nhận' }).click();
  await dialog().getByLabel(/Tham chiếu/).fill('PO-NV-889');
  await dialog().getByRole('button', { name: 'Ghi nhận', exact: true }).click();
  await p.waitForSelector('[data-state=acceptance-unverified]');
  await asUser('^Ban giám đốc');
  await go('/app/erp/quotes/BG-2026-0145');
  await p.getByRole('button', { name: 'Từ chối bằng chứng' }).click();
  await dialog().getByRole('textbox').fill('PO chưa có chữ ký người có thẩm quyền');
  await dialog().getByRole('button', { name: 'Từ chối', exact: true }).click();
  await p.waitForSelector('[data-state=acceptance-rejected]');
  await asUser('^Kinh doanh');
  await go('/app/erp/quotes/BG-2026-0145');
  await p.getByRole('button', { name: 'Bổ sung bằng chứng' }).click();
  await dialog().getByLabel(/Tham chiếu/).fill('PO-NV-889 (bản có ký)');
  await dialog().getByRole('button', { name: 'Gửi xác minh' }).click();
  await p.waitForSelector('[data-state=acceptance-unverified]');
});

await check('P1: approval history lists rounds with decision and reason', async () => {
  await go('/app/erp/quotes/BG-2026-0139');
  const t = await p.locator('[data-state=approval-history]').innerText();
  ok(/Lượt 1/.test(t) && /Yêu cầu sửa/.test(t) && /Chiết khấu triển khai 12%/.test(t), 'history incomplete: ' + t.slice(0, 120));
});

await check('P1: payment reversal keeps the original, adds a negative entry and restores the balance', async () => {
  await reset(); await asUser('^Kế toán');
  await go('/app/erp/receivables/INV-2026-0402');
  const before = await p.locator('.kpis').innerText();
  await p.getByRole('button', { name: 'Đảo bút toán' }).first().click();
  await dialog().getByRole('textbox').fill('Ghi nhận nhầm hoá đơn');
  await dialog().getByRole('button', { name: 'Đảo bút toán' }).click();
  await p.waitForTimeout(500);
  const t = await body();
  ok(/PT-2026-0303/.test(t) && /Đã đảo/.test(t) && /Bút toán đảo/.test(t), 'original or reversal missing');
  ok(!(await p.getByRole('button', { name: 'Đảo bút toán' }).count()), 'can reverse twice');
  ok(before !== await p.locator('.kpis').innerText() && /86\.000\.000/.test(await p.locator('.kpis').innerText()), 'balance not restored');
  await p.screenshot({ path: `${out}/p1-reversal.png` });
});

await check('P2: SLA edit is saved and new ticket due time follows it', async () => {
  await reset(); await asUser('^Ban giám đốc');
  await go('/app/erp/sla');
  await p.getByRole('button', { name: 'Chỉnh sửa SLA' }).click();
  await dialog().getByLabel('Khẩn cấp · xử lý').fill('6');
  await dialog().getByRole('button', { name: 'Lưu', exact: true }).click();
  await p.waitForTimeout(400);
  ok(/6 giờ/.test(await p.locator('[data-state=sla-targets]').innerText()), 'sla not saved');
  await p.getByRole('button', { name: 'Chỉnh sửa SLA' }).click();
  await dialog().getByLabel('Khẩn cấp · phản hồi').fill('8');
  await dialog().getByRole('button', { name: 'Lưu', exact: true }).click();
  await p.waitForTimeout(300);
  ok(/xử lý phải ≥/.test(await dialog().innerText()), 'invalid sla accepted');
});

await check('P2: suppressed address fails recipient verification', async () => {
  await reset(); await asUser('^Ban giám đốc');
  await go('/app/ai/settings');
  ok((await p.locator('[data-state=suppressions] tbody tr').count()) === 2, 'seed suppressions missing');
  await go('/app/erp/approvals/AP-0142');
  await p.getByRole('button', { name: 'Duyệt', exact: true }).click();
  await dialog().getByRole('button', { name: 'Duyệt', exact: true }).click();
  await p.waitForURL(/\/app\/erp\/quotes\/BG-2026-0142$/);
  await p.getByRole('button', { name: 'Soạn email gửi khách' }).click();
  await p.waitForURL(/\/app\/ai\/compose\//);
  const composeUrl = p.url().replace(base, '');
  const email = await p.evaluate(() => JSON.parse(localStorage.getItem('ss-db-v3')).messages[0].to.email);
  await go('/app/ai/settings');
  await p.getByRole('button', { name: 'Thêm địa chỉ' }).click();
  await dialog().getByLabel('Email').fill(email);
  await dialog().getByRole('button', { name: 'Chặn gửi' }).click();
  await p.waitForTimeout(400);
  await go(composeUrl);
  await p.getByRole('button', { name: 'Duyệt nội dung' }).click();
  await p.getByRole('button', { name: 'Xác minh người nhận' }).click();
  await p.waitForTimeout(500);
  const st = await p.evaluate(() => JSON.parse(localStorage.getItem('ss-db-v3')).messages[0]);
  ok(st.status === 'reviewed' && st.checks.some((c) => c.id === 'suppression' && !c.pass), 'suppressed address passed: ' + st.status);
  ok(/Bị chặn/.test(await body()), 'block reason not shown');
});

await check('P2: API key shown once, stored as last 4 only, revocable', async () => {
  await go('/app/admin/developers');
  ok(/Bản demo không gửi dữ liệu/.test(await p.locator('[data-state=delivery-log-empty]').innerText()), 'delivery log claim');
  await p.getByRole('button', { name: 'Tạo khoá' }).click();
  await dialog().getByLabel(/Tên khoá/).fill('Kết nối kho');
  await dialog().getByRole('button', { name: 'Tạo khoá' }).click();
  await p.waitForSelector('[data-state=secret-once]');
  const secret = (await p.locator('code.secret').innerText()).trim();
  ok(/^ss_demo_[A-Za-z0-9]{32}$/.test(secret), 'bad key ' + secret);
  const stored = await p.evaluate(() => localStorage.getItem('ss-db-v3'));
  ok(!stored.includes(secret), 'full key persisted');
  await p.getByRole('button', { name: 'Tôi đã lưu, đóng lại' }).click();
  ok(!(await p.locator('code.secret').count()), 'secret still shown');
  await p.getByRole('button', { name: 'Thu hồi' }).first().click();
  await dialog().getByRole('button', { name: 'Thu hồi' }).click();
  await p.waitForTimeout(300);
  ok((await p.getByText(/Đã thu hồi/).count()) >= 2, 'not revoked');
});

await check('P2: webhook rejects http/localhost, accepts https', async () => {
  await p.getByRole('button', { name: 'Thêm webhook' }).click();
  await dialog().getByLabel(/Địa chỉ nhận/).fill('http://localhost:3000/hook');
  await dialog().getByRole('button', { name: 'Lưu', exact: true }).click();
  await p.waitForTimeout(300);
  ok(/https/.test(await dialog().innerText()), 'http accepted');
  await dialog().getByLabel(/Địa chỉ nhận/).fill('https://hooks.example.com/sotasync');
  await dialog().getByRole('button', { name: 'Lưu', exact: true }).click();
  await p.waitForSelector('[data-state=webhooks]');
  ok(/Khoá ký webhook/.test(await body()), 'signing secret not shown once');
});

await check('P2: AI run waiting step approved by a person; failed run retried as a new run', async () => {
  await go('/app/ai/runs/RUN-2026-0412');
  await p.waitForSelector('[data-state=run-waiting]');
  await p.getByRole('button', { name: 'Duyệt bước' }).click();
  await dialog().getByRole('button', { name: 'Duyệt', exact: true }).click();
  await p.waitForTimeout(400);
  const t = await p.locator('[data-state=run-steps]').innerText();
  ok(/hàng đợi/.test(t) && /chưa có xác nhận giao nhận/.test(t), 'claims delivery or not approved');
  await go('/app/ai/runs/RUN-2026-0410');
  await p.getByRole('button', { name: 'Chạy lại' }).click();
  await p.waitForTimeout(300);
  await go('/app/ai/runs');
  ok(/RUN-2026-0413/.test(await body()), 'retry run missing');
});

await check('Role matrix toggles a permission and audit records it', async () => {
  await reset(); await asUser('^Ban giám đốc');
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

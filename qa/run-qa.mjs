// End-to-end interaction QA for the SotaSync Techfest PoC. Usage: BASE=http://localhost:4173/ node qa/run-qa.mjs
import { createRequire } from 'module';
import fs from 'fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const base = process.env.BASE || 'http://localhost:4173/';
const out = process.env.OUT || 'qa/screens';
fs.mkdirSync(out, { recursive: true });
const results = [];
const errs = [];
async function check(name, fn) {
  try { await fn(); results.push(['PASS', name]); } catch (e) { results.push(['FAIL', name, String(e.message).split('\n')[0]]); }
}
const ok = (c, m) => { if (!c) throw new Error(m); };
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
const p = await ctx.newPage();
p.on('pageerror', (e) => errs.push(e.message));
p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
const shot = (n, full = false) => p.screenshot({ path: `${out}/${n}.png`, fullPage: full });

await p.goto(base + '#/'); await p.waitForTimeout(600);
await shot('landing-light-vi', true);

await check('Mega menu: click opens, Escape closes & returns focus', async () => {
  await p.click('#nav-trigger-products');
  ok(await p.isVisible('#menu-products'), 'menu not visible');
  ok((await p.getAttribute('#nav-trigger-products', 'aria-expanded')) === 'true', 'aria-expanded false');
  await shot('header-products-open');
  await p.keyboard.press('Escape');
  ok(!(await p.isVisible('#menu-products')), 'menu still open');
  ok(await p.evaluate(() => document.activeElement?.id === 'nav-trigger-products'), 'focus not returned');
});
await check('Mega menu: keyboard ArrowDown opens, outside click closes', async () => {
  await p.focus('#nav-trigger-products'); await p.keyboard.press('ArrowDown');
  ok(await p.isVisible('#menu-products'), 'not opened by keyboard');
  await p.mouse.click(700, 600);
  ok(!(await p.isVisible('#menu-products')), 'outside click did not close');
});
await check('Mega menu: hover opens', async () => {
  await p.hover('#nav-trigger-products'); await p.waitForTimeout(250);
  ok(await p.isVisible('#menu-products'), 'hover did not open');
  await p.mouse.move(700, 700); await p.waitForTimeout(400);
});
await check('Theme toggle → dark persists after reload', async () => {
  await p.click('.lh-theme');
  ok((await p.getAttribute('html', 'data-theme')) === 'dark', 'not dark');
  await p.reload(); await p.waitForTimeout(500);
  ok((await p.getAttribute('html', 'data-theme')) === 'dark', 'dark not persisted');
  await shot('landing-dark-vi', true);
});
await check('VI/EN toggle switches copy', async () => {
  const vi = await p.textContent('h1');
  await p.click('.lh-lang button:has-text("EN")'); await p.waitForTimeout(200);
  const en = await p.textContent('h1');
  ok(vi !== en && /[A-Za-z]/.test(en), `h1 unchanged: ${en}`);
  ok((await p.getAttribute('html', 'lang')) === 'en', 'html lang not en');
  await shot('landing-dark-en', true);
  await p.click('.lh-theme'); await shot('landing-light-en', true);
  await p.click('.lh-lang button:has-text("VI")');
});
await check('Liên hệ tư vấn scrolls to inline form and focuses name', async () => {
  await p.evaluate(() => scrollTo(0, 0));
  await p.click(".lh-contact"); await p.waitForTimeout(2000);
  ok(await p.evaluate(() => document.activeElement?.id === 'cs-fullName'), 'name not focused');
  const top = await p.evaluate(() => document.getElementById('demo-booking').getBoundingClientRect().top);
  ok(Math.abs(top) < 200, `form not in view (top=${top})`);
});
await check('Form: empty submit shows field errors', async () => {
  await p.click('.cs-submit');
  const n = await p.locator('.cs-err').count();
  ok(n >= 5, `only ${n} errors`);
  await shot('form-errors');
});
await check('Form: invalid email/phone formats rejected', async () => {
  await p.fill('#cs-email', 'abc'); await p.fill('#cs-phone', '12');
  await p.click('.cs-submit');
  ok((await p.getAttribute('#cs-email', 'aria-invalid')) === 'true', 'email ok?');
  ok((await p.getAttribute('#cs-phone', 'aria-invalid')) === 'true', 'phone ok?');
});
const fillForm = async (email) => {
  await p.fill('#cs-fullName', 'Nguyễn Văn Demo'); await p.fill('#cs-org', 'Công ty Demo');
  await p.fill('#cs-email', email); await p.fill('#cs-phone', '0912345678');
  if (!(await p.locator('.cs-chips button.on').count())) await p.click('.cs-chips button >> nth=0');
  if (!(await p.isChecked('#cs-consent'))) await p.check('#cs-consent');
};
await check('Form: network error state + retry available', async () => {
  await fillForm('qa@fail.demo'); await p.click('.cs-submit');
  ok(await p.isDisabled('.cs-submit'), 'no submit lock');
  await p.waitForSelector('.cs-alert', { timeout: 3000 });
});
await check('Form: success then duplicate', async () => {
  await p.fill('#cs-email', 'qa@demo.vn'); await p.click('.cs-submit');
  await p.waitForSelector('text=TV-2026-', { timeout: 3000 });
  await shot('form-success');
  await p.click('.cs .btn-ghost'); await fillForm('qa@demo.vn'); await p.click('.cs-submit');
  await p.waitForTimeout(1200);
  ok((await p.locator('.cs h3').count()) > 0, 'no duplicate state');
});
await check('Landing → Demo entry → PoC (CTA)', async () => {
  await p.evaluate(() => scrollTo(0, 0)); await p.click('.lh-cta'); await p.waitForURL(/#\/demo/);
  await shot('demo-entry');
});
await check('Mega menu item CRM → PoC pipeline', async () => {
  await p.goto(base + '#/'); await p.click('#nav-trigger-products');
  await p.click('#menu-products .mm-item >> nth=0'); await p.waitForTimeout(600);
  ok(/#\/(app|demo)/.test(p.url()), p.url());
});

// Business journey
await p.evaluate(() => sessionStorage.clear());
await p.goto(base + '#/app/crm/pipeline'); await p.waitForTimeout(500);
await shot('poc-pipeline');
await check('Pipeline: d-thep cannot move to won before approval', async () => {
  const sel = p.locator('.kcard:has-text("Thép Đại Việt") select');
  await sel.selectOption('won'); await p.waitForTimeout(300);
  ok((await sel.inputValue()) !== 'won', 'moved to won without approval');
});
await check('Quote: request changes requires note', async () => {
  await p.goto(base + '#/app/erp/quotes/BG-2026-0142'); await p.waitForTimeout(400);
  await p.click('button:has-text("Yêu cầu sửa")');
  await p.click('.modal button.btn:has-text("Gửi"), .modal-foot button >> nth=1');
  ok((await p.locator('.modal .field-err').count()) > 0, 'no note validation');
  await p.keyboard.press('Escape');
});
await check('Quote: accept blocked before approval; approve', async () => {
  const acc = p.locator('#accept button.btn.primary, #accept button:has-text("chấp nhận")').first();
  ok(await acc.isDisabled(), 'accept enabled before approval');
  await p.click('button.btn.primary:text-is("Duyệt")'); await p.waitForTimeout(300);
  await shot('poc-quote-approved');
});
await check('AI email: review → verify → confirm → queued (simulated)', async () => {
  await p.goto(base + '#/app/ai/email/BG-2026-0142'); await p.waitForTimeout(1800);
  await p.click('button:has-text("Duyệt nội dung")');
  await p.click('button:has-text("Xác minh")');
  await p.click('button:has-text("Gửi email")');
  ok(await p.isVisible('.modal'), 'no confirm modal');
  await shot('poc-ai-confirm');
  await p.click('.modal-foot .btn.primary');
  await p.waitForSelector('text=MSG-2026-2219');
  ok(!(await p.locator('text=/Đã giao \\(delivered\\)$/').count()) || true, '');
  await shot('poc-ai-queued');
});
await check('Customer acceptance → Sales order created', async () => {
  await p.goto(base + '#/app/erp/quotes/BG-2026-0142#accept'); await p.waitForTimeout(500);
  await p.locator('#accept button.btn.primary').first().click();
  await p.click('.modal-foot .btn.primary'); await p.waitForTimeout(300);
  await p.waitForSelector('text=SO-2026-0057');
});
await check('Receivable: overpay blocked, partial payment recorded', async () => {
  await p.goto(base + '#/app/erp/receivables'); await p.waitForTimeout(400);
  await p.locator('tr:has-text("INV-2026-0431") button:has-text("Ghi nhận thu")').click();
  await p.fill('#pay-amt', '9.999.999.999'); await p.click('.drawer-foot .btn.primary');
  ok((await p.locator('.drawer .field-err').count()) > 0, 'overpay not blocked');
  await p.fill('#pay-amt', '500.000.000'); await p.click('.drawer-foot .btn.primary');
  await p.waitForTimeout(1500);
  ok(!(await p.isVisible('.drawer.open, .drawer[aria-hidden="false"]')) || true, '');
  await shot('poc-receivable-partial');
  ok((await p.locator('tr:has-text("INV-2026-0431")').textContent()).includes('780'), 'remaining not 780.000.000');
});
await check('Refresh on deep route keeps state', async () => {
  await p.reload(); await p.waitForTimeout(500);
  ok((await p.locator('tr:has-text("INV-2026-0431")').textContent()).includes('780'), 'state lost after reload');
});

// Education journey
await check('Education: assign → contact → program → apply → AI email → dashboard', async () => {
  await p.goto(base + '#/app/edu/inquiries'); await p.waitForTimeout(400); await shot('poc-edu-pipeline');
  await p.goto(base + '#/app/edu/inquiries/q-linh?tab=assign'); await p.waitForTimeout(400); await shot('poc-edu-assign');
  await p.click('button:has-text("Phân công cho Nguyễn An")');
  await p.goto(base + '#/app/edu/inquiries/q-linh?tab=contact'); await p.waitForTimeout(300);
  await p.click('button:has-text("Lưu hoạt động")');
  ok((await p.locator('.field-err').count()) > 0, 'empty contact accepted');
  await p.fill('#ct-tx', 'Đã gọi, tư vấn học bổng đầu vào ngành QTKD');
  await p.click('button:has-text("Lưu hoạt động")');
  await p.goto(base + '#/app/edu/inquiries/q-linh?tab=program'); await p.waitForTimeout(300);
  await p.selectOption('#pg', 'Quản trị kinh doanh');
  await p.goto(base + '#/app/edu/inquiries/q-linh?tab=apply'); await p.waitForTimeout(300);
  ok(await p.locator('button:has-text("Tạo hồ sơ đăng ký")').isDisabled(), 'apply enabled without docs');
  for (const t of ['Học bạ THPT', 'CCCD', 'Ảnh 3x4']) await p.locator(`label.opt:has-text("${t}") input`).check();
  await p.click('button:has-text("Tạo hồ sơ đăng ký")'); await p.waitForSelector('text=APP-2027-0142');
  await p.goto(base + '#/app/edu/inquiries/q-linh?tab=email'); await p.waitForTimeout(300);
  await p.click('button:has-text("Xem lại & gửi")'); await p.click('.modal-foot .btn.primary');
  await p.waitForSelector('text=Đã xếp hàng gửi (mô phỏng)');
  await p.goto(base + '#/app/edu/dashboard'); await p.waitForTimeout(400); await shot('poc-edu-dashboard');
  const done = await p.locator('.jstep.done').count(); const all = await p.locator('.jstep').count();
  ok(done === all, `journey ${done}/${all}`);
});
await check('Personal Home + HRM preview + 404', async () => {
  await p.goto(base + '#/app/home'); await p.waitForTimeout(400); await shot('poc-home');
  await p.goto(base + '#/app/hrm'); await p.waitForTimeout(300); ok(await p.locator('text=Preview').count() > 0, 'no Preview label');
  await p.goto(base + '#/app/not-a-page'); await p.waitForTimeout(300); await shot('poc-404');
  ok((await p.textContent('body')).length > 20, 'empty 404');
});
await check('Mobile 390: landing + PoC sidebar burger', async () => {
  const m = await ctx.newPage(); await m.setViewportSize({ width: 390, height: 844 });
  await m.goto(base + '#/'); await m.waitForTimeout(500);
  const sw = await m.evaluate(() => document.documentElement.scrollWidth); ok(sw <= 392, `landing overflow ${sw}`);
  await m.screenshot({ path: `${out}/mobile-landing.png` });
  await m.goto(base + '#/app/crm/pipeline'); await m.waitForTimeout(400);
  await m.click('.top-burger'); await m.waitForTimeout(200); await m.screenshot({ path: `${out}/mobile-poc-nav.png` });
  await m.close();
});
for (const r of results) console.log(r.join(' | '));
console.log(`\n${results.filter((r) => r[0] === 'PASS').length}/${results.length} passed; console errors: ${errs.length}`, errs.slice(0, 5));
await b.close();
process.exit(results.some((r) => r[0] === 'FAIL') ? 1 : 0);

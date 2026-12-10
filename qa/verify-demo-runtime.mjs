// Runtime checks for the Demo that the main QA suite does not cover explicitly (dev tool, not shipped).
// Usage: npm run build && npm run preview -- --port 4173 & BASE=http://localhost:4173 node qa/verify-demo-runtime.mjs
// Checks: hard-reload deep links (SPA fallback), static assets, unknown route, persistence of a mutation
// across reload, role switching and persistence of the active demo user, and demo data reset.
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const base = (process.env.BASE || 'http://localhost:4173').replace(/\/$/, '');
const KEY = 'ss-db-v3';

const results = [];
const ok = (c, m) => { if (!c) throw new Error(m); };
const browser = await chromium.launch();
const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errs = [];
p.on('pageerror', (e) => errs.push(String(e)));
const go = async (path) => { await p.goto(base + path, { waitUntil: 'networkidle' }); };
const body = () => p.evaluate(() => document.body.innerText);
const db = () => p.evaluate((k) => JSON.parse(localStorage.getItem(k) || 'null'), KEY);
async function check(name, fn) {
  errs.length = 0;
  try { await fn(); ok(!errs.length, 'page error: ' + errs[0]); results.push(['PASS', name]); }
  catch (e) { results.push(['FAIL', name + ' — ' + e.message]); }
}
const asUser = async (label) => { await go('/demo'); await p.getByRole('button', { name: new RegExp(label) }).first().click(); await p.waitForTimeout(400); };

for (const path of ['/app/crm/leads', '/app/erp/quotes', '/app/edu/inquiries/q-linh', '/app/admin/roles', '/demo']) {
  await check(`Hard reload deep link ${path} returns the SPA (HTTP 200, app renders)`, async () => {
    const r = await p.goto(base + path, { waitUntil: 'networkidle' });
    ok(r.status() === 200, 'status ' + r.status());
    ok((await body()).trim().length > 50, 'empty page');
    await p.reload({ waitUntil: 'networkidle' });
    ok(new URL(p.url()).pathname === path, 'redirected to ' + p.url());
  });
}

await check('Static assets are served as files, not rewritten to index.html', async () => {
  const r = await p.request.get(base + '/favicon.svg');
  ok(r.status() === 200 && /svg/.test(r.headers()['content-type'] || ''), 'favicon ' + r.status() + ' ' + r.headers()['content-type']);
});

await check('Unknown route shows the not-found page, not a blank screen', async () => {
  await go('/khong-ton-tai-xyz');
  ok(/404|Không tìm thấy|not found/i.test(await body()), 'no not-found message');
});

await check('Role switching changes the active demo user and survives reload', async () => {
  await go('/'); await p.evaluate(() => localStorage.clear());
  await asUser('^Ban giám đốc');
  const a = (await db()).currentUserId;
  await asUser('^Nhân sự');
  const b = (await db()).currentUserId;
  ok(a && b && a !== b, `user did not change (${a} → ${b})`);
  await p.reload({ waitUntil: 'networkidle' });
  ok((await db()).currentUserId === b, 'active user lost after reload');
});

await check('A mutation (partial payment) persists across reload', async () => {
  await go('/'); await p.evaluate(() => localStorage.clear());
  await asUser('^Ban giám đốc');
  await go('/app/erp/receivables/INV-2026-0415');
  const before = (await db()).payments.length;
  await p.getByRole('button', { name: 'Ghi nhận thanh toán' }).first().click();
  const dlg = p.getByRole('dialog');
  await dlg.getByLabel(/Số tiền/).fill('1000000');
  await dlg.getByRole('button', { name: 'Ghi nhận', exact: true }).click();
  await p.waitForTimeout(500);
  ok((await db()).payments.length === before + 1, 'payment not stored');
  await p.reload({ waitUntil: 'networkidle' });
  ok((await db()).payments.length === before + 1, 'payment lost after reload');
  ok(/1\.000\.000/.test(await body()), 'payment not shown after reload');
});

await check('Demo data reset restores the seed', async () => {
  const seededCount = await (async () => { await go('/'); await p.evaluate(() => localStorage.clear()); await asUser('^Ban giám đốc'); return (await db()).payments.length; })();
  await p.evaluate((k) => { const d = JSON.parse(localStorage.getItem(k)); d.payments.push({ ...d.payments[0], id: 'PAY-QA' }); localStorage.setItem(k, JSON.stringify(d)); }, KEY);
  await go('/app');
  await p.locator('.top-user, [aria-haspopup="menu"]').last().click().catch(() => {});
  const item = p.getByRole('menuitem', { name: 'Đặt lại dữ liệu' });
  ok(await item.count(), 'reset menu item not found');
  await item.click();
  await p.getByRole('dialog').getByRole('button', { name: 'Đặt lại', exact: true }).click();
  await p.waitForTimeout(400);
  ok((await db()).payments.length === seededCount, 'seed not restored');
});

await browser.close();
for (const [s, n] of results) console.log(s, n);
const failed = results.filter(([s]) => s === 'FAIL').length;
console.log(`${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);

// E2E for workspace members in api mode: owner invites by link → invitee opens the link, creates the account,
// lands in the workspace with the invited role → owner changes the role, deactivates, revokes a second link.
//   BASE=http://localhost:4175 DATABASE_URL=postgresql://... node qa/e2e-members-slice.mjs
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
let stop = false;
async function check(name, fn) {
  if (stop) { results.push(['SKIP', name]); return; }
  try { await fn(); results.push(['PASS', name]); } catch (e) { results.push(['FAIL', `${name} — ${e.message.split('\n')[0]}`]); stop = true; }
}
const email = `owner.${run}@qa.sotasync.test`;
const O = (await call('/auth/register', { method: 'POST', body: { email, displayName: 'Owner QA', password: pw } })).body;
const ws = (await call('/workspaces', { method: 'POST', token: O.token, body: { name: `Công ty TV ${run}` } })).body;
const invitee = `mai.${run}@qa.sotasync.test`;

const browser = await chromium.launch();
const pageErrors = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] });
const po = await ctx.newPage(); po.on('pageerror', (e) => pageErrors.push(String(e)));
await po.goto(base + '/login', { waitUntil: 'networkidle' });
await po.fill('#login-email', email); await po.fill('#login-password', pw);
await po.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
await po.waitForURL(/\/workspaces/);
await po.getByRole('button', { name: new RegExp(ws.name) }).click();
await po.waitForURL(/\/app$/);
const drawer = po.locator('.drawer'), modal = po.locator('.modal');
let link = '';

await check('Owner opens Members from the admin menu and sees themself', async () => {
  await po.locator('.side').getByRole('link', { name: 'Thành viên', exact: true }).click();
  await po.getByRole('heading', { name: 'Thành viên' }).first().waitFor();
  await po.locator('table').first().getByText(email).waitFor();
});
await check('Owner creates an invitation link for a new email as Kinh doanh', async () => {
  await po.getByRole('button', { name: 'Mời thành viên' }).click();
  await drawer.locator('input[type=email]').fill(invitee);
  await drawer.locator('select').selectOption('sales');
  await drawer.getByRole('button', { name: 'Tạo liên kết mời' }).click();
  await drawer.waitFor({ state: 'detached' });
  link = await po.getByLabel('Liên kết mời').inputValue();
  ok(/\/invite\/ssi_/.test(link), `bad link ${link}`);
  await po.getByText(invitee).first().waitFor();
  ok(sql(`SELECT count(*) FROM "Invitation" WHERE email='${invitee}' AND "acceptedAt" IS NULL`) === '1', 'invitation not stored');
  ok(sql(`SELECT count(*) FROM "Invitation" WHERE "tokenHash" LIKE 'ssi_%'`) === '0', 'raw token stored');
});
await check('Invitee opens the link, creates the account and lands in the workspace as Kinh doanh', async () => {
  const c2 = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  const pi = await c2.newPage(); pi.on('pageerror', (e) => pageErrors.push(String(e)));
  await pi.goto(link.replace(/^https?:\/\/[^/]+/, base), { waitUntil: 'networkidle' });
  await pi.getByText(ws.name).first().waitFor();
  await pi.fill('#invite-name', 'Mai Lê');
  await pi.fill('#invite-password', 'ngan-qua');
  await pi.screenshot({ path: 'qa/out/members-invite-form.png' }).catch(() => undefined);
  await pi.getByRole('button', { name: /Chấp nhận|Tham gia/ }).first().click();
  await pi.getByText('Mật khẩu cần ít nhất 12 ký tự.').first().waitFor();
  await pi.fill('#invite-password', pw);
  await pi.getByRole('button', { name: /Chấp nhận|Tham gia/ }).first().click();
  await pi.waitForURL(/\/workspaces/);
  await pi.screenshot({ path: 'qa/out/members-invitee.png' }).catch(() => undefined);
  await pi.getByRole('button', { name: new RegExp(ws.name) }).click();
  await pi.waitForURL(/\/app$/);
  await pi.getByText('Kinh doanh').first().waitFor();
  ok(!(await pi.locator('.side').getByRole('link', { name: 'Thành viên', exact: true }).count()), 'sales sees Members');
  await c2.close();
});
await check('Owner sees the new member, changes the role to Chỉ xem, then deactivates', async () => {
  await po.reload({ waitUntil: 'networkidle' });
  const row = po.locator('tr').filter({ hasText: invitee });
  await row.getByText('Kinh doanh', { exact: true }).waitFor();
  await row.getByRole('button', { name: 'Đổi vai trò' }).click();
  await modal.locator('select').selectOption('viewer');
  await modal.getByRole('button', { name: 'Đổi vai trò' }).click();
  await row.getByText('Chỉ xem', { exact: true }).waitFor();
  await row.getByRole('button', { name: 'Tạm khoá' }).click();
  await modal.getByRole('button', { name: 'Tạm khoá' }).click();
  await row.getByText('Đã tạm khoá', { exact: true }).waitFor();
  ok(sql(`SELECT role||':'||active FROM "Membership" m JOIN "User" u ON u.id=m."userId" WHERE u.email='${invitee}'`) === 'viewer:false', 'membership not updated');
});
await check('Owner invites another email and revokes the link; the link then reads as revoked', async () => {
  await po.getByRole('button', { name: 'Mời thành viên' }).click();
  await drawer.locator('input[type=email]').fill(`hoa.${run}@qa.sotasync.test`);
  await drawer.getByRole('button', { name: 'Tạo liên kết mời' }).click();
  await drawer.waitFor({ state: 'detached' });
  const l2 = await po.getByLabel('Liên kết mời').inputValue();
  const row = po.locator('tr').filter({ hasText: `hoa.${run}` });
  await row.getByRole('button', { name: 'Thu hồi' }).click();
  await modal.getByRole('button', { name: 'Thu hồi' }).click();
  await row.waitFor({ state: 'detached' });
  const p3 = await ctx.newPage();
  await p3.goto(l2.replace(/^https?:\/\/[^/]+/, base), { waitUntil: 'networkidle' });
  await p3.getByText('Lời mời đã bị thu hồi').first().waitFor();
  await p3.screenshot({ path: 'qa/out/members-revoked.png' }).catch(() => undefined);
  await p3.close();
});
await check('No uncaught page errors during the run', async () => { ok(!pageErrors.length, pageErrors.slice(0, 2).join(' | ')); });

await browser.close();
for (const [s, n] of results) console.log(s, n);
const failed = results.filter(([s]) => s !== 'PASS').length;
console.log(`${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);

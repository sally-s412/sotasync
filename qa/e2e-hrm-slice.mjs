// E2E for HRM Lite in api mode: owner enables the module; every member already has a profile; owner adds a
// department and sets the line manager → staff checks in and out → staff requests leave → manager approves → owner corrects
// a day with a reason and exports the timesheet.
//   BASE=http://localhost:4175 DATABASE_URL=postgresql://... node qa/e2e-hrm-slice.mjs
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
const ws = (await call('/workspaces', { method: 'POST', token: O.token, body: { name: `Công ty HR ${run}` } })).body;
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

const po = await login(O);
await check('Owner enables the HR module; the HR menu appears', async () => {
  await side(po, 'Phân hệ').click();
  await po.getByRole('switch', { name: 'Nhân sự' }).check();
  await po.getByRole('button', { name: 'Lưu thay đổi' }).click();
  await side(po, 'Chấm công').waitFor();
  await side(po, 'Nghỉ phép').waitFor();
});
await check('Every member already has a profile; owner adds a department, sets job title and line manager', async () => {
  await side(po, 'Nhân viên').click();
  for (const n of ['Chủ QA', 'Trần Quản Lý', 'Lê Nhân Viên']) await po.locator('tr').filter({ hasText: n }).first().waitFor();
  ok(sql(`SELECT count(*) FROM "Employee" WHERE "tenantId"='${ws.id}' AND "memberId" IS NOT NULL`) === '3', 'profiles not auto-created');
  await po.getByRole('button', { name: 'Thêm phòng ban' }).click();
  await modal(po).locator('input').fill('Kinh doanh');
  await modal(po).getByRole('button', { name: 'Thêm' }).click();
  await po.getByRole('cell', { name: 'Kinh doanh', exact: true }).waitFor();
  await po.locator('tr').filter({ hasText: 'Trần Quản Lý' }).getByRole('button', { name: 'Sửa' }).click();
  await po.locator('#f-departmentId').selectOption({ label: 'Kinh doanh' });
  await po.fill('#f-jobTitle', 'Trưởng nhóm');
  await submit(po, 'Lưu');
  await po.locator('tr').filter({ hasText: 'Trần Quản Lý' }).getByText('Trưởng nhóm').waitFor();
  await po.locator('tr').filter({ hasText: 'Lê Nhân Viên' }).getByRole('button', { name: 'Sửa' }).click();
  await po.locator('#f-departmentId').selectOption({ label: 'Kinh doanh' });
  await po.locator('#f-managerId').selectOption({ label: 'Trần Quản Lý' });
  await submit(po, 'Lưu');
  await po.locator('tr').filter({ hasText: 'Lê Nhân Viên' }).getByText('Trần Quản Lý').waitFor();
});
const ps = await login(S);
await check('Staff checks in and then out; the day shows both times', async () => {
  await side(ps, 'Chấm công').click();
  await ps.getByText('Chưa chấm công vào').waitFor();
  await ps.getByRole('button', { name: 'Chấm công vào' }).click();
  await ps.getByText('Đang làm việc').waitFor();
  await ps.getByRole('button', { name: 'Chấm công ra' }).click();
  await ps.getByText('Đã kết thúc ngày làm việc').waitFor();
  ok(sql(`SELECT count(*) FROM "AttendanceRecord" a JOIN "Employee" e ON e.id=a."employeeId" WHERE e."fullName"='Lê Nhân Viên' AND a."checkInAt" IS NOT NULL AND a."checkOutAt" IS NOT NULL AND e."tenantId"='${ws.id}'`) === '1', 'attendance not stored');
  ok(!(await ps.getByRole('button', { name: 'Bổ sung công' }).count()), 'staff sees HR manager actions');
});
await check('Staff requests two days of annual leave', async () => {
  await side(ps, 'Nghỉ phép').click();
  await ps.getByText('Phép năm còn lại', { exact: false }).first().waitFor();
  await ps.getByRole('button', { name: 'Gửi đơn nghỉ' }).click();
  await ps.fill('#f-startDate', '2027-03-01'); await ps.fill('#f-endDate', '2027-03-02');
  await ps.fill('#f-reason', 'Việc gia đình');
  await submit(ps, 'Gửi đơn');
  await ps.locator('tr').filter({ hasText: 'Việc gia đình' }).getByText('Chờ duyệt').waitFor();
});
const pm = await login(M);
await check('Manager sees the request in "Chờ duyệt" and approves it there', async () => {
  await side(pm, 'Chờ duyệt').click();
  const row = pm.locator('tr').filter({ hasText: 'Lê Nhân Viên' });
  await row.getByRole('button', { name: 'Duyệt' }).click();
  await modal(pm).getByRole('button', { name: 'Duyệt đơn nghỉ' }).click();
  await pm.getByText('Không có đơn nghỉ chờ duyệt').waitFor();
  ok(sql(`SELECT status FROM "LeaveRequest" WHERE reason='Việc gia đình' AND "tenantId"='${ws.id}'`) === 'approved', 'leave not approved');
  await side(pm, 'Nghỉ phép').click();
  await pm.getByRole('tab', { name: 'Đơn nhóm của tôi' }).click();
  await pm.locator('tr').filter({ hasText: 'Lê Nhân Viên' }).getByText('Đã duyệt').waitFor();
});
await check('Staff gets an unread notification about the approval; opening the bell marks it read', async () => {
  await ps.reload();
  await ps.getByRole('button', { name: /^Thông báo \(1\)$/ }).click();
  await ps.locator('.nb-item.unread').filter({ hasText: 'đã duyệt đơn nghỉ' }).waitFor();
  const mail = ps.getByRole('checkbox', { name: 'Gửi cho tôi qua email' });
  ok(await mail.isChecked(), 'email notifications should be on by default');
  await mail.uncheck();
  await ps.getByText('Đã tắt email thông báo').waitFor();
  ok(sql(`SELECT count(*) FROM "NotificationState" WHERE "tenantId"='${ws.id}' AND "emailEnabled"=false`) === '1', 'email preference not saved');
  await ps.keyboard.press('Escape');
  await ps.getByRole('button', { name: 'Thông báo', exact: true }).waitFor();
});
await check('Owner corrects the staff check-in with a reason and exports the timesheet', async () => {
  await side(po, 'Chấm công').click();
  await po.getByRole('tab', { name: 'Toàn bộ' }).click();
  const row = po.locator('tr').filter({ hasText: 'Lê Nhân Viên' });
  await row.getByRole('button', { name: 'Sửa' }).click();
  await po.fill('#f-inT', '08:00');
  await po.fill('#f-reason', 'Quên chấm công đầu giờ');
  await submit(po, 'Lưu điều chỉnh');
  await row.getByText('Quên chấm công đầu giờ', { exact: false }).waitFor();
  const [dl] = await Promise.all([po.waitForEvent('download'), po.getByRole('button', { name: 'Xuất Excel (CSV)' }).click()]);
  const csv = require('fs').readFileSync(await dl.path(), 'utf8');
  ok(csv.includes('Lê Nhân Viên') && csv.includes('08:00') && csv.includes('Quên chấm công đầu giờ'), 'csv content');
  await po.screenshot({ path: 'qa/out/hrm-attendance.png' }).catch(() => undefined);
});
await check('No uncaught page errors during the run', async () => { ok(!pageErrors.length, pageErrors.slice(0, 2).join(' | ')); });

await browser.close();
for (const [s, n] of results) console.log(s, n);
const failed = results.filter(([s]) => s !== 'PASS').length;
console.log(`${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);

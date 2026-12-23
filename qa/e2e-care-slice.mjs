// E2E for customer care + dashboard in api mode, through the browser with three real accounts (owner, support agent, sales):
// dashboard figures from the database → ticket created by the agent → public reply (first response) → waiting for the
// customer (SLA paused) → resolved with a note → closed; sales reads without actions; owner edits the SLA policy.
//   BASE=http://localhost:4175 DATABASE_URL=postgresql://... node qa/e2e-care-slice.mjs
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

const O = await register('owner'), A = await register('agent'), S = await register('sales');
const ws = (await call('/workspaces', { method: 'POST', token: O.token, body: { name: `Công ty CSKH ${run}` } })).body;
for (const [who, role] of [[A, 'support'], [S, 'sales']]) ok((await call(`/workspaces/${ws.id}/members`, { method: 'POST', token: O.token, body: { email: who.email, role, active: true } })).status === 200, `add ${role}`);
ok((await call(`/workspaces/${ws.id}/modules`, { method: 'PATCH', token: O.token, body: { modules: ['crm', 'sales', 'care'] } })).status === 200, 'enable care');
// Business data through the API as the owner, so the dashboard has real figures to show.
const ot = (await call(`/workspaces/${ws.id}/select`, { method: 'POST', token: O.token })).body.token;
const me = (await call('/me', { token: ot })).body;
const K = () => ({ 'Idempotency-Key': crypto.randomUUID() });
const cus = (await call('/customers', { method: 'POST', token: ot, headers: K(), body: { name: 'Trường Tiểu học Kiểm Thử', industry: 'Giáo dục', ownerId: me.id } })).body;
ok((await call('/opportunities', { method: 'POST', token: ot, headers: K(), body: { customerId: cus.id, title: 'LMS cho 20 lớp', amount: 80000000 } })).status === 201, 'opportunity');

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
const side = (p, n) => p.locator('.side').getByRole('link', { name: n, exact: true });
const save = async (p) => { await drawer(p).getByRole('button', { name: 'Lưu', exact: true }).click(); await drawer(p).waitFor({ state: 'detached' }); };
let ticketId;

const po = await login(O);
await check('Home shows the dashboard with figures from the database', async () => {
  await po.locator('[data-state="dashboard"]').waitFor();
  await po.getByText('Cơ hội đang theo đuổi').waitFor();
  ok((await text(po)).includes('80.000.000'), 'pipeline figure missing');
  await po.getByText('Yêu cầu trễ SLA').waitFor();
  for (const n of ['Yêu cầu hỗ trợ']) await side(po, n).waitFor();
});
const pa = await login(A);
await check('Agent creates a P2 ticket and takes it', async () => {
  await side(pa, 'Yêu cầu hỗ trợ').click();
  await pa.getByText('Chưa có yêu cầu hỗ trợ').waitFor();
  await pa.getByRole('button', { name: 'Tạo yêu cầu' }).click();
  await pa.selectOption('#f-customerId', cus.id);
  await pa.fill('#f-subject', 'Giáo viên không vào được lớp');
  await pa.fill('#f-description', 'Báo lỗi khi mở lớp 5A từ sáng nay');
  await pa.selectOption('#f-priority', 'P2');
  await save(pa);
  await pa.waitForURL(/\/care\/tickets\/tic_/);
  ticketId = pa.url().split('/').pop();
  await pa.getByText(/TK-\d{4}-0001/).first().waitFor();
  ok(sql(`select priority || ':' || coalesce("assigneeId",'') from "Ticket" where id='${ticketId}'`).startsWith('P2:mem_'), 'DB state');
});
await check('Internal note keeps the first-response clock; public reply stops it and starts work', async () => {
  await pa.locator('label').filter({ hasText: 'Ghi chú nội bộ' }).locator('input').check();
  await pa.fill('#t-msg', 'Kiểm tra cấu hình lớp 5A');
  await pa.getByRole('button', { name: 'Lưu ghi chú' }).click();
  await pa.locator('[data-state="ticket-events"]').getByText('Kiểm tra cấu hình lớp 5A').waitFor();
  ok(sql(`select "firstRespondedAt" is null from "Ticket" where id='${ticketId}'`) === 't', 'note stopped the clock');
  await pa.locator('label').filter({ hasText: 'Ghi chú nội bộ' }).locator('input').uncheck();
  await pa.fill('#t-msg', 'Chúng tôi đã nhận và đang xử lý');
  await pa.getByRole('button', { name: 'Ghi nhận trả lời' }).click();
  await pa.locator('.pill').filter({ hasText: 'Đang xử lý' }).first().waitFor();
  ok(sql(`select "firstRespondedAt" is not null from "Ticket" where id='${ticketId}'`) === 't', 'first response not stamped');
});
await check('Waiting for the customer pauses SLA; resume; resolve requires a note', async () => {
  await pa.getByRole('button', { name: 'Chờ khách phản hồi' }).click();
  await pa.locator('.pill').filter({ hasText: 'Tạm dừng' }).first().waitFor();
  await pa.getByRole('button', { name: 'Đang xử lý', exact: true }).click();
  await pa.locator('.pill').filter({ hasText: 'Đang xử lý' }).first().waitFor();
  await pa.getByRole('button', { name: 'Giải quyết', exact: true }).click();
  await modal(pa).getByRole('button', { name: 'Giải quyết', exact: true }).click();
  ok(await modal(pa).count(), 'resolved without a note');
  await modal(pa).locator('#ask-in').fill('Cấp lại quyền giáo viên cho lớp 5A');
  await modal(pa).getByRole('button', { name: 'Giải quyết', exact: true }).click();
  await modal(pa).waitFor({ state: 'detached' });
  await pa.locator('.pill').filter({ hasText: 'Đã giải quyết' }).first().waitFor();
  ok((await text(pa)).includes('Cấp lại quyền giáo viên cho lớp 5A'), 'resolution not shown');
});
const ps = await login(S);
await check('Sales reads the ticket without care actions', async () => {
  await ps.goto(`${base}/app/care/tickets/${ticketId}`, { waitUntil: 'networkidle' });
  await ps.getByText(/TK-\d{4}-0001/).first().waitFor();
  ok(!(await ps.getByRole('button', { name: 'Đóng yêu cầu' }).count()), 'sales offered close');
  ok(!(await ps.locator('#t-msg').count()), 'sales offered reply');
  ok(!(await ps.getByRole('button', { name: 'Tạo yêu cầu' }).count()), 'sales offered create');
});
await check('Agent closes the ticket; closed is final', async () => {
  await pa.getByRole('button', { name: 'Đóng yêu cầu' }).click();
  await modal(pa).getByRole('button', { name: 'Đóng yêu cầu' }).click();
  await modal(pa).waitFor({ state: 'detached' });
  await pa.locator('.pill').filter({ hasText: 'Đã đóng' }).first().waitFor();
  ok(!(await pa.getByRole('button', { name: 'Mở lại' }).count()), 'closed ticket can be reopened');
  ok(sql(`select count(*) from "TicketEvent" where "ticketId"='${ticketId}'`) === '7', 'event log count');
});
await check('Owner edits the SLA policy (P2 first response 2 h); support has no settings button', async () => {
  await pa.goto(`${base}/app/care/tickets`, { waitUntil: 'networkidle' });
  await pa.getByRole('button', { name: 'Tạo yêu cầu' }).waitFor();
  ok(!(await pa.getByRole('button', { name: 'Cài đặt SLA' }).count()), 'support offered SLA settings');
  await side(po, 'Yêu cầu hỗ trợ').click();
  await po.getByRole('button', { name: 'Cài đặt SLA' }).click();
  await po.getByText('Đang dùng mức đề xuất mặc định').waitFor();
  await po.fill('[aria-label="P2 phản hồi"]', '2');
  await po.getByRole('button', { name: 'Lưu', exact: true }).click();
  await po.getByText('Đã lưu chính sách SLA').waitFor();
  ok(sql(`select targets->'P2'->>'firstResponseMin' from "SlaPolicy" where "tenantId"='${ws.id}'`) === '120', 'policy not stored');
});
await check('No uncaught page errors during the run', async () => { ok(!pageErrors.length, pageErrors.slice(0, 2).join(' | ')); });

await browser.close();
for (const [s, n] of results) console.log(s, n);
const failed = results.filter(([s]) => s !== 'PASS').length;
console.log(`${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);

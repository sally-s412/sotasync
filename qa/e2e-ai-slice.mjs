// E2E for the AI assistant (platform side) in api mode, through the browser. The API must run with the AI_* variables
// pointing at AI_STUB_PORT (see CI): this script plays the AI service's protocol role only (accepts the run, sends a
// signed callback, calls a tool with the delegation it was given). It contains no AI logic.
// Flow: owner switches AI on → sales asks for a summary on the customer page → result appears → the "AI service"
// proposes an email via mail.request_send → sales approves it → the email is queued in the outbox.
//   BASE=http://localhost:4175 DATABASE_URL=postgresql://... AI_STUB_PORT=4199 AI_CALLBACK_SECRET=... AI_TOOLS_TOKEN=... node qa/e2e-ai-slice.mjs
// DATABASE_URL is used read-only, to prove persistence independently of the API. All data is synthetic.
import { createRequire } from 'module';
import { execFileSync } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { createServer } from 'node:http';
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

const stubRuns = [];
const stub = createServer((req, res) => {
  let b = ''; req.on('data', (d) => (b += d)); req.on('end', () => {
    if (req.url === '/v1/runs') { stubRuns.push(JSON.parse(b)); res.writeHead(202, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ externalRunId: `ext-${run}-${stubRuns.length}` })); }
    else { res.writeHead(200); res.end('{}'); }
  });
});
await new Promise((r) => stub.listen(Number(process.env.AI_STUB_PORT || 4199), '127.0.0.1', r));
const signed = (body) => { const raw = JSON.stringify(body); const ts = Math.floor(Date.now() / 1000); return { raw, sig: `t=${ts},v1=${createHmac('sha256', process.env.AI_CALLBACK_SECRET).update(`${ts}.${raw}`).digest('hex')}` }; };
const aiCallback = async (body) => { const { raw, sig } = signed(body); const r = await fetch(`${api}/ai/callbacks/runs`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-SotaSync-Signature': sig }, body: raw }); return r.status; };
const aiTool = (name, deleg, args) => call(`/ai/tools/${name}`, { method: 'POST', body: { args }, headers: { Authorization: `Bearer ${process.env.AI_TOOLS_TOKEN}`, 'X-Delegation': deleg } });

const O = await register('owner'), A = await register('agent'), S = await register('sales');
const ws = (await call('/workspaces', { method: 'POST', token: O.token, body: { name: `Công ty AI ${run}` } })).body;
for (const [who, role] of [[A, 'support'], [S, 'sales']]) ok((await call(`/workspaces/${ws.id}/members`, { method: 'POST', token: O.token, body: { email: who.email, role, active: true } })).status === 200, `add ${role}`);
ok((await call(`/workspaces/${ws.id}/modules`, { method: 'PATCH', token: O.token, body: { modules: ['crm', 'sales', 'care'] } })).status === 200, 'enable care');
// Business data through the API as the owner, so the dashboard has real figures to show.
const ot = (await call(`/workspaces/${ws.id}/select`, { method: 'POST', token: O.token })).body.token;
const me = (await call('/me', { token: ot })).body;
const K = () => ({ 'Idempotency-Key': crypto.randomUUID() });
const cus = (await call('/customers', { method: 'POST', token: ot, headers: K(), body: { name: 'Trường Tiểu học Kiểm Thử', industry: 'Giáo dục', ownerId: me.id, primaryContact: { fullName: 'Phạm Lan', email: `lan.${run}@khach.example` } } })).body;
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
let runInfo;

const po = await login(O);
await check('Owner sees the AI service connected and switches the assistant on', async () => {
  await side(po, 'Cài đặt AI').click();
  await po.getByText('Đã kết nối').waitFor();
  await po.getByRole('switch', { name: 'Bật trợ lý AI' }).click();
  await po.getByText('Đã lưu cài đặt AI').waitFor();
  ok(sql(`select enabled from "AiSettings" where "tenantId"='${ws.id}'`) === 't', 'AI not enabled in DB');
});
const ps = await login(S);
await check('Sales asks for a summary on the customer page; the run is handed to the AI service with a delegation', async () => {
  await ps.goto(`${base}/app/crm/customers/${cus.id}`, { waitUntil: 'networkidle' });
  await ps.locator('[data-state="ai-ready"]').waitFor();
  await ps.getByRole('button', { name: 'Tóm tắt khách hàng' }).click();
  await ps.getByText('Đã gửi yêu cầu tới trợ lý AI').waitFor();
  await ps.locator('[data-state="ai-ready"] .pill').filter({ hasText: 'Đang chờ xử lý' }).waitFor();
  runInfo = stubRuns.at(-1);
  ok(runInfo?.capability === 'summary' && runInfo.subject.id === cus.id, 'AI service did not get the run');
  ok(typeof runInfo.delegation?.token === 'string', 'no delegation');
});
await check('Signed callback with the result shows up for the requester; unsigned callbacks are refused', async () => {
  const ext = (await (await fetch(`${api}/ai/runs/${runInfo.runId}`, { headers: { Authorization: `Bearer ${await ps.evaluate(() => JSON.parse(sessionStorage.getItem('ss-api-session')).token)}` } })).json()).id;
  ok(ext === runInfo.runId, 'run lookup');
  const bad = await fetch(`${api}/ai/callbacks/runs`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  ok(bad.status === 401, 'unsigned callback accepted');
  const ov = await aiTool('crm.get_account_overview', runInfo.delegation.token, { customerId: cus.id });
  ok(ov.status === 200 && ov.body.result.customer.name === cus.name, 'tool read ' + ov.status);
  ok(!JSON.stringify(ov.body).includes('@'), 'contact email exposed to AI');
  ok(await aiCallback({ runId: runInfo.runId, externalRunId: `ext-${run}-${stubRuns.length}`, seq: 1, status: 'succeeded', output: { text: 'Trường đang ở giai đoạn đề xuất, cơ hội LMS 80 triệu.' } }) === 200, 'callback');
  await ps.locator('[data-state="ai-ready"]').getByRole('button', { name: 'Làm mới' }).click();
  await ps.getByText('Trường đang ở giai đoạn đề xuất, cơ hội LMS 80 triệu.').waitFor();
});
await check('The AI service proposes an email; sales approves it on the approvals page; it is queued, not claimed sent', async () => {
  const n = stubRuns.length;
  await ps.getByRole('button', { name: 'Soạn email' }).click();
  for (let i = 0; i < 50 && stubRuns.length === n; i++) await ps.waitForTimeout(100);
  const r2 = stubRuns.at(-1);
  ok(r2.capability === 'draft_email', 'draft run not received');
  const req = await aiTool('mail.request_send', r2.delegation.token, { customerId: cus.id, subject: 'Lịch demo LMS', body: 'Kính gửi chị Lan, xin gửi lịch demo.' });
  ok(req.status === 200 && req.body.result.status === 'pending', 'request_send ' + req.status);
  await side(ps, 'Duyệt email AI').click();
  await ps.getByText('Lịch demo LMS').waitFor();
  await ps.getByRole('button', { name: 'Duyệt gửi' }).click();
  await modal(ps).getByRole('button', { name: 'Duyệt và gửi' }).click();
  await ps.getByText('Đã duyệt; email đã vào hàng gửi').waitFor();
  await ps.locator('table .pill').filter({ hasText: 'Đã duyệt gửi' }).waitFor();
  ok(sql(`select status from "EmailMessage" where "tenantId"='${ws.id}' and subject='Lịch demo LMS'`) === 'queued', 'email not queued');
  ok(sql(`select count(*) from "AiToolCall" where "tenantId"='${ws.id}' and decision='allowed'`) === '2', 'tool calls not recorded');
});
await check('A support agent cannot see the sales member\'s runs or approvals', async () => {
  const pa = await login(A);
  await pa.goto(`${base}/app/ai/approvals`, { waitUntil: 'networkidle' });
  await pa.getByText('Không có email chờ duyệt').waitFor();
});
await check('No uncaught page errors during the run', async () => { ok(!pageErrors.length, pageErrors.slice(0, 2).join(' | ')); });

await browser.close(); stub.close();
for (const [s, n] of results) console.log(s, n);
const failed = results.filter(([s]) => s !== 'PASS').length;
console.log(`${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);

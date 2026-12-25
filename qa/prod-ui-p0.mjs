// Production UI P0 checks against an `api-mock` build (VITE_DATA_MODE=api-mock).
// Usage: BASE=http://127.0.0.1:4176 OUT=qa/out/prod-ui-p0 node qa/prod-ui-p0.mjs
// Fixture accounts are synthetic (see apps/web/src/services/data/mock/platform.ts).
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const base = process.env.BASE ?? 'http://127.0.0.1:4176';
const out = process.env.OUT ?? 'qa/out/prod-ui-p0';
mkdirSync(out, { recursive: true });
const PW = 'Sotasync-2026';
const results = [];
const errs = [];
const ok = (c, m) => { if (!c) throw new Error(m); };
const b = await chromium.launch();
let ctx, p;
async function fresh(viewport = { width: 1440, height: 900 }, prefs = {}) {
  if (ctx) await ctx.close();
  ctx = await b.newContext({ viewport, deviceScaleFactor: 1 });
  await ctx.addInitScript((pr) => { for (const [k, v] of Object.entries(pr)) localStorage.setItem(k, v); }, prefs);
  p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errs.push(m.text()));
}
async function check(name, fn) {
  errs.length = 0;
  try { await fn(); ok(!errs.length, 'console: ' + errs.slice(0, 2).join(' | ')); results.push(['PASS', name]); }
  catch (e) { results.push(['FAIL', name, String(e.message).split('\n')[0]]); }
}
const go = async (path) => { await p.goto(base + path, { waitUntil: 'networkidle' }); await p.waitForTimeout(250); };
const body = () => p.locator('body').innerText();
const shot = (n) => p.screenshot({ path: `${out}/${n}.png`, fullPage: false });
const login = async (email, next = '') => {
  await go(`/login${next}`);
  await p.fill('#login-email', email); await p.fill('#login-password', PW);
  await p.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await p.waitForURL(/\/(workspaces|invite)/);
  if (p.url().includes('/workspaces')) await wsReady();
};
const wsReady = () => p.waitForSelector('.ws-option, [data-state=no-workspace], [data-state=invitations-pending]');
const pickWs = async (name) => { await p.getByRole('button', { name: new RegExp(name) }).click(); await p.waitForURL(/\/app/); await p.waitForTimeout(300); };

await fresh();
await check('Protected route on a first visit → login with return path, no session-ended banner', async () => {
  await go('/app/crm/leads');
  ok(/\/login\?next=%2Fapp%2Fcrm%2Fleads$/.test(p.url()), 'url ' + p.url());
  ok(!(await p.locator('[data-state=session-expired]').isVisible()), 'banner shown on first visit');
});
await check('Ended session → login with session-ended banner', async () => {
  await go('/login?next=%2Fapp%2Fcrm%2Fleads&expired=1');
  ok(await p.locator('[data-state=session-expired]').isVisible(), 'banner missing');
  await shot('login-expired');
});
await check('Login: wrong password shows generic error, no field disclosure', async () => {
  await go('/login');
  await p.fill('#login-email', 'an@example.com'); await p.fill('#login-password', 'wrong-password');
  await p.getByRole('button', { name: 'Hiện mật khẩu' }).click();
  ok(await p.getAttribute('#login-password', 'type') === 'text', 'password not revealed');
  await p.getByRole('button', { name: 'Ẩn mật khẩu' }).click();
  ok(await p.getAttribute('#login-password', 'type') === 'password', 'password not hidden again');
  await p.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await p.waitForTimeout(400);
  ok(/Email hoặc mật khẩu không đúng/.test(await body()), 'no error');
});
await check('Login: repeated failures → rate-limit message (429)', async () => {
  for (let i = 0; i < 5; i++) { await p.getByRole('button', { name: 'Đăng nhập', exact: true }).click(); await p.waitForTimeout(300); }
  ok(/quá nhiều lần/.test(await body()), 'no rate-limit message');
  await shot('login-rate-limited');
});

await fresh();
await check('Forgot password: neutral confirmation that never claims an email was sent', async () => {
  await go('/login'); await p.getByRole('link', { name: 'Quên mật khẩu?' }).click();
  await p.fill('#forgot-email', 'not-an-email'); await p.getByRole('button', { name: 'Gửi liên kết đặt lại' }).click();
  ok(/Email không hợp lệ/.test(await body()), 'no validation');
  await p.fill('#forgot-email', 'someone@example.com'); await p.getByRole('button', { name: 'Gửi liên kết đặt lại' }).click();
  await p.waitForSelector('[data-state=reset-requested]');
  const t = await body();
  ok(/Nếu email này có tài khoản/.test(t) && !/Đã gửi email/.test(t), 'not neutral');
  await shot('forgot-done');
});
await check('Reset password: missing / expired token states', async () => {
  await go('/reset-password'); ok(await p.locator('[data-state=token-invalid]').isVisible(), 'no invalid state');
  await go('/reset-password?token=rst-expired'); ok(await p.locator('[data-state=token-expired]').isVisible(), 'no expired state');
  await shot('reset-expired');
});
await check('Reset password: weak + mismatch validation, then success → login with new password', async () => {
  await go('/reset-password?token=rst-valid');
  ok(/a•••@example.com/.test(await body()), 'masked email missing');
  await p.fill('#reset-password', 'short'); await p.fill('#reset-confirm', 'other');
  await p.getByRole('button', { name: 'Lưu mật khẩu mới' }).click();
  const t = await body(); ok(/ít nhất 12 ký tự/.test(t) && /không khớp/.test(t), 'validation missing');
  await shot('reset-form-errors');
  await p.fill('#reset-password', 'New-Password-2026'); await p.fill('#reset-confirm', 'New-Password-2026');
  await p.getByRole('button', { name: 'Lưu mật khẩu mới' }).click();
  await p.waitForURL(/\/login\?reset=1/);
  await p.fill('#login-email', 'an@example.com'); await p.fill('#login-password', 'New-Password-2026');
  await p.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await p.waitForURL(/\/workspaces/);
  await go('/reset-password?token=rst-valid'); ok(await p.locator('[data-state=token-invalid]').isVisible(), 'token reusable');
});

await fresh();
await check('Invitation: not found / expired / used states', async () => {
  await go('/invite/inv-nope'); ok(/Không tìm thấy lời mời/.test(await body()), 'not found');
  await go('/invite/inv-expired'); ok(await p.locator('[data-state=invite-expired]').isVisible(), 'expired');
  await shot('invite-expired');
  await go('/invite/inv-used'); ok(await p.locator('[data-state=invite-accepted]').isVisible(), 'used');
});
await check('Invitation (new account): shows workspace + role, validates, joins workspace', async () => {
  await go('/invite/inv-new');
  const t = await body(); ok(/Sao Mai Trading/.test(t) && /Kinh doanh/.test(t) && /moi@example.com/.test(t), 'summary');
  await shot('invite-new');
  await p.getByRole('button', { name: 'Chấp nhận và tham gia' }).click();
  ok(/Nhập họ tên/.test(await body()), 'no validation');
  await p.fill('#invite-name', 'Võ Mới'); await p.fill('#invite-password', 'Invitee-pass-2026');
  await p.getByRole('button', { name: 'Chấp nhận và tham gia' }).click();
  await p.waitForURL(/\/workspaces/); await wsReady();
  ok(/Sao Mai Trading/.test(await body()), 'workspace not listed');
  await go('/invite/inv-new'); ok(await p.locator('[data-state=invite-accepted]').isVisible(), 'invite still pending');
});
await check('Invitation (existing account): wrong account blocked, sign-in returns to invitation', async () => {
  await go('/invite/inv-existing');
  ok(await p.locator('[data-state=invite-wrong-account]').isVisible(), 'wrong-account state missing');
  await p.getByRole('button', { name: 'Đăng xuất và đổi tài khoản' }).click();
  await p.waitForURL(/\/login\?next=/);
  await p.fill('#login-email', 'an@example.com'); await p.fill('#login-password', PW);
  await p.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await p.waitForURL(/\/invite\/inv-existing/);
  await p.getByRole('button', { name: 'Chấp nhận và tham gia' }).click();
  await p.waitForURL(/\/workspaces/); await wsReady();
  ok(/Đà Nẵng Office/.test(await body()), 'joined workspace missing');
  await shot('workspaces-picker');
});

await fresh();
await check('Workspace picker → home; switcher changes tenant and role; Escape closes menu', async () => {
  await login('an@example.com'); await pickWs('Sao Mai Trading');
  ok((await p.getByTestId('active-tenant').innerText()) === 'Sao Mai Trading', 'tenant');
  await shot('home-owner');
  await p.locator('.ws-switch-btn').click(); await p.waitForSelector('.ws-menu');
  await shot('switcher-open');
  await p.keyboard.press('Escape'); ok(!(await p.locator('.ws-menu').isVisible()), 'menu still open');
  await p.locator('.ws-switch-btn').click(); await p.getByRole('menuitemradio', { name: /Hạ Long Logistics/ }).click();
  await p.waitForTimeout(500);
  ok((await p.getByTestId('active-tenant').innerText()) === 'Hạ Long Logistics', 'not switched');
  ok(/Kinh doanh/.test(await p.locator('.ws-switch-btn').innerText()), 'role not updated');
});
await check('Entitlements: Sales role sees modules read-only', async () => {
  await go('/app/admin/modules');
  ok(await p.locator('[data-state=read-only]').isVisible(), 'not read-only');
  ok(await p.locator('.switch input').first().isDisabled(), 'switch enabled');
});
await check('Entitlements: Owner disables CRM → nav hidden, direct URL shows not-enabled; re-enable restores', async () => {
  await p.locator('.ws-switch-btn').click(); await p.getByRole('menuitemradio', { name: /Sao Mai Trading/ }).click(); await p.waitForTimeout(500);
  await go('/app/admin/modules');
  await p.getByRole('switch', { name: 'CRM' }).uncheck();
  await p.getByRole('button', { name: 'Lưu thay đổi' }).click();
  await p.locator('[role=dialog]').last().getByRole('button', { name: 'Tắt phân hệ' }).click();
  await p.waitForTimeout(500);
  ok(!(await p.locator('.side').getByText('Lead', { exact: true }).isVisible()), 'nav still shows Lead');
  await shot('modules-admin');
  await go('/app/crm/leads');
  ok(await p.locator('[data-state=not-enabled]').isVisible(), 'not-enabled state missing');
  await shot('module-not-enabled');
  await go('/app/admin/modules');
  await p.getByRole('switch', { name: 'CRM' }).check(); await p.getByRole('button', { name: 'Lưu thay đổi' }).click(); await p.waitForTimeout(500);
  await go('/app/crm/leads');
  ok(!(await p.locator('[data-state=not-enabled]').isVisible()), 'still not enabled');
});
await check('In-app 404 for unknown path; standalone 404 outside the app', async () => {
  await go('/app/khong-ton-tai'); ok(await p.locator('[data-state=not-found]').isVisible(), 'in-app 404');
  await shot('in-app-404');
  await go('/khong-ton-tai'); ok(/Không tìm thấy trang/.test(await body()), 'standalone 404');
});
await check('Session expiry while idle → login with return path', async () => {
  await go('/app/crm/leads');
  await p.evaluate(() => { const s = JSON.parse(sessionStorage.getItem('ss-api-session')); s.expiresAt = new Date(Date.now() + 1500).toISOString(); sessionStorage.setItem('ss-api-session', JSON.stringify(s)); });
  await go('/app/crm/leads'); await p.waitForURL(/\/login\?next=/, { timeout: 5000 });
  ok(await p.locator('[data-state=session-expired]').isVisible(), 'banner');
});

await fresh();
await check('Viewer: no admin nav, admin URL → 403 page', async () => {
  await login('viewer@example.com'); await pickWs('Sao Mai Trading');
  ok(!(await p.locator('.side').getByText('Phân hệ').isVisible()), 'admin nav visible');
  await go('/app/admin/modules'); ok(await p.locator('[data-state=forbidden]').isVisible(), '403 missing');
  await shot('forbidden-403');
});

await fresh();
await check('Onboarding: no workspace → create; validation; reload keeps step; single create; finish opens workspace', async () => {
  await login('new@example.com');
  ok(await p.locator('[data-state=no-workspace]').isVisible(), 'zero-workspace state');
  await shot('no-workspace');
  await p.getByRole('link', { name: 'Tạo không gian làm việc' }).click();
  await p.getByRole('button', { name: 'Tiếp tục' }).click();
  ok(/từ 2 đến 100 ký tự/.test(await body()), 'name validation');
  await shot('onboarding-step1-error');
  await p.fill('#ob-name', 'Công ty Thử Nghiệm');
  await p.getByRole('button', { name: 'Tiếp tục' }).dblclick();
  await p.waitForSelector('[data-step="2"]');
  await p.reload({ waitUntil: 'networkidle' });
  ok(await p.locator('[data-step="2"]').isVisible(), 'step lost on reload');
  await shot('onboarding-step2');
  await p.locator('label.ax-mod', { hasText: 'Chăm sóc khách hàng' }).click();
  ok(await p.locator('label.ax-mod.on').count() === 3, 'module card selection');
  await p.getByRole('button', { name: 'Tiếp tục' }).click(); await p.waitForSelector('[data-step="3"]');
  await p.fill('#ob-email', 'bad'); await p.getByRole('button', { name: 'Gửi lời mời', exact: true }).click();
  ok(/Email không hợp lệ/.test(await body()), 'invite validation');
  await p.fill('#ob-email', 'dongnghiep@example.com'); await p.getByRole('button', { name: 'Gửi lời mời', exact: true }).click();
  await p.waitForSelector('.invite-list li');
  ok(await p.locator('[data-state=invite-sent]').isVisible(), 'invite confirmation');
  await shot('onboarding-step3');
  await p.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
  await p.waitForSelector('[data-state=onboarding-complete]');
  ok(/Công ty Thử Nghiệm/.test(await body()) && /1 lời mời đã gửi/.test(await body()), 'completion summary');
  await shot('onboarding-complete');
  await p.getByRole('button', { name: 'Vào SotaSync' }).click();
  await p.waitForURL(/\/app$/);
  ok((await p.getByTestId('active-tenant').innerText()) === 'Công ty Thử Nghiệm', 'tenant');
  const ws = await p.evaluate(() => JSON.parse(sessionStorage.getItem('ss-mock-platform')).workspaces.filter((w) => w.name === 'Công ty Thử Nghiệm').length);
  ok(ws === 1, `created ${ws} workspaces`);
});

// Theme / language / responsive evidence
// Third-party sign-in (Google / Microsoft). In api-mock the provider page is a simulator; the real OAuth runs server-side.
const ssoPick = async (provider, email) => {
  await p.getByRole('button', { name: `Tiếp tục với ${{ google: 'Google', microsoft: 'Microsoft', apple: 'Apple' }[provider]}` }).click();
  await p.waitForURL(new RegExp(`/auth/sso-sim/${provider}`));
  if (email) await p.getByRole('button', { name: new RegExp(email.replace('.', '\\.')) }).click();
  else await p.getByRole('button', { name: 'Huỷ', exact: true }).click();
};
await fresh();
await check('SSO: login shows Google + Microsoft + Apple above the email form; Google → existing account → workspaces', async () => {
  await go('/login');
  const sso = p.locator('[data-state=sso-options]');
  ok(await sso.isVisible(), 'no SSO block');
  ok((await p.locator('.ax-sso-btn').count()) === 3, 'expected 3 provider buttons');
  const box = await sso.boundingBox(); const form = await p.locator('form.ax-form').boundingBox();
  ok(box.y < form.y, 'SSO block should sit above the email form');
  ok(/Gmail, Google Workspace, Outlook, Microsoft 365 hoặc Apple ID/.test(await body()), 'provider hint missing');
  await shot('sso-login');
  await ssoPick('google', 'an@example.com');
  await p.waitForURL(/\/workspaces/); await wsReady();
  ok(/an@example\.com/.test(await body()), 'not signed in as an@');
});
await fresh();
await check('SSO: cancel at provider → login with neutral notice; form still usable', async () => {
  await go('/login'); await ssoPick('microsoft', null);
  await p.waitForURL(/\/login\?sso=cancelled&provider=microsoft/);
  // The URL changes before the login screen renders the notice: wait for it (slow CI runners).
  ok(await p.locator('[data-state=sso-cancelled]').waitFor({ state: 'visible', timeout: 5000 }).then(() => true, () => false), 'no cancel notice');
  ok(/huỷ đăng nhập với Microsoft/.test(await body()), 'provider name missing');
  ok(await p.locator('#login-email').isEnabled(), 'form disabled');
});
await check('SSO sign-up: new email creates an account but opens no workspace without an invitation', async () => {
  await go('/login'); await ssoPick('apple', 'khach@example.com');
  await p.waitForURL(/\/workspaces/); await wsReady();
  ok(await p.locator('[data-state=no-workspace]').isVisible(), 'not waiting for invitation');
  ok(/Đang chờ lời mời/.test(await body()) && /khach@example\.com/.test(await body()), 'waiting copy');
  ok(!(await p.locator('a[href$="/onboarding"]').count()), 'create-workspace offered without permission');
  await go('/onboarding'); await p.waitForTimeout(600); ok(/\/workspaces$/.test(p.url()), 'onboarding not guarded: ' + p.url());
  await shot('sso-signup-waiting');
});
await fresh();
await check('SSO linking: provider email of an existing password account links it, shows security notice, pending invitation joins', async () => {
  await go('/login'); await ssoPick('google', 'hoa@example.com');
  await p.waitForURL(/\/workspaces\?linked=google/); await p.waitForSelector('[data-state=invitations-pending]');
  ok(await p.locator('[data-state=sso-linked]').isVisible(), 'no linked notice');
  ok(/email thông báo bảo mật/.test(await body()), 'security email not mentioned');
  await shot('sso-linked-invited');
  await p.getByRole('button', { name: 'Tham gia' }).click();
  await p.waitForSelector('.ws-option'); ok(/Hạ Long Logistics/.test(await body()), 'not joined');
  ok(!(await p.locator('[data-state=invitations-pending]').count()), 'invitation still pending');
});
await check('SSO: unverified provider email is refused', async () => {
  await go('/login'); await ssoPick('microsoft', 'chua-xac-minh@example.com');
  await p.waitForURL(/sso=unverified/);
  ok(await p.locator('[data-state=sso-unverified]').isVisible(), 'no notice');
});
await check('SSO: forged code, provider error and unknown reason fail safely', async () => {
  await go('/auth/callback?code=forged-code'); await p.waitForURL(/\/login\?sso=failed/);
  ok(await p.locator('[data-state=sso-failed]').isVisible(), 'no failure notice');
  await go('/auth/callback?error=server_error'); await p.waitForURL(/\/login\?sso=failed/);
  await go('/login?sso=<script>&provider=evil'); ok(await p.locator('[data-state=sso-failed]').isVisible(), 'unknown reason should map to failed');
  ok(!/evil/.test(await body()), 'raw provider param rendered');
});
await check('SSO: return path survives the round trip; external next is dropped', async () => {
  await go('/login?next=%2Fapp%2Fcrm%2Fleads'); await ssoPick('google', 'an@example.com');
  await p.waitForURL(/\/workspaces\?next=%2Fapp%2Fcrm%2Fleads/); await wsReady();
  await fresh();
  await go('/login?next=%2F%2Fevil.example'); await ssoPick('google', 'an@example.com');
  await p.waitForURL(/\/workspaces/); ok(!/evil/.test(p.url()), 'open redirect: ' + p.url());
});
await fresh();
await check('SSO invitation: wrong provider email → mismatch notice; invited email → joins workspace', async () => {
  await go('/invite/inv-new');
  ok(await p.locator('[data-state=sso-options]').isVisible(), 'no SSO on invitation');
  ok(/hoặc tạo mật khẩu/.test(await body()), 'divider copy');
  await shot('sso-invite');
  await ssoPick('google', 'an@example.com');
  await p.waitForURL(/\/invite\/inv-new\?sso=mismatch/);
  ok(await p.locator('[data-state=sso-invite-mismatch]').isVisible(), 'no mismatch notice');
  ok(/moi@example\.com/.test(await body()), 'invited email not shown');
  await shot('sso-invite-mismatch');
  await ssoPick('microsoft', 'moi@example.com');
  await p.waitForURL(/\/workspaces/); await wsReady();
  ok(/Sao Mai Trading/.test(await body()), 'workspace not joined');
});
await fresh({ width: 1440, height: 900 }, { 'ss-lang': 'en', 'ss-theme': 'dark' });
await check('SSO: EN + dark copy, provider marks keep their colours', async () => {
  await go('/login');
  const t = await body();
  ok(/Continue with Google/.test(t) && /Continue with Microsoft/.test(t) && /or sign in with email/.test(t), 'EN copy');
  ok(!/Tiếp tục với|hoặc đăng nhập/.test(t), 'untranslated VI');
  ok(await p.locator('.ax-sso-btn[data-provider=google] path[fill="#4285F4"]').count() === 1, 'Google mark');
  await shot('sso-login-en-dark');
});

// Self-registration + email verification; workspaces only through invitations (PO decisions).
await fresh();
await check('Sign-up: link from login, validation, neutral confirmation; unverified login refused with resend', async () => {
  await go('/login'); await p.getByRole('link', { name: 'Đăng ký' }).click(); await p.waitForURL(/\/signup/);
  ok((await p.locator('.ax-sso-btn').count()) === 3, 'SSO on sign-up');
  await p.getByRole('button', { name: 'Tạo tài khoản' }).click(); await p.waitForTimeout(200);
  ok((await p.locator('.ax-err').count()) === 3, 'expected 3 field errors');
  await p.fill('#signup-name', 'Khách Mới'); await p.fill('#signup-email', 'dangky@example.com'); await p.fill('#signup-password', 'mot-cum-tu-dai');
  await p.getByRole('button', { name: 'Tạo tài khoản' }).click();
  await p.waitForSelector('[data-state=signup-sent]');
  ok(/Nếu email này chưa có tài khoản/.test(await body()), 'confirmation must be neutral');
  await shot('signup-sent');
  await go('/login'); await p.fill('#login-email', 'dangky@example.com'); await p.fill('#login-password', 'mot-cum-tu-dai');
  await p.locator('form button[type=submit]').click(); await p.waitForSelector('[data-state=login-unverified]');
  await p.getByRole('button', { name: 'Gửi lại email xác minh' }).click(); await p.waitForTimeout(500);
  ok(/đã gửi lại liên kết/.test(await body()), 'resend confirmation');
});
await check('Sign-up with an existing email gives the same response (no enumeration)', async () => {
  await go('/signup');
  await p.fill('#signup-name', 'Ai Đó'); await p.fill('#signup-email', 'an@example.com'); await p.fill('#signup-password', 'mot-cum-tu-dai');
  await p.getByRole('button', { name: 'Tạo tài khoản' }).click(); await p.waitForSelector('[data-state=signup-sent]');
});
await check('Verify email: valid link → verified → login → waiting for invitation; expired link → resend', async () => {
  await go('/verify-email?token=ver-valid'); await p.waitForSelector('[data-state=email-verified]');
  await login('pending@example.com');
  ok(await p.locator('[data-state=no-workspace]').isVisible(), 'not waiting');
  await fresh();
  await go('/verify-email?token=ver-expired'); await p.waitForSelector('[data-state=verify-expired]');
  await p.fill('#verify-email', 'pending@example.com'); await p.getByRole('button', { name: 'Gửi lại liên kết' }).click();
  await p.waitForSelector('[data-state=verify-resent]');
});
await fresh();
await check('Workspace picker: account without invitation waits (no create); invited account joins from the picker', async () => {
  await login('solo@example.com');
  ok(await p.locator('[data-state=no-workspace]').isVisible(), 'not waiting');
  ok(!(await p.locator('a[href$="/onboarding"]').count()), 'create offered without permission');
  await fresh(); await login('hoa@example.com');
  ok(await p.locator('[data-state=invitations-pending]').isVisible(), 'no pending invitation');
  ok(!(await p.locator('[data-state=sso-linked]').count()), 'linked notice without SSO');
  await shot('workspaces-invited');
});

for (const [name, vp, prefs, path, who] of [
  ['login-dark', { width: 1440, height: 900 }, { 'ss-theme': 'dark' }, '/login', null],
  ['login-en', { width: 1440, height: 900 }, { 'ss-lang': 'en' }, '/login', null],
  ['login-mobile', { width: 390, height: 844 }, {}, '/login', null],
  ['home-dark-en', { width: 1440, height: 900 }, { 'ss-theme': 'dark', 'ss-lang': 'en' }, '/app', 'an@example.com'],
  ['modules-mobile', { width: 390, height: 844 }, {}, '/app/admin/modules', 'an@example.com'],
  ['modules-tablet-dark', { width: 834, height: 1112 }, { 'ss-theme': 'dark' }, '/app/admin/modules', 'an@example.com'],
  ['forgot-en-dark', { width: 390, height: 844 }, { 'ss-theme': 'dark', 'ss-lang': 'en' }, '/forgot-password', null],
  ['sso-login-mobile-en', { width: 390, height: 844 }, { 'ss-lang': 'en' }, '/login', null],
  ['sso-invite-tablet-dark', { width: 834, height: 1112 }, { 'ss-theme': 'dark' }, '/invite/inv-new', null],
  ['signup-mobile-en-dark', { width: 390, height: 844 }, { 'ss-theme': 'dark', 'ss-lang': 'en' }, '/signup', null],
]) {
  await fresh(vp, prefs);
  await check(`Render ${name} (${vp.width}px${prefs['ss-theme'] ? ', dark' : ''}${prefs['ss-lang'] ? ', EN' : ''}) without horizontal overflow`, async () => {
    if (who) {
      await go('/login');
      await p.fill('#login-email', who); await p.fill('#login-password', PW);
      await p.locator('form button[type=submit]').click(); await p.waitForURL(/\/workspaces/);
      await p.locator('.ws-option').first().click(); await p.waitForURL(/\/app/);
    }
    await go(path);
    const overflow = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    ok(overflow <= 0, `horizontal overflow ${overflow}px`);
    if (prefs['ss-lang'] === 'en') { const t = await body(); ok(!/Đăng nhập|Không gian làm việc|Phân hệ|Quên mật khẩu/.test(t), 'untranslated VI text: ' + (t.match(/Đăng nhập|Không gian làm việc|Phân hệ|Quên mật khẩu/) || [])[0]); }
    await shot(name);
  });
}

await b.close();
for (const r of results) console.log(r.join(' | '));
const failed = results.filter((r) => r[0] === 'FAIL').length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);

// Visual matrix for the redesigned Production P0 screens (api-mock build only).
// Captures every primary screen × theme (light/dark) × language (vi/en) × viewport (1440/834/390),
// asserts no horizontal overflow and no untranslated Vietnamese in EN, then — when BASELINE is set —
// compares each capture that has a baseline image (pixel diff in the browser, no extra dependencies).
// Usage: BASE=http://127.0.0.1:4176 OUT=qa/out/p0-visual [BASELINE=qa/baseline/p0] [ONLY=login,forgot] node qa/prod-ui-p0-visual.mjs
import { chromium } from 'playwright';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const base = process.env.BASE ?? 'http://127.0.0.1:4176';
const out = process.env.OUT ?? 'qa/out/p0-visual';
const baseline = process.env.BASELINE;
const only = process.env.ONLY?.split(',');
const PW = 'Sotasync-2026';
mkdirSync(out, { recursive: true });
const VIEWPORTS = { desktop: { width: 1440, height: 900 }, tablet: { width: 834, height: 1112 }, mobile: { width: 390, height: 844 } };
const VI = /Đăng nhập|Không gian làm việc|Phân hệ|Quên mật khẩu|Mật khẩu|Lời mời|Tiếp tục|Đội ngũ|mời bạn/;

const login = async (p, email, next = '') => {
  await p.goto(`${base}/login${next}`, { waitUntil: 'networkidle' });
  await p.fill('#login-email', email); await p.fill('#login-password', PW);
  await p.locator('form button[type=submit]').click();
  await p.waitForURL(/\/(workspaces|invite)/);
};
const go = (p, path) => p.goto(base + path, { waitUntil: 'networkidle' });
const stable = (p) => p.evaluate(() => document.fonts.ready).then(() => p.waitForTimeout(150));

/** name → steps to reach the state. Each runs in a fresh context. */
const SCREENS = {
  'login': async (p) => { await go(p, '/login'); await p.waitForSelector('[data-state=sso-options]'); },
  'login-expired': async (p) => { await go(p, '/login?expired=1&next=%2Fapp'); await p.waitForSelector('[data-state=sso-options]'); },
  'login-error': async (p) => { await go(p, '/login'); await p.waitForSelector('[data-state=sso-options]'); await p.fill('#login-email', 'an@example.com'); await p.fill('#login-password', 'sai-mat-khau'); await p.locator('form button[type=submit]').click(); await p.waitForSelector('[data-state=auth-error]'); },
  'forgot': async (p) => { await go(p, '/forgot-password'); },
  'forgot-sent': async (p) => { await go(p, '/forgot-password'); await p.fill('#forgot-email', 'an@example.com'); await p.locator('form button[type=submit]').click(); await p.waitForSelector('[data-state=reset-requested]'); },
  'reset': async (p) => { await go(p, '/reset-password?token=rst-valid'); await p.waitForSelector('#reset-password'); await p.fill('#reset-password', 'ngan'); await p.fill('#reset-confirm', 'khac'); await p.locator('form button[type=submit]').click(); },
  'reset-expired': async (p) => { await go(p, '/reset-password?token=rst-expired'); await p.waitForSelector('[data-state=token-expired]'); },
  'invite-new': async (p) => { await go(p, '/invite/inv-new'); await p.waitForSelector('[data-state=sso-options]'); },
  'signup': async (p) => { await go(p, '/signup'); await p.waitForSelector('[data-state=sso-options]'); },
  'signup-sent': async (p) => { await go(p, '/signup'); await p.fill('#signup-name', 'Khách Mới'); await p.fill('#signup-email', 'dangky@example.com'); await p.fill('#signup-password', 'mot-cum-tu-dai'); await p.locator('form button[type=submit]').click(); await p.waitForSelector('[data-state=signup-sent]'); },
  'verify-expired': async (p) => { await go(p, '/verify-email?token=ver-expired'); await p.waitForSelector('[data-state=verify-expired]'); },
  'login-unverified': async (p) => { await go(p, '/login'); await p.waitForSelector('[data-state=sso-options]'); await p.fill('#login-email', 'pending@example.com'); await p.fill('#login-password', 'Sotasync-2026'); await p.locator('form button[type=submit]').click(); await p.waitForSelector('[data-state=login-unverified]'); },
  'invite-sso-mismatch': async (p) => { await go(p, '/invite/inv-new?sso=mismatch&provider=microsoft'); await p.waitForSelector('[data-state=sso-invite-mismatch]'); await p.waitForSelector('[data-state=sso-options]'); },
  'invite-wrong-account': async (p) => { await login(p, 'viewer@example.com'); await go(p, '/invite/inv-existing'); await p.waitForSelector('[data-state=invite-wrong-account]'); },
  'invite-expired': async (p) => { await go(p, '/invite/inv-expired'); await p.waitForSelector('[data-state=invite-expired]'); },
  'workspaces': async (p) => { await login(p, 'an@example.com'); await p.waitForSelector('.ws-option'); },
  'no-workspace': async (p) => { await login(p, 'solo@example.com'); await p.waitForSelector('[data-state=no-workspace]'); },
  'workspaces-invited': async (p) => { await login(p, 'hoa@example.com'); await p.waitForSelector('[data-state=invitations-pending]'); },
  'onboarding-1': async (p) => { await login(p, 'new@example.com'); await go(p, '/onboarding'); await p.fill('#ob-name', 'Công ty Thử Nghiệm'); },
  'onboarding-2': async (p) => { await login(p, 'new@example.com'); await go(p, '/onboarding'); await p.fill('#ob-name', 'Công ty Thử Nghiệm'); await p.locator('form[data-step="1"] button[type=submit]').click(); await p.waitForSelector('[data-step="2"]'); },
  'onboarding-3': async (p) => { await SCREENS['onboarding-2'](p); await p.locator('[data-step="2"] .ax-actions .ax-btn.primary').click(); await p.waitForSelector('[data-step="3"]'); await p.fill('#ob-email', 'dongnghiep@example.com'); await p.locator('form.ax-invite button[type=submit]').click(); await p.waitForSelector('[data-state=invite-sent]'); },
  'onboarding-done': async (p) => { await SCREENS['onboarding-3'](p); await p.locator('[data-step="3"] .ax-actions .ax-btn.primary').click(); await p.waitForSelector('[data-state=onboarding-complete]'); },
};

const b = await chromium.launch();
const results = [];
const diffPage = await (await b.newContext()).newPage();
async function diff(a, c) {
  return diffPage.evaluate(async ([x, y]) => {
    const load = (s) => new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.src = 'data:image/png;base64,' + s; });
    const [ia, ib] = await Promise.all([load(x), load(y)]);
    if (ia.width !== ib.width || ia.height !== ib.height) return 1;
    const cv = (i) => { const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0); return g.getImageData(0, 0, i.width, i.height).data; };
    const da = cv(ia), db = cv(ib); let n = 0;
    for (let k = 0; k < da.length; k += 4) if (Math.abs(da[k] - db[k]) + Math.abs(da[k + 1] - db[k + 1]) + Math.abs(da[k + 2] - db[k + 2]) > 48) n++;
    return n / (da.length / 4);
  }, [a.toString('base64'), c.toString('base64')]);
}

for (const [name, run] of Object.entries(SCREENS)) {
  if (only && !only.includes(name)) continue;
  for (const theme of ['light', 'dark']) for (const lang of ['vi', 'en']) for (const [vpName, vp] of Object.entries(VIEWPORTS)) {
    const id = `${name}--${theme}-${lang}-${vpName}`;
    const ctx = await b.newContext({ viewport: vp, deviceScaleFactor: 1, reducedMotion: 'reduce' });
    await ctx.addInitScript(([t, l]) => { localStorage.setItem('ss-theme', t); localStorage.setItem('ss-lang', l); }, [theme, lang]);
    const p = await ctx.newPage();
    const errs = [];
    p.on('pageerror', (e) => errs.push(e.message));
    try {
      await run(p); await stable(p);
      const overflow = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (overflow > 0) throw new Error(`horizontal overflow ${overflow}px`);
      if (lang === 'en') { const m = (await p.locator('body').innerText()).match(VI); if (m) throw new Error('untranslated VI: ' + m[0]); }
      if (errs.length) throw new Error('page error: ' + errs[0]);
      const png = await p.screenshot({ path: `${out}/${id}.png` });
      let note = '';
      const bl = baseline && `${baseline}/${id}.png`;
      if (bl && existsSync(bl)) { const r = await diff(readFileSync(bl), png); note = `diff ${(r * 100).toFixed(2)}%`; if (r > 0.01) throw new Error(`visual diff ${(r * 100).toFixed(2)}% vs baseline`); }
      results.push(['PASS', id, note]);
    } catch (e) { results.push(['FAIL', id, String(e.message).split('\n')[0]]); }
    await ctx.close();
  }
}
await b.close();
writeFileSync(`${out}/results.json`, JSON.stringify(results, null, 1));
for (const r of results.filter((x) => x[0] === 'FAIL')) console.log(r.join(' | '));
const failed = results.filter((r) => r[0] === 'FAIL').length;
console.log(`\n${results.length - failed}/${results.length} visual matrix captures passed`);
process.exit(failed ? 1 : 0);

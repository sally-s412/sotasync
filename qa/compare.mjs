// Captures FE at the same viewport as each Figma reference (fresh state) and writes side-by-side PNGs.
import { createRequire } from 'module'; const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const base = process.env.BASE || 'http://localhost:4173/';
const ref = process.env.REF || '/home/user/qa/figma';
const out = 'qa/compare'; require('fs').mkdirSync(out, { recursive: true });
const pairs = [
  ['b01-pipeline', 'app/crm/pipeline', 1100],
  ['b05-quote-approval', 'app/erp/quotes/BG-2026-0142', 1100],
  ['b11-home', 'app/home', 1400],
  ['b15a-payment', 'app/erp/receivables', 1024, 'pay'],
  ['e01-admissions', 'app/edu/inquiries', 1100],
  ['e02-assign', 'app/edu/inquiries/q-linh?tab=assign', 1252],
  ['e07-dashboard', 'app/edu/dashboard', 1024],
  ['header-open', '', 900, 'menu'],
];
const b = await chromium.launch();
for (const [name, route, h, act] of pairs) {
  const ctx = await b.newContext({ viewport: { width: 1440, height: h } });
  const p = await ctx.newPage();
  await p.goto(base + '#/' + route); await p.waitForTimeout(700);
  if (act === 'menu') { await p.click('#nav-trigger-products'); await p.waitForTimeout(250); }
  if (act === 'pay') { await p.locator('tbody button:not([disabled]):has-text("Ghi nhận thu") >> nth=0').click(); await p.waitForTimeout(400); }
  await p.screenshot({ path: `${out}/${name}-fe.png` });
  await ctx.close();
}
await b.close();

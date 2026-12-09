# SotaSync · Techfest 2026 Sales Review PoC (FE)

Landing (VI/EN, Light/Dark) + Demo Entry + PoC workspace (Business and Education journeys).
**All data is a demo fixture. There is no backend and nothing is backend-verified. Email sending is simulated** (no provider is configured).

## Run

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # type-check (tsc -b) + production build to dist/
npm run preview    # serve dist/ on http://localhost:4173
```

QA (needs Playwright + Chromium; run `npm run preview` first):

```bash
BASE=http://localhost:4173/ node qa/run-qa.mjs     # 22 interaction checks, screenshots to qa/screens
REF=/path/to/figma-exports node qa/compare.mjs     # FE captures at the Figma frame viewport, to qa/compare
```

Routing is `HashRouter` with `base: './'`, so `dist/` works from any static host or sub-path, and refreshing a deep link (for example `#/app/erp/receivables`) keeps the route.
Demo progress lives in `sessionStorage` (`ss-demo-v1`) and can be reset from the user menu or the Demo Entry page. Theme and language are kept in `localStorage`.

## Structure

| Path | Contents |
|---|---|
| `src/design-system/` | `tokens.css` (`--ss-*` Landing V5.1, `--mk-*` marketing, `--kk-*` PoC; light plus `[data-theme=dark]`), `Logo.tsx` (canonical SotaSync brand component), `Icon.tsx` (Figma SVGs), theme provider |
| `src/i18n/` | VI→EN dictionary and `figma-copy.json` (EN taken from the Figma EN frames) |
| `src/components/landing/` | Header and mega menu, Hero, Explorer, Workflow, Demo selector, Consultation form, Footer |
| `src/components/ui/` | PoC primitives (PageHeader, Tabs, Pill, DemoTag, Btn, Card, Drawer, Modal, Toast, Field…) and `app.css` |
| `src/layouts/` | `AppShell` (sidebar, topbar, journey bar) and `journey.ts` |
| `src/pages/landing`, `src/pages/poc` | Landing page, Demo Entry, 404 |
| `src/features/{crm,erp,ai,hrm,dashboard,education}` | PoC screens |
| `src/data/demo/` | Vietnamese fixtures copied from the Figma PoC frames |
| `src/store/demo.tsx` | Journey state machine (reducer) |

## Demo rules you can see in the UI
- A Sales Order (SO-2026-0057) is created only after internal approval **and** customer acceptance.
- The pipeline blocks moving the Thép Đại Việt deal to "Thành công" before both confirmations.
- AI email flow: draft → human review → recipient verification → confirm modal → queued (MSG-2026-2219, duplicate-safe) → "sent (simulated)". "Delivered" stays pending, because there is no provider webhook.
- Payment: overpaying is blocked, and partial payments update the remaining balance (1.280.000.000 → 780.000.000 ₫).
- Consultation form: field validation. An email ending in `@fail.demo` shows the network-error state, and sending the same email twice shows the duplicate state.
- Education is an Admissions CRM (inquiry → counselor → contact → program → application → AI email → dashboard). It is not an LMS or SIS.

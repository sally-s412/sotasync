# Changelog

## 2026-12-09 — branch `claude/fe-full-product`
- Source build replaces the static `dist` commit; Vercel builds with `npm run build` (`vercel.json`).
- BrowserRouter with path URLs; old `/#/…` links redirect.
- Shared domain model, seed and services; CRM, ERP Lite, Dashboards, HRM Lite, AI & Automation, Admissions CRM, Platform Admin, profile/preferences/notifications.
- Honest states: emails stop at "queued"; payments are manual records; integrations show "not connected" with a request action; automation runs on demand.
- Demo entry with workspace + role picker; AI suggestions scoped by role.
- EN coverage for app chrome, tables, buttons, statuses, dialogs.
- Landing: five-module overview; production copy edits ported to source (status badges hidden, no PoC/Techfest wording); consultation form posts to `VITE_CONSULT_ENDPOINT` and no longer fakes success.
- QA suite rewritten for path routes (63 checks).
- Dark mode re-based on the landing hero blue (page `#0e2561`, surfaces `#14307a`–`#16357f`) for landing and app; dark hero now uses the same gradient as light (as in Figma). New `--kk-link` / Figma `color/link` for text links; dark muted, danger and viz violet lightened after contrast checks. Figma dark-mode variables (V5.1 Semantic, KK / Direction D Dark, Marketing Color) updated to the same values.
- Figma: section `405:26249` “12 — FULL PRODUCT · MÀN HÌNH MỚI” adds 34 Desktop 1440 · Light · VI app frames (account, CRM, ERP Lite, dashboards, HRM Lite, AI settings/automations, admissions, platform admin) plus the landing five-module block in Light and Dark. Built from Nav Item / Button / Status Badge / Command Search components and KK / Direction (mode D) and V5.1 Semantic variables; sidebar follows `src/app/nav.ts`. Content is demo data.

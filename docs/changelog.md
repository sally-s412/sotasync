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

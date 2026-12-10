# SotaSync — frontend

Landing (VI/EN, Light/Dark), demo entry and the SotaSync product app: CRM, ERP Lite, HRM Lite, Dashboards, AI & Automation, Admissions CRM and Platform Admin.
Data is sample data kept in the browser (`localStorage`). There is no backend yet: emails stop at "queued", payments are manual records, integrations are not connected. See `docs/api-readiness.md`.

## Run
```bash
npm install
npm run dev       # http://localhost:5173
npm run build     # type-check + production build to apps/web/dist/
npm run preview   # http://localhost:4173
```
QA (Playwright + Chromium, with `npm run preview` running): `BASE=http://localhost:4173 node qa/run-qa.mjs`

Environment: `VITE_CONSULT_ENDPOINT` (landing consultation form, POST JSON), `VITE_API_BASE` (future backend adapter).

## Structure
| Path | Contents |
|---|---|
| `apps/web` | The web app (Landing, Demo, product UI). Paths below are relative to `apps/web/` |
| `packages/domain` | Framework-free domain types and rules (shared by web and, later, api) |
| `packages/contracts`, `packages/config` | API contracts (PR-B) · shared TypeScript config |
| `src/domain` | Status labels; `types.ts`/`rules.ts` re-export `@sotasync/domain` |
| `src/data/seed` | Deterministic sample data |
| `src/services` | Store + services per module (business-rule validation, audit, notifications); `api/` proposed contracts |
| `src/components/ui`, `src/components/kit` | Primitives and the app UI kit (tables, forms, charts, kanban, dialogs) |
| `src/components/landing`, `src/pages` | Landing sections, landing page, demo entry, not found |
| `src/app` | App shell and navigation |
| `src/features/*` | Screens per module |
| `src/i18n` | VI→EN dictionaries |
| `docs/` | Coverage matrix, screen inventory, backlog, design system, navigation, data map, API readiness, QA checklist, changelog |

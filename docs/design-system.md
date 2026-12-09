# Design system reference — Bright Midnight Intelligence

Source of truth: `src/design-system/tokens.css` (mirrors Figma variables). Light is `:root`, dark is `:root[data-theme='dark']`.

Dark mode (09/12) uses the landing hero blue family instead of near-black navy: page/canvas `#0e2561` (the hero gradient start), surfaces `#14307a`–`#16357f`, raised `#1b3d8e`, borders `#2b4c96`/`#3a5ca8`, nav `#0c2159`. The dark hero uses the same gradient as light (`#0e2561 → #14327e → #1c46a8`), matching Figma. Text-only primary uses `--kk-link` (`#9cc0ff` in dark, 5.4:1 on surfaces; Figma `color/link`) because `--kk-primary` falls to ~3:1 on blue. Muted text `#aebfdc` (≥5.3:1). Dark danger text `#fc9a9a`. Dark viz palette re-validated on `#14307a`: violet moved to `#9b72fa` for ≥3:1.

## Token families
| Prefix | Used by | Examples |
|---|---|---|
| `--ss-*` | Landing | `--ss-bg-page`, `--ss-surface-default`, `--ss-text-primary/secondary/accent`, `--ss-border-subtle/strong`, `--ss-accent-bright` |
| `--mk-*` | Marketing accents | `--mk-accent-primary`, `--mk-text-primary` |
| `--kk-*` | Product app | `--kk-canvas`, `--kk-surface`, `--kk-surface-alt`, `--kk-border(-strong)`, `--kk-text(-muted)`, `--kk-primary(-hover)`, `--kk-success/warning/danger`, `--kk-focus-ring`, `--kk-radius-sm/md` |
| `--viz-*` | Charts (`src/components/kit/kit.css`) | Categorical `--viz-1..4`; magnitude uses one hue `--viz-seq` |

Palette: Midnight Navy (surfaces/dark), Sapphire (primary), Azure (accents/links), Porcelain (light canvas).

## Chart palette (validated)
| Mode | `--viz-1` | `--viz-2` | `--viz-3` | `--viz-4` | Notes |
|---|---|---|---|---|---|
| Light | `#1947b9` | `#0ea5a4` | `#7c5cff` | `#f59e0b` | Amber has a contrast warning → charts always show labels/legend |
| Dark | `#5b8df7` | `#0d9488` | `#9b72fa` | `#d97706` | Tritan separation 6.1 → legend + labels required |
Rules: one axis per chart; hues assigned in fixed order; every chart has a table view or labelled values; status colours are never reused as series colours.

## Components
- `src/components/ui/primitives.tsx` — PageHeader, Tabs, Pill (tones: info/success/warning/danger/neutral/ai), Btn (primary/secondary/ghost/danger), Card, Drawer, Modal, Empty, Field, Toast.
- `src/components/kit/kit.tsx` — DataTable (URL-synced search/sort/filter/paging, loading skeleton, empty state), FormDrawer (typed fields + validation), confirmDialog, toast, Kpi, DL, History, Seg, BarList, ColumnChart, Stack100, Funnel, Kanban (drag + keyboard), NotFoundCard, ErrorBoundary.
- `src/features/shared` — Header (translated), Status, Owner.
- Brand: `src/design-system/Logo.tsx` (horizontal/compact/symbol/app-icon × light/dark).

## Copy rules
No internal delivery labels in the UI. Never state an email was sent, a payment processed or data saved to a server when it was not. Use "Trong hàng đợi gửi", "Ghi nhận thanh toán thủ công", "Chưa kết nối", "Yêu cầu kết nối".

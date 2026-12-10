# ADR-005 — Frontend data adapters (Demo vs Production)

Status: **Proposed** · 2026-12-10

## Problem
Screens read the whole dataset synchronously (`useDb()`, 76 call sites) and mutate synchronously. A real API returns pages, is asynchronous, can fail, and is authoritative.

## Decision (proposed)
```
UI → use-case hooks (packages/web data port) → adapter
                                         ├─ mock: selects/mutates the browser store (Demo)
                                         └─ api : TanStack Query + typed client from packages/contracts
```
- **Port**: `DataPort` = typed query hooks (`useLeads(query)`, `useLead(id)`, `useSalesKpis(range)`) + async commands (`createLead(input, {idempotencyKey})`).
- **Selection at build time**: `VITE_DATA_MODE=mock|api`. The Demo build is `mock` (default, unchanged). Staging/Production builds are `api`; the mock adapter is tree-shaken out and **there is no runtime fallback to mock**. If the API is unreachable the UI shows the error state.
- **Commands**: return Promises; buttons disable while pending; sensitive creates carry an `Idempotency-Key` generated per form submission; updates send `If-Match: <version>` and handle `412` with a reload prompt.
- **Errors**: problem+json `code` mapped to the existing VI/EN toast/field-error UI.
- **Migration path**: module by module (CRM first). A screen moves from `useDb()` to hooks only when both adapters implement its hooks; the mock adapter wraps today's services, so Demo behaviour is unchanged and the 63 QA checks keep passing.

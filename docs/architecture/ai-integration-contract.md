# AI integration contract — SotaSync platform ↔ AI service (draft v0.1)

Status: **Draft for review with Tùng.** Owners: platform side = Claude (Full-stack lead); AI side = Tùng (AI Engineering Lead). Nothing here prescribes models, prompts, RAG or agent design — those belong to the AI service.

## 1. Boundary
```
FE ──(session)──▶ SotaSync API ──(service token, HTTPS)──▶ AI Service (Tùng)
                       ▲                                        │
                       └──── tool calls (service token + user delegation) ◀──┘
```
- The **API is the only door to business data.** The AI service never receives database credentials, never connects to Postgres, never reads another tenant's data.
- Every AI call carries a **delegation context**: `tenantId`, `userId`, the user's effective permissions and enabled modules at the time of the request, `requestId`. The AI service may only act within it; the API re-checks it on every tool call.
- **No autonomous sensitive actions** (AI-01/02, MAIL-01): the AI may *propose*; sending email, changing a state, recording money, assigning people requires a `human_approval` recorded by the platform.

## 2. Platform → AI service (Tùng implements)
| Endpoint | Purpose | Notes |
|---|---|---|
| `POST /v1/runs` | Start an AI capability run | body: `{ runId, capability: "summary"|"draft_email"|"suggest_followups"|…, delegation, subject: {type,id}, input, locale, callbackUrl }` → `202 { externalRunId }` |
| `GET /v1/runs/:externalRunId` | Status/result poll | `{ status: queued|running|succeeded|failed|cancelled, output?, usage? }` |
| `POST /v1/runs/:externalRunId/cancel` | Cancel | |
| `GET /v1/capabilities` | Discovery: capability list, input/output JSON schemas, version | Platform validates against these schemas |

Callbacks (AI → platform): `POST /v1/ai/callbacks/runs` signed with HMAC-SHA256 (`X-SotaSync-Signature`, timestamp, 5-min skew), idempotent by `externalRunId + seq`.

## 3. AI service → Platform (Claude implements): tool API
`POST /v1/ai/tools/{tool}` with service token + `X-Delegation` (signed, short-lived token minted by the platform for that run; carries tenant, user, run, expiry).

| Tool (initial set) | Kind | Permission checked | Approval |
|---|---|---|---|
| `crm.get_account_overview`, `crm.search`, `crm.list_activities` | read | `crm.view` | no |
| `erp.get_quote`, `finance.get_receivables` | read | `erp.view` | no |
| `edu.get_inquiry` | read | `edu.view` | no |
| `mail.create_draft` | write (draft only) | `ai.use` | no — draft is inert |
| `crm.create_activity_suggestion` | write (suggestion) | `ai.use` | no — shown as suggestion |
| `mail.request_send` | sensitive | `ai.send` | **yes** — creates a pending `human_approval`; send happens only after the user confirms in the UI |
| any state change (stage, assignment, payment, approval) | sensitive | domain permission | **yes**, or not exposed |

Each call is written to `ai_tool_calls` (tool, redacted args, decision, result reference). Reads return only fields the delegated user may see (same serializers as the UI API); PII minimisation per tool.

## 4. Platform-side records (ERD §Mail & AI)
`ai_requests`, `ai_executions` (externalRunId, model reference string supplied by the AI service, token usage, latency, outcome), `ai_tool_calls`, `human_approvals`. Usage metadata enables per-tenant quotas/billing later.

## 5. Async jobs/events
Platform outbox events the AI service may subscribe to (webhook, signed): `lead.created`, `opportunity.stage_changed`, `quote.decided`, `receivable.overdue`, `ticket.sla_at_risk`, `inquiry.assigned`. Payload = ids + minimal fields; the AI service fetches details through tools (so permissions apply).

## 6. Non-functional
- Timeouts: run start ≤ 2 s (async), tool calls ≤ 5 s p95. Retries with idempotency keys on both sides.
- Rate limits per tenant and per user; kill switch per tenant (`tenant_modules.ai`).
- Observability: shared `requestId`/`traceparent` (W3C) across calls.
- Environments: AI service has its own Staging/Production; Staging API only talks to Staging AI.

## 7. Open points for Tùng
1. Runtime/hosting of the AI service and how it authenticates (proposal: OAuth2 client credentials issued by the platform per environment).
2. Sync vs async capabilities (proposal: all async with callback; summary may be sync ≤ 10 s).
3. Which capabilities are needed for Techfest+1 (summary, email draft, follow-up suggestions per SRS AI-01).
4. Data retention of prompts/outputs inside the AI service and PII handling.
5. Evaluation hooks: where feedback (accepted/edited/dismissed) is sent — proposal: platform emits `ai.suggestion_feedback` events.

## 8. Ownership boundary (Phase 02 confirmation)

| Concern | Tùng (AI service) | Claude (platform) |
|---|---|---|
| LLM provider, prompts, models, RAG, embeddings, agents, tool-selection logic, evaluation, orchestration | ✅ owns | ✗ does not implement |
| Business API the tools call (`/v1/ai/tools/*`), serializers, permission checks | consulted | ✅ owns |
| Tenant + user context, delegation token minting/verification | consulted | ✅ owns |
| Human approval workflow (`human_approvals`, UI to approve/reject, audit) | consumes | ✅ owns |
| Job/event contracts (run start, callback, outbox events) | co-owns (versioned contract) | co-owns |
| Usage metadata storage (tokens, latency, outcome per run) and quotas | reports values | ✅ stores, enforces quotas |
| AI execution UX in the product (run status, review, approval) | consulted | ✅ owns (P2 UI, mock adapter until the AI service exists) |

Platform-side work is limited to contracts, records and UI. **No AI engine code is written on the platform side.** The P2 "AI Execution UX" screens use a mock `AiRunsPort` that returns queued/running/succeeded/failed states; the real adapter is wired when Tùng's `/v1/runs` exists.

## 9. Platform side as implemented (25/12, draft `packages/contracts/openapi/ai.yaml`)
- `POST /api/v1/ai/runs` records the run, then calls `AI_SERVICE_URL/v1/runs` with `{ runId, capability, subject, input, locale, delegation: { token, tenantId, userId, requestId, permissions }, callbackUrl, toolsUrl }`. It expects `202 { externalRunId }`; anything else marks the run `failed`. Without the AI_* variables it returns 503 `AI_NOT_CONFIGURED`.
- Callbacks: `X-SotaSync-Signature: t=<unix>,v1=<hex HMAC-SHA256("<t>.<raw body>")>`. Idempotent by `(runId, seq)`. Out-of-order or post-terminal events are recorded but not applied.
- Tools: `Authorization: Bearer AI_TOOLS_TOKEN` + `X-Delegation` (HMAC token, 15 min, bound to tenant, user, member and run). Membership, role, kill switch and run state are re-checked on every call, and every call is written to `AiToolCall` with redacted arguments. Read tools return minimised fields and **no contact details**. `mail.request_send` resolves the recipient on the platform and creates a `HumanApproval` for the requesting user. The email is queued only after that user approves it.
- Permission names in this codebase: `crm.view` → `customer:read`/`lead:read`/`activity:read`; `erp.view` → `quotation:read`/`invoice:read`; `ai.use` → `ai:use`; `ai.send` → `ai:use` + `email:send`.
- Per-workspace kill switch (`AiSettings.enabled`, off by default) and a rolling-24h run limit.
- **Open with Tùng:** confirm the body shapes above, the output shape `{ text?, draft?, suggestions? }`, the usage fields, and how the AI service authenticates (a static bearer today; OAuth2 client credentials proposed).

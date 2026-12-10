# ADR-007 — Background work on Vercel

Status: **PROPOSED** (needed by D10 "evaluate background workloads separately") · 2026-12-10

Vercel Functions are request-scoped; there is no always-on worker. Each workload is mapped explicitly:

| Workload | Mechanism | Guarantees |
|---|---|---|
| Domain events (quote approved, payment recorded, ticket breached …) | **Transactional outbox** table written in the same DB transaction as the change | Never lost if the transaction commits |
| Outbox dispatch | **Vercel Cron** every minute → `POST /internal/cron/outbox` (auth `CRON_SECRET`) drains a bounded batch (`FOR UPDATE SKIP LOCKED`) and publishes to the job port | At-least-once; ≤ ~1 min latency |
| Job execution (mail send, webhook delivery, retries, SLA checks, exports) | `JobQueue` port with two adapters: **(a) Vercel Queues** push consumers (Beta; at-least-once, retries, visibility timeout ≤ 60 min, TTL ≤ 7 days) **(b) Postgres `jobs` table** drained by cron (fallback while Queues is Beta) | Every handler idempotent (job key); attempts, next_run_at with exponential backoff; dead-letter after N attempts → visible in admin UI |
| Scheduled (quote expiry, SLA timers, digest mail) | Vercel Cron → enqueue | Idempotent per (tenant, entity, period) |
| Inbound provider webhooks (mail delivery status, AI callbacks) | Normal API route: verify signature/HMAC → store in `inbox` (unique provider event id) → 2xx fast → process as a job | Dedup by provider id |
| Outbound customer webhooks (API & Integration) | Job per (subscription, event); HMAC-SHA256 signature + timestamp; retries 1 m → 24 h; auto-disable after repeated failure | Audit per delivery |
| Long jobs (> 5 min: imports, big exports) | Split into chunks/pages, one job per chunk, progress row | No single invocation near the 800 s limit |
| AI orchestration | **Tùng's AI service** (own runtime); platform calls `POST /v1/runs`, receives signed callbacks | Platform never runs long LLM loops |

Default for BE-00/BE-01: adapter **(b) Postgres jobs** (no Beta dependency, zero extra cost); evaluate (a) in BE-02b Mail when volume justifies it. Vercel Workflows is noted but not adopted (pricing not verified first-hand).

Cost: Cron is included; Queues $0.60 / M operations (Hobby includes 1 M); consumer time is billed as function compute.

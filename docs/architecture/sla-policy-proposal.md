# Customer Care SLA policy — proposal (D7)

Status: **REQUIRES PO APPROVAL** (defaults only; every value is per-tenant configuration, nothing hard-coded). Replaces the 24 h constant in KimKim-ERP-API `business.ts`.

## Suggested defaults (business hours)
| Priority | Example | First response | Resolution | Escalate at |
|---|---|---|---|---|
| P1 Urgent | Service down, payment blocked | 1 h | 4 h | 50% and 100% |
| P2 High | Key feature broken, many users | 4 h | 1 business day | 75% and 100% |
| P3 Normal (default) | Question, single-user issue | 8 h | 3 business days | 100% |
| P4 Low | Request, feedback | 1 business day | 5 business days | 100% |

## Calendar
- Business hours default Mon–Fri 08:30–17:30, `Asia/Ho_Chi_Minh`; Saturday optional per tenant.
- Holiday calendar per tenant, pre-filled with Vietnamese public holidays for the year (Tết Dương lịch, Tết Nguyên đán, Giỗ Tổ Hùng Vương, 30/4, 1/5, 2/9); tenant admin edits it yearly.
- Ticket may use a 24×7 calendar when priority = P1 and the tenant enables it.

## Clock rules
- First-response clock stops on the first public agent reply.
- Resolution clock **pauses** in `waiting_customer` (and optional `waiting_third_party`), **resumes** on customer reply or manual resume.
- **Reopen** (within 7 days of resolve, configurable): resolution clock restarts from zero for the reopened cycle; previous breach stays in history; reopen count shown.
- Priority change recalculates the due time from the original start, with audit.
- Breach and escalation are computed by a scheduled job (ADR-007) and stored as events; notifications go to assignee, then team lead, then Care manager.

## Data
`sla_policies`(tenant, name, calendar_id, targets per priority), `business_calendars`, `holidays`, `ticket_sla_cycles`(ticket, cycle, started, paused_ms, first_response_due/at, resolution_due/at, breached flags).

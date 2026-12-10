# SotaSync — Database ERD (proposed)

Status: **Proposed** — validated against SRS v1.4 / PoC SRS v2.3 workflows and the current FE domain model. Not implemented.

## Conventions (all tenant tables)
- `id uuid` (v7, time-ordered) · `tenant_id uuid not null` · `created_at`, `updated_at timestamptz` · `created_by`, `updated_by uuid null`.
- `version int not null default 1` on mutable aggregates → optimistic concurrency (`If-Match`).
- Composite uniqueness `(tenant_id, id)`; tenant FKs are composite (ADR-003). RLS forced on every table with `tenant_id`.
- Money: `bigint` in minor units (VND has none → whole đồng) + `currency char(3)`. Percentages: `numeric(5,2)`.
- Human document numbers (`BG-2026-0142`) from per-tenant counters (`document_sequences`), unique per tenant.
- **Soft delete** only where history matters and the record can be referenced: leads, accounts, contacts, products, employees, inquiries (`deleted_at`). Financial records (quotes after submit, orders, receivables, payments) are **never deleted** — they are cancelled/voided with reason. Audit events are append-only.
- PII columns (email, phone, dob, guardian data) flagged for encryption-at-rest by the provider, masked in logs and audit diffs; Education PII retention policy = OPEN-08.

## Platform core
```mermaid
erDiagram
  TENANTS ||--o{ MEMBERSHIPS : has
  USERS ||--o{ MEMBERSHIPS : joins
  TENANTS ||--o{ ROLES : defines
  ROLES ||--o{ ROLE_PERMISSIONS : grants
  MEMBERSHIPS }o--|| ROLES : assigned
  TENANTS ||--o{ TENANT_MODULES : entitles
  USERS ||--o{ SESSIONS : opens
  TENANTS ||--o{ AUDIT_EVENTS : records
  TENANTS ||--o{ NOTIFICATIONS : sends
  TENANTS ||--o{ INTEGRATIONS : configures
  TENANTS ||--o{ IDEMPOTENCY_KEYS : stores
  TENANTS ||--o{ OUTBOX_EVENTS : emits
TENANTS {
    uuid id PK
    text slug UK
    text name
    text legal_name
    text tax_code
    text timezone
    char currency
    text locale
    text workspace_type "business|education"
    text status
  }
USERS {
    uuid id PK
    citext email UK
    text name
    text password_hash
    timestamptz email_verified_at
    text status
  }
MEMBERSHIPS {
    uuid tenant_id FK
    uuid user_id FK
    uuid role_id FK
    uuid employee_id "nullable, HRM mapping"
    text title
    text status "invited|active|disabled"
  }
ROLES {
    uuid tenant_id
    uuid id
    text name
    text description
    bool system
  }
ROLE_PERMISSIONS {
    uuid tenant_id
    uuid role_id
    text permission "crm.view …"
  }
TENANT_MODULES {
    uuid tenant_id
    text module "crm|erp|care|hrm|edu|ai|dash"
    bool enabled
  }
SESSIONS {
    uuid id PK
    bytea token_hash UK
    uuid user_id
    uuid active_tenant_id
    timestamptz expires_at
    timestamptz last_seen_at
  }
AUDIT_EVENTS {
    uuid tenant_id
    uuid id
    timestamptz at
    text actor_type "user|service|system|ai"
    uuid actor_id
    text entity
    uuid entity_id
    text action
    jsonb before
    jsonb after
    text request_id
  }
NOTIFICATIONS {
    uuid tenant_id
    uuid id
    uuid user_id
    text kind
    text title
    text body
    text link
    timestamptz read_at
  }
INTEGRATIONS {
    uuid tenant_id
    uuid id
    text kind
    text status
    jsonb config "no secrets"
    text secret_ref "KMS/secret store"
  }
IDEMPOTENCY_KEYS {
    uuid tenant_id
    text key
    uuid user_id
    text route
    text request_hash
    int status
    jsonb response
    timestamptz expires_at
  }
OUTBOX_EVENTS {
    uuid tenant_id
    uuid id
    text type
    jsonb payload
    timestamptz published_at
  }
```
Also: `user_preferences (user_id, tenant_id, prefs jsonb)`, `document_sequences (tenant_id, kind, year, next)`, `api_clients` / `webhook_subscriptions` / `webhook_deliveries` (API-01, BE-06).

## CRM
```mermaid
erDiagram
  LEADS ||--o| LEAD_CONVERSIONS : "converted by"
  LEAD_CONVERSIONS }o--|| ACCOUNTS : creates
  LEAD_CONVERSIONS }o--|| CONTACTS : creates
  LEAD_CONVERSIONS }o--|| OPPORTUNITIES : creates
  ACCOUNTS ||--o{ CONTACTS : employs
  ACCOUNTS ||--o{ OPPORTUNITIES : has
  PIPELINE_STAGES ||--o{ OPPORTUNITIES : "stage of"
  OPPORTUNITIES ||--o{ OPPORTUNITY_STAGE_HISTORY : logs
  ACTIVITIES }o--|| ACCOUNTS : "related (polymorphic)"
LEADS {
    uuid id
    text company
    text contact_name
    citext email
    text phone_norm
    text source
    text industry
    text city
    text status "new|contacted|qualified|disqualified|converted"
    uuid owner_id
    bigint est_value
    int score
    text disqualify_reason
    timestamptz deleted_at
  }
LEAD_CONVERSIONS {
    uuid lead_id UK
    uuid account_id
    uuid contact_id
    uuid opportunity_id
    uuid converted_by
    timestamptz at
    text idempotency_key
  }
ACCOUNTS {
    uuid id
    text name
    text tax_code
    text industry
    text city
    text tier
    text type "customer|prospect"
    uuid owner_id
  }
CONTACTS {
    uuid id
    uuid account_id
    text name
    text title
    citext email
    text phone
    bool is_primary
    uuid owner_id
  }
PIPELINE_STAGES {
    uuid id
    text pipeline "sales|admissions"
    text key
    text name
    int position
    int default_probability
    bool is_won
    bool is_lost
  }
OPPORTUNITIES {
    uuid id
    uuid account_id
    uuid contact_id
    uuid stage_id
    text name
    bigint value
    int probability
    date close_date
    uuid owner_id
    text lost_reason
    text next_step
    int version
  }
OPPORTUNITY_STAGE_HISTORY {
    uuid opportunity_id
    uuid from_stage
    uuid to_stage
    uuid by
    timestamptz at
    text reason
  }
ACTIVITIES {
    uuid id
    text type "call|meeting|email|task|note"
    text subject
    timestamptz due_at
    bool done
    uuid owner_id
    text related_type
    uuid related_id
    text outcome
  }
```
Indexes: `leads (tenant_id, lower(email))` unique where not deleted; `leads (tenant_id, phone_norm)` unique where not deleted (duplicate rule from FE `createLead`); `opportunities (tenant_id, stage_id, owner_id)`; `activities (tenant_id, related_type, related_id)`, `(tenant_id, owner_id, due_at) where not done`.
Tasks and assignments: tasks are `activities.type='task'`; assignment = `owner_id` + `audit_events` (no separate table until a multi-assignee rule is approved).

## ERP Lite, Receivables, Care
```mermaid
erDiagram
  PRODUCTS ||--o{ QUOTE_ITEMS : priced
  QUOTES ||--|{ QUOTE_ITEMS : contains
  QUOTES ||--o{ APPROVAL_REQUESTS : "needs"
  QUOTES ||--o| QUOTE_ACCEPTANCES : "accepted by customer"
  QUOTES ||--o| SALES_ORDERS : "becomes"
  SALES_ORDERS ||--|{ ORDER_ITEMS : contains
  SALES_ORDERS ||--o{ RECEIVABLES : "billed as"
  RECEIVABLES ||--o{ PAYMENT_ALLOCATIONS : "settled by"
  PAYMENTS ||--|{ PAYMENT_ALLOCATIONS : "allocated"
  ACCOUNTS ||--o{ TICKETS : raises
  TICKETS ||--o{ TICKET_EVENTS : timeline
PRODUCTS {
    uuid id
    text sku
    text name
    text type
    text unit
    bigint price
    bool active
    text category
  }
QUOTES {
    uuid id
    text number UK
    text title
    uuid account_id
    uuid contact_id
    uuid opportunity_id
    uuid owner_id
    text status
    date valid_until
    text payment_terms
    bigint subtotal
    bigint discount
    bigint total
    int revision
    int version
  }
QUOTE_ITEMS {
    uuid quote_id
    int position
    uuid product_id
    text description
    text unit
    numeric qty
    bigint unit_price
    numeric discount_pct
    bigint line_total
  }
APPROVAL_REQUESTS {
    uuid id
    text kind "quote|leave"
    uuid ref_id
    int ref_revision
    uuid requester_id
    uuid approver_id
    text status "pending|approved|rejected|changes"
    text reason
    timestamptz decided_at
    uuid decided_by
  }
QUOTE_ACCEPTANCES {
    uuid quote_id UK
    int quote_revision
    text accepted_by_name
    text channel
    timestamptz accepted_at
    uuid recorded_by
    text evidence_ref
  }
SALES_ORDERS {
    uuid id
    text number UK
    uuid quote_id UK
    uuid account_id
    uuid owner_id
    text status
    bigint total
    int version
  }
ORDER_ITEMS {
    uuid order_id
    int position
    uuid product_id
    text description
    numeric qty
    bigint unit_price
    numeric discount_pct
    bigint line_total
  }
RECEIVABLES {
    uuid id
    text number UK
    uuid order_id
    uuid account_id
    text description
    bigint amount
    bigint paid_amount "maintained in txn"
    date issue_date
    date due_date
    text status "open|partial|paid|cancelled"
    int version
  }
PAYMENTS {
    uuid id
    text number UK
    uuid account_id
    bigint amount
    date paid_on
    text method "bank_transfer|cash"
    text reference
    uuid recorded_by
    timestamptz voided_at
    text void_reason
  }
PAYMENT_ALLOCATIONS {
    uuid payment_id
    uuid receivable_id
    bigint amount
  }
TICKETS {
    uuid id
    text number UK
    uuid account_id
    uuid contact_id
    uuid order_id
    text subject
    text priority
    text status
    text channel
    uuid owner_id
    timestamptz sla_due_at
    timestamptz resolved_at
    int version
  }
TICKET_EVENTS {
    uuid ticket_id
    text type "comment|status|assign|sla_breach|reopen"
    jsonb data
    bool internal
    uuid by
    timestamptz at
  }
```
Integrity rules enforced in DB and service:
- `sales_orders.quote_id` unique → no duplicate order per quote (ERP-03). Order creation requires an `approved` approval request **and** a `quote_acceptances` row for the same `revision` (ERP-02).
- Payment recording locks the receivable row (`SELECT … FOR UPDATE`), checks `amount > 0` and `amount ≤ amount - paid_amount` (FIN-02, no overpayment), inserts payment + allocation and updates `paid_amount`/`status` in one transaction. `check (paid_amount between 0 and amount)`.
- Quote totals are computed server-side from items (FE values are advisory).

## HRM Lite
```mermaid
erDiagram
  DEPARTMENTS ||--o{ DEPARTMENTS : parent
  DEPARTMENTS ||--o{ POSITIONS : has
  DEPARTMENTS ||--o{ EMPLOYEES : employs
  POSITIONS ||--o{ EMPLOYEES : holds
  EMPLOYEES ||--o{ EMPLOYEES : manages
  EMPLOYEES ||--o{ LEAVE_REQUESTS : submits
  EMPLOYEES ||--o{ LEAVE_BALANCES : accrues
  LEAVE_REQUESTS ||--o| APPROVAL_REQUESTS : "decided via"
DEPARTMENTS {
    uuid id
    text code UK
    text name
    uuid parent_id
    uuid head_employee_id
  }
POSITIONS {
    uuid id
    uuid department_id
    text title
    text level
  }
EMPLOYEES {
    uuid id
    text code UK
    text name
    citext work_email
    text phone
    uuid department_id
    uuid position_id
    uuid manager_id
    date start_date
    text status
    text employment_type
    text location
    date dob "PII"
    timestamptz deleted_at
  }
LEAVE_BALANCES {
    uuid employee_id
    text leave_type
    int year
    numeric entitled
    numeric used
  }
LEAVE_REQUESTS {
    uuid id
    uuid employee_id
    text type
    date from_date
    date to_date
    numeric days
    text reason
    text status
    uuid approver_id
    int version
  }
```
Employee–User mapping (HRM-01): `memberships.employee_id`. Org chart = `employees.manager_id` (+ `departments.parent_id`), cycle check on update. Overlapping leave blocked by an exclusion constraint on `daterange(from_date, to_date, '[]')` per employee where status in (pending, approved).

## Education admissions
```mermaid
erDiagram
  PROGRAMS ||--o{ INQUIRY_INTERESTS : "of interest"
  INQUIRIES ||--o{ INQUIRY_INTERESTS : has
  INQUIRIES ||--o{ GUARDIANS : "has"
  INQUIRIES ||--o{ COUNSELOR_ASSIGNMENTS : "assigned"
  INQUIRIES ||--o{ APPLICATIONS : submits
  PROGRAMS ||--o{ APPLICATIONS : "applied to"
  APPLICATIONS ||--o{ APPLICATION_DOCUMENTS : requires
INQUIRIES {
    uuid id
    text code UK
    text name
    citext email
    text phone
    date dob "PII minor"
    text school
    int grad_year
    text city
    text source
    uuid stage_id "pipeline=admissions"
    uuid counselor_id
    bool consent
    timestamptz consent_at
    text close_reason
    timestamptz deleted_at
  }
GUARDIANS {
    uuid inquiry_id
    text name
    text relation
    text phone
    citext email
  }
PROGRAMS {
    uuid id
    text code UK
    text name
    text faculty
    text duration
    int quota
    bigint tuition
    text intake
    bool active
  }
COUNSELOR_ASSIGNMENTS {
    uuid inquiry_id
    uuid counselor_user_id
    uuid assigned_by
    timestamptz assigned_at
    timestamptz ended_at
  }
APPLICATIONS {
    uuid id
    text ref UK
    uuid inquiry_id
    uuid program_id
    text intake
    text status
    uuid reviewer_id
    timestamptz submitted_at
    int version
  }
APPLICATION_DOCUMENTS {
    uuid application_id
    text name
    bool required
    timestamptz received_at
    text file_ref
  }
```
Follow-ups = CRM `activities` with `related_type='inquiry'`. Counselor capacity: `counselor_profiles (tenant_id, user_id, group, capacity)`. No StudentRecord (SRS EDU-05).

## Mail & AI integration foundation
```mermaid
erDiagram
  MAIL_TEMPLATES ||--o{ MAIL_MESSAGES : renders
  MAIL_MESSAGES ||--o{ MAIL_DELIVERY_EVENTS : "provider status"
  AI_REQUESTS ||--o{ AI_EXECUTIONS : runs
  AI_EXECUTIONS ||--o{ AI_TOOL_CALLS : invokes
  AI_TOOL_CALLS ||--o| HUMAN_APPROVALS : "requires"
  MAIL_MESSAGES ||--o| HUMAN_APPROVALS : "confirmed by"
MAIL_MESSAGES {
    uuid id
    text status "draft|reviewed|verified|queued|provider_accepted|delivered|bounced|failed|cancelled"
    text to_email
    text subject
    text body
    bool ai_generated
    text related_type
    uuid related_id
    text idempotency_key UK
    text provider_message_id
  }
MAIL_DELIVERY_EVENTS {
    uuid message_id
    text type
    jsonb raw "signed webhook"
    timestamptz at
  }
RECIPIENT_ALLOWLIST {
    uuid tenant_id
    citext email
    uuid verified_by
    timestamptz verified_at
  }
AI_REQUESTS {
    uuid id
    uuid user_id
    text capability "summary|draft|suggest"
    text related_type
    uuid related_id
    text status
    timestamptz at
  }
AI_EXECUTIONS {
    uuid request_id
    text external_run_id "Tùng service"
    text model_ref
    int input_tokens
    int output_tokens
    int latency_ms
    text outcome
  }
AI_TOOL_CALLS {
    uuid execution_id
    text tool
    jsonb args_redacted
    text decision "allowed|denied|needs_approval"
    jsonb result_ref
  }
HUMAN_APPROVALS {
    uuid id
    text subject_type
    uuid subject_id
    uuid approver_id
    text decision
    text content_hash
    timestamptz at
  }
```
These tables record *what the platform authorised and what happened*. Prompts, retrieval indexes, agent state and evaluations live in Tùng's service (contract-first, see `ai-integration-contract.md`).

## Backup & recovery
Managed Postgres with daily snapshots + PITR (≥7 days Staging, ≥30 days Production — PO to confirm). Quarterly restore drill into a scratch instance. Migrations are forward-only with expand/contract for breaking changes; destructive steps need PO approval.

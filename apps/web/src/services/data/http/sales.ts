/**
 * HTTP adapter for customers, quotations, sales orders, invoices and payments (api mode only).
 * Shapes follow the backend responses (`apps/api`, contracts quotations / sales-orders / erp-controls / invoices).
 * There is no mock adapter for these screens: in api-mock builds the routes are not registered, so nothing
 * here can silently fall back to fixture data.
 */
import { request } from './client';

export interface Money { amount: number; currency: string }
export interface Ref { id: string; displayName: string }
export interface Audit { createdAt: string; createdBy?: Ref | null; updatedAt: string; updatedBy?: Ref | null }
export interface Page<T> { items: T[]; page: { nextCursor?: string | null; hasMore: boolean } }

/* ------------------------------------------------ Customers */
export interface Contact { fullName: string; email?: string | null; phone?: string | null; jobTitle?: string | null }
export interface Customer {
  id: string; name: string; taxCode: string | null; industry: string; city: string | null; primaryContact: Contact | null;
  owner: Ref; pipelineStage: string; sourceLeadId: string | null; audit: Audit; version: number;
}
export interface CustomerInput { name: string; taxCode?: string | null; industry: string; city?: string | null; primaryContact?: Contact | null; ownerId: string }

/* ------------------------------------------------ Quotations */
export type QuotationStatus = 'draft' | 'pending_approval' | 'changes_requested' | 'approved';
export type DeliveryStatus = 'not_sent' | 'sent' | 'accepted' | 'rejected' | 'expired';
export interface LineInput { productId?: string | null; description: string; unit?: string | null; quantity: number; unitPrice: Money; discountPercent: number }
export interface Line extends LineInput { lineNo: number; lineTotal: Money }
export interface Totals { subtotal: Money; discountTotal: Money; taxTotal: Money; grandTotal: Money }
export interface QuotationSummary { id: string; number: string; title: string; customer: { id: string; name: string }; status: QuotationStatus; deliveryStatus?: DeliveryStatus; grandTotal: Money; validUntil: string; owner: Ref }
export interface Stamped { at: string; by: Ref }
export interface Quotation {
  id: string; number: string; title: string; customer: { id: string; name: string }; status: QuotationStatus; currency: string; validUntil: string;
  paymentTerms: string | null; owner: Ref; lines: Line[]; totals: Totals;
  deliveryStatus?: DeliveryStatus; postApprovalActions?: PostAction[];
  delivery?: Stamped & { channel: string; note: string | null };
  customerResponse?: Stamped & { decision: 'accepted' | 'rejected'; note: string; evidenceUrl: string; verification?: { status: 'awaiting' | 'verified' | 'rejected'; at?: string; by?: Ref; note?: string | null } };
  contract?: Stamped & { id: string; number: string; documentUrl: string };
  salesOrderId?: string;
  history: { at: string; by: Ref; action: string; fromStatus: string | null; toStatus: string; note: string | null; deliveryStatus?: string }[];
  allowedActions: ('edit' | 'submit' | 'approve' | 'request_changes')[];
  audit: Audit; version: number;
}
export type PostAction = 'mark_sent' | 'record_response' | 'verify_response' | 'expire' | 'record_contract' | 'create_order';
export interface QuotationInput { customerId: string; title: string; validUntil: string; paymentTerms: string | null; lines: LineInput[] }

/* ------------------------------------------------ Orders, invoices, payments */
export interface OrderSummary { id: string; number: string; quotationId: string; contractId: string; customer: { id: string; name: string }; status: string; grandTotal: Money }
export interface Order extends OrderSummary { paymentTerms: string | null; currency: string; lines: Line[]; totals: Totals; audit: Audit; version: number }
export type InvoiceStatus = 'open' | 'due_soon' | 'partial' | 'overdue' | 'paid' | 'cancelled';
export interface Payment { id: string; number: string; invoiceId: string; amount: Money; receivedOn: string; method: 'bank_transfer' | 'cash'; reference: string | null; note: string | null; reversalOf: string | null; reversedBy: string | null; recordedAt: string; recordedBy: Ref }
export interface Invoice {
  id: string; number: string; salesOrder: { id: string; number: string }; customer: { id: string; name: string }; description: string; amount: Money;
  issueDate: string; dueDate: string; status: InvoiceStatus; paid: Money; remaining: Money;
  cancellation: { at: string; by: Ref; reason: string } | null; payments?: Payment[]; allowedActions: ('record_payment' | 'cancel')[]; audit: Audit; version: number;
}
export interface PaymentInput { amount: Money; receivedOn: string; method: 'bank_transfer' | 'cash'; reference?: string | null; note?: string | null }

/* ------------------------------------------------ Catalogue, pipeline, activities */
export type ProductType = 'service' | 'license' | 'hardware' | 'other';
export interface Product { id: string; sku: string; name: string; type: ProductType; unit: string; unitPrice: Money; description: string | null; active: boolean; audit: Audit; version: number }
export interface ProductInput { sku: string; name: string; type: ProductType; unit: string; unitPrice: Money; description: string | null }
export type OpportunityStage = 'new' | 'discovery' | 'proposal' | 'negotiation' | 'won' | 'lost';
export type LostReason = 'price' | 'competitor' | 'no_budget' | 'no_decision' | 'timing' | 'other';
export interface Opportunity { id: string; customerId: string; updatedAt: string; version: number; title: string; amount: number; expectedClose: string | null; stage: OpportunityStage; owner: Ref;
  probability: number; probabilityManual: boolean; lostReason?: LostReason | null; lostNote?: string | null }
export type ActivityKind = 'call' | 'meeting' | 'email' | 'task';
export interface Activity { id: string; customerId: string; updatedAt: string; version: number; subject: string; kind: ActivityKind; dueAt: string; opportunityId: string | null; status: 'planned' | 'done' | 'cancelled'; result: string | null; owner: Ref }

/* ------------------------------------------------ Care and dashboard */
export type Priority = 'P1' | 'P2' | 'P3' | 'P4';
export type TicketStatus = 'open' | 'in_progress' | 'waiting_customer' | 'resolved' | 'closed';
export interface TicketSla { firstResponseDue: string; firstRespondedAt: string | null; firstResponseBreached: boolean; resolutionDue: string; resolutionBreached: boolean; paused: boolean; minutesLeft: number | null }
export interface Ticket { id: string; number: string; customer: { id: string; name: string }; subject: string; description: string; channel: string; priority: Priority; status: TicketStatus; assignee: Ref | null; resolution: string | null; resolvedAt: string | null; reopenCount: number; sla: TicketSla; allowedActions: TicketStatus[]; audit: Audit; version: number }
export interface TicketEvent { id: string; kind: 'created' | 'reply' | 'note' | 'status' | 'assign' | 'priority'; public: boolean; body: string | null; data: Record<string, unknown> | null; at: string; by: Ref }
export type SlaTargets = Record<Priority, { firstResponseMin: number; resolutionMin: number }>;
export interface SlaPolicy { targets: SlaTargets; reopenWindowDays: number; version: number; isDefault: boolean }
export interface Dashboard {
  generatedAt: string; timeZone: string; today: string; currency: 'VND';
  leads: { newThisMonth: number; open: number; converted90d: number } | null;
  sales: { openPipeline: { count: number; amount: number }; byStage: { stage: OpportunityStage; count: number; amount: number }[]; wonThisMonth: { count: number; amount: number }; winRate90d: number | null } | null;
  activities: { overdue: number; dueToday: number; mineDueSoon: number } | null;
  quotations: { pendingApproval: { count: number; amount: number }; awaitingCustomer: number; acceptedThisMonth: { count: number; amount: number } } | null;
  receivables: { outstanding: number; overdue: { amount: number; count: number }; collectedThisMonth: number; collectedByMonth: { month: string; collected: number }[] } | null;
  care: { active: number; breached: number; urgent: number; unassigned: number } | null;
}

/* ------------------------------------------------ Email */
export type EmailStatus = 'queued' | 'sending' | 'sent' | 'failed' | 'suppressed' | 'blocked';
export interface Email { id: string; to: { address: string; name: string | null }; subject: string; body: string; entity: { type: 'customer' | 'ticket' | 'quotation' | 'invoice'; id: string } | null; status: EmailStatus; attempts: number; nextAttemptAt: string | null; lastError: string | null; provider: string | null; providerMessageId: string | null; sentAt: string | null; attachment?: { name: string; size: number } | null; createdAt: string; createdBy: Ref; version: number }
export interface EmailSettings { configured: boolean; provider: string | null; from: string | null; restrictedToDomains: string[] }
export interface Suppression { id: string; address: string; reason: 'bounce' | 'complaint' | 'unsubscribe' | 'manual'; note: string | null; active: boolean; createdAt: string; liftedAt: string | null; liftReason: string | null }

/* ------------------------------------------------ AI (platform side) */
export type AiCapability = 'summary' | 'draft_email' | 'suggest_followups';
export interface AiSettings { connected: boolean; enabled: boolean; dailyRunLimit: number; capabilities: AiCapability[]; version: number }
export interface AiRun { id: string; capability: AiCapability; subject: { type: string; id: string }; status: 'requested' | 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled'; output: { text?: string; draft?: { subject: string; body: string }; suggestions?: string[] } | null; usage: Record<string, unknown> | null; error: string | null; requestedBy: Ref; createdAt: string; completedAt: string | null; toolCalls?: { tool: string; decision: string; reason: string | null; at: string }[] }
export interface AiApproval { id: string; runId: string; kind: 'mail.send'; payload: { customerId: string; customerName: string; to: string; toName: string | null; subject: string; body: string }; status: 'pending' | 'approved' | 'rejected'; assignee: Ref; decidedBy: Ref | null; decidedAt: string | null; reason: string | null; resultRef: string | null; createdAt: string; version: number }

/* ------------------------------------------------ Integrations (P2) */
export interface ApiKeyInfo { id: string; name: string; prefix: string; scopes: string[]; owner: Ref; createdAt: string; expiresAt: string | null; lastUsedAt: string | null; revokedAt: string | null; status: 'active' | 'revoked' | 'expired' }
export interface WebhookInfo { id: string; url: string; events: string[]; active: boolean; disabledReason: string | null; consecutiveFailures: number; createdAt: string; version: number }
export interface WebhookDeliveryInfo { id: string; webhookId: string; event: string; status: 'pending' | 'delivering' | 'delivered' | 'failed'; attempts: number; lastStatusCode: number | null; lastError: string | null; nextAttemptAt: string | null; deliveredAt: string | null; createdAt: string }
export interface JobsOverview { email: { pending: number; failed: number }; webhooks: { pending: number; failed: number }; ai: { active: number }; recentProblems: { kind: 'email' | 'webhook'; id: string; label: string; status: string; error: string | null; attempts: number; nextAttemptAt: string | null; at: string }[]; schedule: string }

const enc = encodeURIComponent;
type Q = Record<string, string | number | undefined>;

export const salesApi = {
  customers: (q: Q = {}) => request<Page<Customer>>('/customers', { query: { limit: 100, ...q } }),
  customer: (id: string) => request<Customer>(`/customers/${enc(id)}`),
  createCustomer: (body: CustomerInput, key: string) => request<Customer>('/customers', { method: 'POST', body, idempotencyKey: key }),

  products: (q: Q = {}) => request<Page<Product>>('/products', { query: { limit: 100, ...q } }),
  createProduct: (body: ProductInput, key: string) => request<Product>('/products', { method: 'POST', body, idempotencyKey: key }),
  updateProduct: (id: string, body: Partial<ProductInput> & { active?: boolean }, version: number) => request<Product>(`/products/${enc(id)}`, { method: 'PATCH', body, ifMatchVersion: version }),

  opportunities: (q: Q = {}) => request<Page<Opportunity>>('/opportunities', { query: { limit: 100, ...q } }),
  opportunity: (id: string) => request<Opportunity>(`/opportunities/${enc(id)}`),
  createOpportunity: (body: { customerId: string; title: string; amount: number; expectedClose: string | null }, key: string) => request<Opportunity>('/opportunities', { method: 'POST', body, idempotencyKey: key }),
  updateOpportunity: (id: string, body: Partial<{ title: string; amount: number; expectedClose: string | null; stage: OpportunityStage; probability: number | null; lostReason: LostReason; lostNote: string | null }>, version: number) => request<Opportunity>(`/opportunities/${enc(id)}`, { method: 'PATCH', body, ifMatchVersion: version }),

  activities: (q: Q = {}) => request<Page<Activity>>('/activities', { query: { limit: 100, ...q } }),
  createActivity: (body: { customerId: string; subject: string; kind: ActivityKind; dueAt: string; opportunityId: string | null }, key: string) => request<Activity>('/activities', { method: 'POST', body, idempotencyKey: key }),
  updateActivity: (id: string, body: Partial<{ subject: string; status: 'done' | 'cancelled'; result: string | null }>, version: number) => request<Activity>(`/activities/${enc(id)}`, { method: 'PATCH', body, ifMatchVersion: version }),

  dashboard: () => request<Dashboard>('/dashboard'),
  tickets: (q: Q = {}) => request<Page<Ticket>>('/tickets', { query: { limit: 100, ...q } }),
  ticket: (id: string) => request<Ticket & { events: TicketEvent[] }>(`/tickets/${enc(id)}`),
  createTicket: (body: { customerId: string; subject: string; description: string; channel: string; priority: Priority; assigneeId: string | null }, key: string) => request<Ticket>('/tickets', { method: 'POST', body, idempotencyKey: key }),
  ticketAction: (t: { id: string; version: number }, verb: 'reply' | 'note' | 'transition' | 'assign' | 'reprioritize', body: Record<string, unknown>) =>
    request<Ticket>(`/tickets/${enc(t.id)}:${verb}`, { method: 'POST', body, ifMatchVersion: t.version }),
  slaPolicy: () => request<SlaPolicy>('/care/sla-policy'),
  updateSlaPolicy: (body: { targets: SlaTargets; reopenWindowDays: number }, version: number) => request<SlaPolicy>('/care/sla-policy', { method: 'PATCH', body, ifMatchVersion: version }),

  emails: (q: Q = {}) => request<Page<Email>>('/emails', { query: { limit: 100, ...q } }),
  sendEmail: (body: { to: string; toName: string | null; subject: string; body: string; entity: Email['entity']; attachPdf?: boolean }, key: string) => request<Email>('/emails', { method: 'POST', body, idempotencyKey: key }),
  retryEmail: (id: string) => request<Email>(`/emails/${enc(id)}:retry`, { method: 'POST' }),
  emailSettings: () => request<EmailSettings>('/email/settings'),
  suppressions: () => request<{ items: Suppression[] }>('/email/suppressions'),
  addSuppression: (body: { address: string; reason: Suppression['reason']; note: string | null }) => request<Suppression>('/email/suppressions', { method: 'POST', body }),
  liftSuppression: (id: string, reason: string) => request<Suppression>(`/email/suppressions/${enc(id)}:lift`, { method: 'POST', body: { reason } }),

  aiSettings: () => request<AiSettings>('/ai/settings'),
  updateAiSettings: (version: number, body: { enabled?: boolean; dailyRunLimit?: number }) => request<AiSettings>('/ai/settings', { method: 'PATCH', body, ifMatchVersion: version }),
  aiRuns: (q: Q = {}) => request<{ items: AiRun[] }>('/ai/runs', { query: q }),
  startAiRun: (body: { capability: AiCapability; subject: { type: string; id: string }; instructions?: string | null }, key: string) => request<AiRun>('/ai/runs', { method: 'POST', body, idempotencyKey: key }),
  cancelAiRun: (id: string) => request<AiRun>(`/ai/runs/${enc(id)}:cancel`, { method: 'POST' }),
  aiApprovals: (q: Q = {}) => request<{ items: AiApproval[] }>('/ai/approvals', { query: q }),
  decideAiApproval: (a: AiApproval, verb: 'approve' | 'reject', body: Record<string, unknown>) => request<AiApproval>(`/ai/approvals/${enc(a.id)}:${verb}`, { method: 'POST', body, ifMatchVersion: a.version }),

  apiKeys: () => request<{ items: ApiKeyInfo[]; availableScopes: string[] }>('/integrations/api-keys'),
  createApiKey: (body: { name: string; scopes: string[]; expiresInDays: number | null }) => request<{ key: ApiKeyInfo; secret: string }>('/integrations/api-keys', { method: 'POST', body }),
  revokeApiKey: (id: string) => request<ApiKeyInfo>(`/integrations/api-keys/${enc(id)}:revoke`, { method: 'POST' }),
  webhooks: () => request<{ items: WebhookInfo[]; events: string[]; configured: boolean }>('/integrations/webhooks'),
  createWebhook: (body: { url: string; events: string[] }) => request<{ webhook: WebhookInfo; secret: string }>('/integrations/webhooks', { method: 'POST', body }),
  updateWebhook: (h: WebhookInfo, body: Partial<{ url: string; events: string[]; active: boolean }>) => request<WebhookInfo>(`/integrations/webhooks/${enc(h.id)}`, { method: 'PATCH', body, ifMatchVersion: h.version }),
  testWebhook: (id: string) => request<WebhookDeliveryInfo>(`/integrations/webhooks/${enc(id)}:test`, { method: 'POST' }),
  webhookDeliveries: (id: string) => request<{ items: WebhookDeliveryInfo[] }>(`/integrations/webhooks/${enc(id)}/deliveries`),
  retryDelivery: (id: string) => request<WebhookDeliveryInfo>(`/integrations/deliveries/${enc(id)}:retry`, { method: 'POST' }),
  jobs: () => request<JobsOverview>('/integrations/jobs'),

  quotations: (q: Q = {}) => request<Page<QuotationSummary>>('/quotations', { query: { limit: 100, ...q } }),
  quotation: (id: string) => request<Quotation>(`/quotations/${enc(id)}`),
  createQuotation: (body: QuotationInput, key: string) => request<Quotation>('/quotations', { method: 'POST', body: { ...body, currency: 'VND' }, idempotencyKey: key }),
  updateQuotation: (id: string, body: Partial<QuotationInput>, version: number) => request<Quotation>(`/quotations/${enc(id)}`, { method: 'PATCH', body, ifMatchVersion: version }),
  /** Workflow actions (`POST /quotations/{id}:verb`), guarded by If-Match. */
  quotationAction: (id: string, verb: 'submit' | 'approve' | 'request-changes' | 'mark-sent' | 'record-response' | 'verify-response' | 'expire' | 'record-contract', version: number, body: Record<string, unknown> = {}) =>
    request<Quotation>(`/quotations/${enc(id)}:${verb}`, { method: 'POST', body, ifMatchVersion: version }),
  createOrder: (id: string, contractId: string, version: number, key: string) =>
    request<Order>(`/quotations/${enc(id)}:create-order`, { method: 'POST', body: { contractId }, ifMatchVersion: version, idempotencyKey: key }),

  orders: (q: Q = {}) => request<Page<OrderSummary>>('/sales-orders', { query: { limit: 100, ...q } }),
  order: (id: string) => request<Order>(`/sales-orders/${enc(id)}`),

  invoices: (q: Q = {}) => request<Page<Invoice>>('/invoices', { query: { limit: 100, ...q } }),
  invoice: (id: string) => request<Invoice>(`/invoices/${enc(id)}`),
  createInvoice: (body: { salesOrderId: string; description: string; amount: Money; issueDate?: string; dueDate: string }, key: string) =>
    request<Invoice>('/invoices', { method: 'POST', body, idempotencyKey: key }),
  cancelInvoice: (id: string, reason: string, version: number) => request<Invoice>(`/invoices/${enc(id)}:cancel`, { method: 'POST', body: { reason }, ifMatchVersion: version }),
  recordPayment: (invoiceId: string, body: PaymentInput, key: string) =>
    request<{ payment: Payment; invoice: Invoice }>(`/invoices/${enc(invoiceId)}/payments`, { method: 'POST', body, idempotencyKey: key }),
  reversePayment: (paymentId: string, reason: string, key: string) =>
    request<{ payment: Payment; invoice: Invoice }>(`/payments/${enc(paymentId)}:reverse`, { method: 'POST', body: { reason }, idempotencyKey: key }),
};

export const VND = (amount: number): Money => ({ amount: Math.round(amount), currency: 'VND' });

/**
 * API readiness: the operations screens depend on, expressed as an adapter interface.
 * Today the mock adapter (services/*.ts + store.ts) implements these in the browser.
 * A future HTTP adapter implements the same signatures against the backend; endpoint names below are PROPOSALS
 * to be agreed with the backend owner — existing backend contracts are not changed by the frontend.
 */
import type { Account, Activity, Application, Contact, Employee, Inquiry, Invoice, Lead, LeaveRequest, Message, Opportunity, Payment, Product, Quote, SalesOrder, Ticket } from '../../domain/types';

export interface Page<T> { items: T[]; total: number; page: number; pageSize: number }
export interface ListQuery { q?: string; sort?: string; dir?: 'asc' | 'desc'; page?: number; pageSize?: number; filters?: Record<string, string> }

export interface CrmApi {
  listLeads(q: ListQuery): Promise<Page<Lead>>;            // GET  /crm/leads
  createLead(input: Omit<Lead, 'id' | 'createdAt' | 'status' | 'score'>): Promise<Lead>; // POST /crm/leads
  updateLead(id: string, patch: Partial<Lead>): Promise<Lead>; // PATCH /crm/leads/:id
  convertLead(id: string, opts: { opportunityName: string; value: number; closeDate: string }): Promise<{ account: Account; contact: Contact; opportunity: Opportunity }>; // POST /crm/leads/:id/convert
  listAccounts(q: ListQuery): Promise<Page<Account>>;       // GET  /crm/accounts
  listContacts(q: ListQuery): Promise<Page<Contact>>;       // GET  /crm/contacts
  listOpportunities(q: ListQuery): Promise<Page<Opportunity>>; // GET /crm/opportunities
  moveOpportunity(id: string, stage: Opportunity['stage'], reason?: string): Promise<Opportunity>; // POST /crm/opportunities/:id/stage
  listActivities(q: ListQuery): Promise<Page<Activity>>;    // GET  /crm/activities
}
export interface ErpApi {
  listProducts(q: ListQuery): Promise<Page<Product>>;       // GET  /erp/products
  saveQuote(q: Partial<Quote>): Promise<Quote>;             // POST/PATCH /erp/quotes
  submitQuote(id: string): Promise<Quote>;                  // POST /erp/quotes/:id/submit
  decideQuote(id: string, decision: 'approve' | 'reject' | 'changes', note?: string): Promise<Quote>; // POST /erp/approvals/:id/decision
  recordAcceptance(id: string, input: { by: string; channel: string; at: string }): Promise<Quote>; // POST /erp/quotes/:id/acceptance
  createOrder(quoteId: string): Promise<SalesOrder>;        // POST /erp/orders
  recordPayment(input: Omit<Payment, 'id' | 'recordedAt' | 'recordedBy'>): Promise<Payment>; // POST /erp/payments (manual record only)
  listInvoices(q: ListQuery): Promise<Page<Invoice>>;       // GET  /erp/invoices
  updateTicket(id: string, patch: Partial<Ticket>): Promise<Ticket>; // PATCH /care/tickets/:id
}
export interface HrmApi {
  listEmployees(q: ListQuery): Promise<Page<Employee>>;     // GET  /hrm/employees
  saveEmployee(e: Partial<Employee>): Promise<Employee>;    // POST/PATCH /hrm/employees
  requestLeave(input: Omit<LeaveRequest, 'id' | 'status' | 'createdAt'>): Promise<LeaveRequest>; // POST /hrm/leave
  decideLeave(id: string, approve: boolean, note?: string): Promise<LeaveRequest>; // POST /hrm/leave/:id/decision
}
export interface EduApi {
  listInquiries(q: ListQuery): Promise<Page<Inquiry>>;      // GET  /edu/inquiries
  assignCounselor(id: string, userId: string): Promise<Inquiry>; // POST /edu/inquiries/:id/assign
  moveInquiry(id: string, stage: Inquiry['stage']): Promise<Inquiry>;
  updateApplication(id: string, patch: Partial<Application>): Promise<Application>;
}
export interface AiApi {
  draftMessage(input: { template: string; related: Message['related'] }): Promise<Message>; // POST /ai/drafts  (AI provider integration)
  verifyRecipient(id: string): Promise<Message['checks']>; // POST /ai/messages/:id/verify
  queueMessage(id: string): Promise<Message>;              // POST /ai/messages/:id/send — real delivery needs the email integration
}

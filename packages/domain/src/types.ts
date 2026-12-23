/**
 * SotaSync domain model (frontend). These types are the contract between screens and services.
 * A future HTTP adapter maps backend DTOs to these types (see src/services/api/contracts.ts).
 */
export type ID = string;
export type ISODate = string; // YYYY-MM-DD or full ISO timestamp
export type Money = number; // VND, integer

/* ---------------- Platform ---------------- */
export type Permission =
  | 'crm.view' | 'crm.edit' | 'crm.assign'
  | 'erp.view' | 'erp.edit' | 'erp.approve' | 'erp.payment' | 'erp.verify'
  | 'hrm.view' | 'hrm.edit' | 'hrm.approve'
  | 'dash.exec' | 'dash.finance'
  | 'ai.use' | 'ai.send' | 'ai.settings'
  | 'edu.view' | 'edu.edit' | 'edu.assign'
  | 'admin.users' | 'admin.roles' | 'admin.settings' | 'admin.audit';

export interface Role { id: ID; name: string; description: string; permissions: Permission[]; system?: boolean }
export interface User {
  id: ID; name: string; email: string; initials: string; roleId: ID; title: string;
  employeeId?: ID; status: 'active' | 'invited' | 'disabled'; lastActive?: ISODate; workspace: Workspace[];
}
export type Workspace = 'business' | 'education';
export interface Tenant {
  name: string; legalName: string; taxCode: string; address: string; phone: string; email: string;
  timezone: string; currency: 'VND'; locale: 'vi' | 'en'; fiscalYearStart: string; industry: string;
}
export interface Preferences { density: 'comfortable' | 'compact'; emailDigest: boolean; notifyApprovals: boolean; notifyMentions: boolean; landingModule: string }
export interface Notification { id: ID; at: ISODate; title: string; body: string; link?: string; read: boolean; kind: 'approval' | 'task' | 'system' | 'ai' | 'mention'; userId?: ID }
export interface AuditEvent { id: ID; at: ISODate; actorId: ID | 'system' | 'ai'; action: string; entity: EntityType; refId: ID; detail?: string }
export interface Integration { id: ID; name: string; category: 'email' | 'calendar' | 'accounting' | 'messaging' | 'storage' | 'identity'; status: 'connected' | 'not_connected' | 'needs_attention'; description: string; connectedAt?: ISODate }

export type EntityType =
  | 'lead' | 'account' | 'contact' | 'opportunity' | 'activity' | 'product' | 'quote' | 'order' | 'invoice' | 'payment'
  | 'ticket' | 'employee' | 'department' | 'position' | 'leave' | 'inquiry' | 'application' | 'program' | 'message'
  | 'user' | 'role' | 'settings' | 'approval' | 'ai';

/* ---------------- CRM ---------------- */
export type LeadStatus = 'new' | 'contacted' | 'qualified' | 'disqualified' | 'converted';
export interface Lead {
  id: ID; company: string; contactName: string; title?: string; email: string; phone: string; source: string;
  industry: string; city: string; status: LeadStatus; ownerId: ID; estValue: Money; score: number; createdAt: ISODate;
  notes?: string; disqualifyReason?: string; convertedTo?: { accountId: ID; contactId: ID; opportunityId: ID };
}
export interface Account {
  id: ID; name: string; industry: string; city: string; taxCode?: string; website?: string; phone?: string;
  ownerId: ID; tier: 'strategic' | 'growth' | 'standard'; type: 'customer' | 'prospect'; createdAt: ISODate; employees?: number;
}
export interface Contact { id: ID; accountId: ID; name: string; title: string; email: string; phone: string; primary?: boolean; ownerId: ID; createdAt: ISODate }
export type OppStage = 'qualification' | 'needs' | 'proposal' | 'negotiation' | 'won' | 'lost';
export interface Opportunity {
  id: ID; name: string; accountId: ID; contactId?: ID; stage: OppStage; value: Money; probability: number;
  closeDate: ISODate; ownerId: ID; source?: string; createdAt: ISODate; lostReason?: string; nextStep?: string;
}
export type ActivityType = 'call' | 'meeting' | 'email' | 'task' | 'note';
export interface RelatedRef { type: EntityType; id: ID }
export interface Activity {
  id: ID; type: ActivityType; subject: string; due: ISODate; time?: string; done: boolean; ownerId: ID;
  related?: RelatedRef; notes?: string; createdAt: ISODate; outcome?: string;
}

/* ---------------- ERP Lite ---------------- */
export interface Product {
  id: ID; sku: string; name: string; type: 'service' | 'subscription' | 'training' | 'hardware'; unit: string;
  price: Money; active: boolean; description: string; category: string;
}
export interface QuoteLine { id: ID; productId?: ID; description: string; unit: string; qty: number; price: Money; discountPct: number }
export type QuoteStatus = 'draft' | 'pending' | 'changes' | 'approved' | 'rejected' | 'sent' | 'accepted' | 'declined' | 'expired';
export interface Quote {
  id: ID; title: string; opportunityId?: ID; accountId: ID; contactId?: ID; ownerId: ID; status: QuoteStatus;
  lines: QuoteLine[]; validUntil: ISODate; paymentTerms: string; notes?: string; createdAt: ISODate;
  approverId?: ID; decision?: { by: ID; at: ISODate; note?: string }; sentAt?: ISODate;
  acceptance?: Acceptance; contract?: ContractRecord; orderId?: ID; version: number;
}
/** Customer acceptance evidence (PO register Q5 proposal). Evidence is never edited: a correction is a new record. */
export type EvidenceType = 'signed_document' | 'customer_email' | 'purchase_order' | 'authorized_confirmation';
export interface Acceptance {
  at: ISODate; by: string; channel: string; recordedBy: ID; recordedAt?: ISODate;
  evidence?: { type: EvidenceType; ref: string; note?: string };
  verification?: 'unverified' | 'verified' | 'rejected'; verifiedBy?: ID; verifiedAt?: ISODate; verifyNote?: string;
}
export interface ContractRecord { number: string; signedAt: ISODate; recordedBy: ID; recordedAt: ISODate }
/** Tenant ERP policies (Demo settings; Q4 proposal defaults). */
export interface ErpPolicy {
  contractRule: 'always' | 'above_threshold' | 'never'; contractThreshold: Money;
  sla: Record<'urgent' | 'high' | 'medium' | 'low', { response: number; resolve: number }>;
  businessHours: { start: string; end: string; workdays: number[] }; pauseWhenWaiting: boolean;
}
export interface Approval {
  id: ID; kind: 'quote' | 'leave' | 'payment_request'; refId: ID; title: string; requesterId: ID; approverId: ID;
  status: 'pending' | 'approved' | 'rejected' | 'changes'; createdAt: ISODate; amount?: Money; note?: string; decidedAt?: ISODate; reason?: string;
}
export interface SalesOrder {
  id: ID; quoteId: ID; accountId: ID; ownerId: ID; status: 'open' | 'in_progress' | 'completed' | 'cancelled';
  total: Money; createdAt: ISODate; milestones: { name: string; pct: number; invoiceId?: ID; due: ISODate }[];
}
export interface Invoice { id: ID; orderId?: ID; accountId: ID; description: string; amount: Money; issueDate: ISODate; dueDate: ISODate; cancelled?: boolean }
/** A reversal is a new negative entry pointing at the original (`reversalOf`); the original is kept and marked `reversedBy`. */
export interface Payment { id: ID; invoiceId: ID; amount: Money; date: ISODate; method: 'bank_transfer' | 'cash'; reference?: string; note?: string; recordedBy: ID; recordedAt: ISODate; reversalOf?: ID; reversedBy?: ID }
export type TicketStatus = 'open' | 'in_progress' | 'waiting' | 'resolved' | 'closed';
export interface Ticket {
  id: ID; accountId: ID; contactId?: ID; subject: string; description: string; priority: 'low' | 'medium' | 'high' | 'urgent';
  status: TicketStatus; ownerId: ID; channel: 'email' | 'phone' | 'portal' | 'chat'; createdAt: ISODate; slaDue: ISODate;
  orderId?: ID; comments: { at: ISODate; by: ID; text: string; internal?: boolean }[];
}

/* ---------------- HRM Lite ---------------- */
export interface Department { id: ID; name: string; code: string; headId?: ID; parentId?: ID; description?: string }
export interface Position { id: ID; title: string; departmentId: ID; level: 'staff' | 'senior' | 'lead' | 'manager' | 'director' | 'executive' }
export interface Employee {
  id: ID; code: string; name: string; email: string; phone: string; departmentId: ID; positionId: ID; managerId?: ID;
  startDate: ISODate; status: 'active' | 'probation' | 'on_leave' | 'resigned'; type: 'full_time' | 'part_time' | 'contract' | 'intern';
  location: string; gender: 'male' | 'female'; dob?: ISODate; leaveBalance: number; initials: string;
}
export type LeaveType = 'annual' | 'sick' | 'unpaid' | 'personal';
export interface LeaveRequest {
  id: ID; employeeId: ID; type: LeaveType; from: ISODate; to: ISODate; days: number; reason: string;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled'; approverId: ID; createdAt: ISODate; decidedAt?: ISODate; decisionNote?: string;
}

/* ---------------- Education (Admissions CRM) ---------------- */
export type InquiryStage = 'new' | 'contacted' | 'advising' | 'interested' | 'applied' | 'closed';
export interface Guardian { name: string; relation: string; phone: string; email?: string }
export interface Inquiry {
  id: ID; code: string; name: string; email: string; phone: string; dob?: ISODate; school: string; gradYear: number; city: string;
  source: string; programId?: ID; stage: InquiryStage; counselorId?: ID; createdAt: ISODate; lastContactAt?: ISODate;
  guardian?: Guardian; notes?: string; consent: boolean; closeReason?: string; interests: ID[];
}
export interface Program { id: ID; code: string; name: string; faculty: string; duration: string; quota: number; tuition: Money; intake: string; active: boolean; description: string }
export type ApplicationStatus = 'draft' | 'submitted' | 'missing_docs' | 'under_review' | 'offered' | 'rejected' | 'withdrawn';
export interface Application {
  id: ID; inquiryId: ID; programId: ID; status: ApplicationStatus; docs: { name: string; required: boolean; received: boolean }[];
  submittedAt?: ISODate; createdAt: ISODate; intake: string; reviewerId?: ID; score?: number;
}
export interface Counselor { userId: ID; group: string; capacity: number }

/* ---------------- AI & communication ---------------- */
export type MessageStatus = 'draft' | 'reviewed' | 'verified' | 'queued' | 'failed' | 'cancelled';
export interface Message {
  id: ID; channel: 'email'; to: { name: string; email: string }; subject: string; body: string[]; editedParagraphs: number[];
  status: MessageStatus; related: RelatedRef; createdBy: ID; createdAt: ISODate; aiGenerated: boolean; template: string;
  reviewedBy?: ID; verifiedBy?: ID; queuedAt?: ISODate; checks: { id: string; label: string; pass: boolean; detail: string }[];
}
export interface AiSuggestion {
  id: ID; kind: 'follow_up' | 'reminder' | 'risk' | 'summary' | 'assignment'; title: string; detail: string;
  related?: RelatedRef; status: 'open' | 'accepted' | 'dismissed'; createdAt: ISODate; confidence: 'high' | 'medium' | 'low'; source: string;
}
export interface AutomationRule {
  id: ID; name: string; trigger: string; condition: string; action: string; enabled: boolean; requiresApproval: boolean; module: 'crm' | 'erp' | 'edu' | 'hrm';
}
export interface AiSettings { tone: 'formal' | 'friendly'; language: 'vi' | 'en'; signature: string; requireReview: true; allowedDomainsOnly: boolean; dataScopes: Record<'crm' | 'erp' | 'hrm' | 'edu', boolean> }

/* ---------- P2: mail suppression, developer access, AI runs (Demo) ---------- */
export interface Suppression { email: string; reason: 'bounce' | 'complaint' | 'unsubscribe' | 'manual'; note?: string; at: ISODate; by: ID }
/** Only a prefix and the last 4 characters are stored; the full key is shown once at creation. */
export interface ApiKey { id: ID; name: string; prefix: string; last4: string; scopes: string[]; createdBy: ID; createdAt: ISODate; lastUsedAt?: ISODate; revokedAt?: ISODate; revokedBy?: ID }
export interface Webhook { id: ID; url: string; events: string[]; enabled: boolean; secretLast4: string; createdBy: ID; createdAt: ISODate }
export type AiRunStatus = 'queued' | 'running' | 'waiting_approval' | 'completed' | 'failed' | 'cancelled';
export interface AiRunStep { name: string; status: 'done' | 'running' | 'waiting' | 'pending' | 'failed' | 'skipped' | 'rejected'; sensitive?: boolean; detail?: string; decidedBy?: ID; decidedAt?: ISODate; note?: string }
export interface AiRun { id: ID; automationId?: ID; title: string; trigger: string; requestedBy: ID; createdAt: ISODate; updatedAt: ISODate; status: AiRunStatus; steps: AiRunStep[]; related?: RelatedRef; error?: string; retryOf?: ID }

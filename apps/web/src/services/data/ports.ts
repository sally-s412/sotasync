/**
 * Ports: what screens need, independent of where data comes from (ADR-005).
 * Models here are the SotaSync screen models; adapters map to/from the API contract (@sotasync/contracts).
 */
export interface PageResult<T> { items: T[]; nextCursor: string | null; hasMore: boolean }
export interface ListParams { q?: string; status?: string; cursor?: string; limit?: number }
/** `contacted` exists only in the Demo model; the API contract has no such state yet (contract gap G2). */
export type LeadStatus = 'new' | 'contacted' | 'qualified' | 'converted' | 'disqualified';

export interface LeadRecord {
  id: string;
  company: string;
  contactName: string;
  jobTitle: string | null;
  email: string | null;
  phone: string | null;
  source: string;
  status: LeadStatus;
  owner: { id: string; name: string };
  notes: string | null;
  disqualifyReason: string | null;
  convertedCustomerId: string | null;
  createdAt: string;
  updatedAt: string;
  updatedBy: string;
  /** Optimistic-concurrency token; send back on update. */
  version: number;
}
export interface LeadDraft { company: string; contactName: string; jobTitle?: string | null; email?: string | null; phone?: string | null; source: string; ownerId: string; notes?: string | null }
export type LeadPatch = Partial<LeadDraft>;

export interface LeadsPort {
  list(params: ListParams): Promise<PageResult<LeadRecord>>;
  get(id: string): Promise<LeadRecord>;
  /** `requestKey` identifies one user intent; reuse it when retrying a failed attempt whose outcome is unknown. */
  create(input: LeadDraft, requestKey: string): Promise<LeadRecord>;
  update(id: string, patch: LeadPatch, version: number): Promise<LeadRecord>;
}

export interface Account { email: string; displayName: string }
export interface WorkspaceSummary { id: string; name: string; role: string; modules: string[] }
export interface Actor { id: string; tenantId: string; displayName: string; permissions: string[]; timeZone: string }

export interface SessionPort {
  login(email: string, password: string): Promise<Account>;
  logout(): Promise<void>;
  workspaces(): Promise<{ account: Account; selectedId: string | null; items: WorkspaceSummary[] }>;
  select(workspaceId: string): Promise<void>;
  me(): Promise<Actor>;
}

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

export type ModuleKey = 'crm' | 'sales' | 'care' | 'hrm';
/** HRM Lite exists only on the real backend (no mock adapter), so api-mock builds do not offer it. */
export const MODULE_KEYS: ModuleKey[] = import.meta.env.VITE_DATA_MODE === 'api' ? ['crm', 'sales', 'care', 'hrm'] : ['crm', 'sales', 'care'];
export type MemberRole = 'admin' | 'sales' | 'approver' | 'viewer' | 'finance' | 'support';

/** Third-party sign-in. OAuth (state, PKCE, token exchange with the provider) runs on the server; contract gap P0-G8. */
export type SsoProvider = 'google' | 'microsoft' | 'apple';
export const SSO_PROVIDERS: SsoProvider[] = ['google', 'microsoft', 'apple'];
export const SSO_NAME: Record<SsoProvider, string> = { google: 'Google', microsoft: 'Microsoft', apple: 'Apple' };
/** Stable error codes from the SSO exchange, mapped to user-facing reasons by the callback screen. */
export type SsoFailure = 'cancelled' | 'unverified' | 'mismatch' | 'rate_limited' | 'failed';
/** Result of a provider sign-in. `linked`: the provider was attached to an existing account (a security email is sent). */
export interface SsoResult extends Account { linked?: boolean; created?: boolean }
/** An invitation addressed to the signed-in account's email, shown on the workspace picker. */
export interface PendingInvitation { token: string; workspaceName: string; role: string; inviterName: string }

export interface SessionPort {
  login(email: string, password: string): Promise<Account>;
  /** Providers the server has configured. An empty list hides third-party sign-in; it never falls back to a fake one. */
  ssoProviders(): Promise<SsoProvider[]>;
  /** Where sign-in with a provider begins: the server's OAuth start endpoint (api) or the in-app simulator (api-mock only). */
  ssoStartUrl(provider: SsoProvider, inviteToken?: string): { href: string; external: boolean };
  /** Exchanges the one-time code the server put on /auth/callback for a session. With an invitation, also accepts it. */
  ssoComplete(code: string): Promise<SsoResult>;
  logout(): Promise<void>;
  /**
   * Workspaces of the account, pending invitations to its email, and whether it may create an organisation.
   * Policy (PO): anyone may register, but a workspace opens only through an invitation; creating one is a server-granted right.
   */
  workspaces(): Promise<{ account: Account; selectedId: string | null; items: WorkspaceSummary[]; invitations: PendingInvitation[]; canCreateWorkspace: boolean }>;
  select(workspaceId: string): Promise<void>;
  me(): Promise<Actor>;
  /** Onboarding: the caller becomes owner. `requestKey` makes a double submit create one workspace. */
  createWorkspace(name: string, requestKey: string): Promise<{ id: string; name: string }>;
  setModules(workspaceId: string, modules: ModuleKey[]): Promise<void>;
  /** Adds an existing account, or (once the invitation endpoint exists) sends an invitation. */
  invite(workspaceId: string, email: string, role: MemberRole): Promise<void>;
}

export type InvitationStatus = 'pending' | 'expired' | 'accepted' | 'revoked';
export interface Invitation { workspaceName: string; inviterName: string; email: string; role: string; status: InvitationStatus; accountExists: boolean }

/** Account recovery and invitations. Endpoints are proposed (contract gaps P0-G1..G3), not yet in KimKim-ERP-API. */
export interface AccountPort {
  /** Always resolves the same way whether or not the email has an account (no account enumeration). */
  requestPasswordReset(email: string): Promise<void>;
  checkResetToken(token: string): Promise<{ email: string }>;
  resetPassword(token: string, password: string): Promise<void>;
  getInvitation(token: string): Promise<Invitation>;
  acceptInvitation(token: string, input: { displayName?: string; password?: string }): Promise<void>;
  /** Self-registration with email + password. Neutral: resolves the same way whether or not the email is taken. */
  signup(input: { displayName: string; email: string; password: string }): Promise<void>;
  verifyEmail(token: string): Promise<{ email: string }>;
  /** Neutral, rate-limited. */
  resendVerification(email: string): Promise<void>;
}

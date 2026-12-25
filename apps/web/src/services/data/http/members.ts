/** Workspace members and invitation links (real API only). */
import { request } from './client';

export interface Member { memberId: string; userId: string; email: string; displayName: string; role: string; active: boolean }
export interface InvitationRow { id: string; email: string; role: string; status: 'pending' | 'expired'; invitedBy: string; createdAt: string; expiresAt: string }
export interface CreatedInvitation { id: string; email: string; role: string; expiresAt: string; inviteUrl: string; accountExists: boolean }

const ws = (id: string) => `/workspaces/${encodeURIComponent(id)}`;
export const membersApi = {
  list: (tenantId: string) => request<Member[]>(`${ws(tenantId)}/members`),
  set: (tenantId: string, email: string, role: string, active: boolean) => request<void>(`${ws(tenantId)}/members`, { method: 'POST', body: { email, role, active } }),
  invitations: (tenantId: string) => request<{ items: InvitationRow[] }>(`${ws(tenantId)}/invitations`),
  invite: (tenantId: string, email: string, role: string) => request<CreatedInvitation>(`${ws(tenantId)}/invitations`, { method: 'POST', body: { email, role } }),
  revoke: (tenantId: string, id: string) => request<void>(`${ws(tenantId)}/invitations/${encodeURIComponent(id)}:revoke`, { method: 'POST' }),
};

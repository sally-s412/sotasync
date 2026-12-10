import type { components as Platform } from '@sotasync/contracts/platform';
import { SSO_PROVIDERS, type Actor, type PendingInvitation, type SessionPort, type SsoProvider } from '../ports';
import { ApiError } from '../errors';
import { API_BASE } from '../mode';
import { readSession, writeSession } from '../session-store';
import { request } from './client';

type Session = Platform['schemas']['Session'];
interface WorkspacesResponse { user: { id: string; email: string; displayName: string }; selectedId: string | null; items: { id: string; name: string; role: string; modules: string[] }[]; invitations?: PendingInvitation[]; canCreateWorkspace?: boolean }

export const httpSession: SessionPort = {
  async login(email, password) {
    const s = await request<Session>('/auth/login', { method: 'POST', body: { email, password }, auth: false });
    writeSession({ token: s.token, expiresAt: s.expiresAt, displayName: s.displayName, email: s.email });
    return { email: s.email ?? email, displayName: s.displayName };
  },
  async ssoProviders() {
    try {
      const r = await request<{ providers: string[] }>('/auth/sso/providers', { auth: false });
      return SSO_PROVIDERS.filter((p) => r.providers.includes(p));
    } catch (e) {
      // Server without SSO yet: no buttons. Any other failure also hides them; password sign-in keeps working.
      if (e instanceof ApiError) return [] as SsoProvider[];
      throw e;
    }
  },
  ssoStartUrl: (provider, inviteToken) => ({
    href: `${API_BASE}/auth/sso/${provider}/start${inviteToken ? `?invite=${encodeURIComponent(inviteToken)}` : ''}`,
    external: true,
  }),
  async ssoComplete(code) {
    const s = await request<Session & { linked?: boolean; created?: boolean }>('/auth/sso/exchange', { method: 'POST', body: { code }, auth: false });
    writeSession({ token: s.token, expiresAt: s.expiresAt, displayName: s.displayName, email: s.email });
    return { email: s.email ?? '', displayName: s.displayName, linked: s.linked === true, created: s.created === true };
  },
  async logout() {
    try { await request('/auth/logout', { method: 'POST' }); } finally { writeSession(null); }
  },
  async workspaces() {
    const r = await request<WorkspacesResponse>('/workspaces');
    // Fields absent on older servers mean: no pending invitations, no right to create an organisation (never assumed).
    return { account: { email: r.user.email, displayName: r.user.displayName }, selectedId: r.selectedId, items: r.items, invitations: r.invitations ?? [], canCreateWorkspace: r.canCreateWorkspace === true };
  },
  async select(id) {
    const list = await this.workspaces();
    const s = await request<Session>(`/workspaces/${encodeURIComponent(id)}/select`, { method: 'POST' });
    // Selecting a workspace issues a new token bound to that tenant; the server re-checks membership.
    const w = list.items.find((x) => x.id === id);
    writeSession({ token: s.token, expiresAt: s.expiresAt, tenantId: s.tenantId, workspaceName: w?.name, role: w?.role, modules: w?.modules, displayName: s.displayName, email: s.email });
  },
  me: () => request<Actor>('/me'),
  createWorkspace: (name, requestKey) => request<{ id: string; name: string }>('/workspaces', { method: 'POST', body: { name }, idempotencyKey: requestKey }),
  async setModules(id, modules) {
    await request(`/workspaces/${encodeURIComponent(id)}/modules`, { method: 'PATCH', body: { modules } });
    const cur = readSession();
    if (cur?.tenantId === id) writeSession({ ...cur, modules });
  },
  async invite(id, email, role) {
    await request(`/workspaces/${encodeURIComponent(id)}/members`, { method: 'POST', body: { email, role, active: true } });
  },
};
export const hasTenantSession = () => !!readSession()?.tenantId;

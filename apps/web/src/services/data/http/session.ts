import type { components as Platform } from '@sotasync/contracts/platform';
import type { Actor, SessionPort } from '../ports';
import { readSession, writeSession } from '../session-store';
import { request } from './client';

type Session = Platform['schemas']['Session'];
interface WorkspacesResponse { user: { id: string; email: string; displayName: string }; selectedId: string | null; items: { id: string; name: string; role: string; modules: string[] }[] }

export const httpSession: SessionPort = {
  async login(email, password) {
    const s = await request<Session>('/auth/login', { method: 'POST', body: { email, password }, auth: false });
    writeSession({ token: s.token, expiresAt: s.expiresAt, displayName: s.displayName, email: s.email });
    return { email: s.email ?? email, displayName: s.displayName };
  },
  async logout() {
    try { await request('/auth/logout', { method: 'POST' }); } finally { writeSession(null); }
  },
  async workspaces() {
    const r = await request<WorkspacesResponse>('/workspaces');
    return { account: { email: r.user.email, displayName: r.user.displayName }, selectedId: r.selectedId, items: r.items };
  },
  async select(id) {
    const list = await this.workspaces();
    const s = await request<Session>(`/workspaces/${encodeURIComponent(id)}/select`, { method: 'POST' });
    // Selecting a workspace issues a new token bound to that tenant; the server re-checks membership.
    writeSession({ token: s.token, expiresAt: s.expiresAt, tenantId: s.tenantId, workspaceName: list.items.find((w) => w.id === id)?.name, displayName: s.displayName, email: s.email });
  },
  me: () => request<Actor>('/me'),
};
export const hasTenantSession = () => !!readSession()?.tenantId;

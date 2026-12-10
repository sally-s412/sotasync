/**
 * Holds the session token for API mode. Today the backend issues an opaque Bearer token (KimKim-ERP-API);
 * it is kept in sessionStorage (this tab only) until the cookie transport of ADR-004 rev 2 is enabled on a
 * same-site domain, at which point this module stops storing anything and the browser sends the HttpOnly cookie.
 */
import { session } from '../../lib/storage';
const KEY = 'ss-api-session';
export interface StoredSession { token: string; expiresAt: string; tenantId?: string; workspaceName?: string; role?: string; modules?: string[]; displayName: string; email?: string }
type Listener = (s: StoredSession | null) => void;
const listeners = new Set<Listener>();

export function readSession(): StoredSession | null {
  try { const s = JSON.parse(session.get(KEY) ?? 'null') as StoredSession | null; return s && Date.parse(s.expiresAt) > Date.now() ? s : null; } catch { return null; }
}
export function writeSession(s: StoredSession | null) {
  if (s) session.set(KEY, JSON.stringify(s)); else session.remove(KEY);
  listeners.forEach((l) => l(s));
}
export function onSessionChange(l: Listener) { listeners.add(l); return () => { listeners.delete(l); }; }

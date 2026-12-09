/**
 * HTTP adapter skeleton. Not used by the current build. When the backend is ready, implement the interfaces in
 * contracts.ts here and swap the adapter in one place. Auth tokens, tenant scoping and permission enforcement
 * belong to the backend; the frontend only forwards the session.
 */
export const API_BASE = import.meta.env.VITE_API_BASE as string | undefined;

export async function http<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (!API_BASE) throw new Error('API base URL is not configured');
  const res = await fetch(API_BASE + path, { ...init, headers: { 'Content-Type': 'application/json', ...(init.headers ?? {}) }, credentials: 'include' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json() as Promise<T>;
}

/**
 * The only place that talks HTTP (ADR-005). Screens never call fetch directly.
 * Conventions follow @sotasync/contracts: RFC 9457 problem+json, Idempotency-Key on creates/actions,
 * If-Match with the record version on updates, cursor pages.
 */
import { API_BASE } from '../mode';
import { ApiError, defaultMessage, kindOf } from '../errors';
import { readSession, writeSession } from '../session-store';

interface RequestOptions { method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'; body?: unknown; idempotencyKey?: string; ifMatchVersion?: number; query?: Record<string, string | number | undefined>; auth?: boolean; timeoutMs?: number }

export async function request<T>(path: string, o: RequestOptions = {}): Promise<T> {
  const method = o.method ?? 'GET';
  const headers: Record<string, string> = { Accept: 'application/json, application/problem+json' };
  if (o.body !== undefined) headers['Content-Type'] = 'application/json';
  if (o.idempotencyKey) headers['Idempotency-Key'] = o.idempotencyKey;
  if (o.ifMatchVersion !== undefined) headers['If-Match'] = `"${o.ifMatchVersion}"`;
  const s = readSession();
  if (o.auth !== false && s) headers.Authorization = `Bearer ${s.token}`;
  const qs = o.query ? Object.entries(o.query).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`).join('&') : '';
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), o.timeoutMs ?? 15_000);
  const isWrite = method !== 'GET';
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}${qs ? `?${qs}` : ''}`, { method, headers, body: o.body === undefined ? undefined : JSON.stringify(o.body), signal: ctrl.signal, credentials: 'same-origin' });
  } catch (e) {
    const timeout = (e as Error).name === 'AbortError';
    throw new ApiError(timeout ? 'timeout' : 'network', defaultMessage(timeout ? 'timeout' : 'network'), 0, undefined, {}, isWrite);
  } finally { clearTimeout(timer); }
  if (res.ok) return (res.status === 204 ? undefined : await res.json()) as T;

  let problem: { code?: string; detail?: string; title?: string; errors?: { field: string; message: string }[] } = {};
  try { problem = await res.json(); } catch { /* non-JSON error body */ }
  const kind = kindOf(res.status);
  if (kind === 'unauthorized' && o.auth !== false) writeSession(null);
  const fields = Object.fromEntries((problem.errors ?? []).map((f) => [f.field, f.message]));
  // Backend messages are shown for business rules (422/409); generic text otherwise, so internals never leak.
  const message = (kind === 'validation' || kind === 'conflict') && problem.detail ? problem.detail : defaultMessage(kind);
  throw new ApiError(kind, message, res.status, problem.code, fields, res.status >= 500 && isWrite);
}

export const newRequestKey = () => crypto.randomUUID();

/** Downloads a file (e.g. a PDF) with the session's credentials and saves it under the server's file name. */
export async function download(path: string, fallbackName: string): Promise<void> {
  const s = readSession();
  let res: Response;
  try { res = await fetch(`${API_BASE}${path}`, { headers: s ? { Authorization: `Bearer ${s.token}` } : {}, credentials: 'same-origin' }); }
  catch { throw new ApiError('network', defaultMessage('network'), 0, undefined, {}, false); }
  if (!res.ok) {
    const kind = kindOf(res.status);
    if (kind === 'unauthorized') writeSession(null);
    throw new ApiError(kind, defaultMessage(kind), res.status, undefined, {}, false);
  }
  const name = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') ?? '')?.[1] ?? fallbackName;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(await res.blob());
  a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

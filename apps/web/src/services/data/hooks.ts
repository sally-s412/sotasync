/**
 * Minimal async data hooks: cached queries keyed by string, prefix invalidation after mutations,
 * one in-flight request per key, and mutations that block duplicate submits.
 */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ApiError } from './errors';
import { newRequestKey } from './http/client';

type Entry = { data?: unknown; error?: ApiError; loading: boolean; promise?: Promise<void>; stale: boolean };
const cache = new Map<string, Entry>();
const subs = new Set<() => void>();
let tick = 0;
const emit = () => { tick++; subs.forEach((f) => f()); };
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

function load(key: string, fn: () => Promise<unknown>) {
  const cur = cache.get(key);
  if (cur?.promise) return cur.promise;
  const e: Entry = { ...(cur ?? { stale: true }), loading: true, stale: false };
  e.promise = fn().then((data) => { e.data = data; e.error = undefined; }, (err) => { e.error = err instanceof ApiError ? err : new ApiError('server', 'Đã xảy ra lỗi không mong muốn.'); })
    .finally(() => { e.loading = false; e.promise = undefined; emit(); });
  cache.set(key, e); emit();
  return e.promise;
}
/** Marks matching queries stale; mounted queries refetch. */
export function invalidate(prefix: string) { for (const [k, e] of cache) if (k.startsWith(prefix)) e.stale = true; emit(); }
export function clearCache() { cache.clear(); emit(); }

export function useQuery<T>(key: string | null, fn: () => Promise<T>) {
  useSyncExternalStore(subscribe, () => tick);
  const fnRef = useRef(fn); fnRef.current = fn;
  const e = key ? cache.get(key) : undefined;
  useEffect(() => { if (key && (!e || e.stale) && !e?.promise) void load(key, () => fnRef.current()); }, [key, e, e?.stale]);
  const refetch = useCallback(() => (key ? load(key, () => fnRef.current()) : Promise.resolve()), [key]);
  return { data: e?.data as T | undefined, error: e?.error, loading: !!key && (!e || e.loading || (e.stale && e.data === undefined)), refetch };
}

/**
 * A mutation keeps one request key per user intent: a retry after an unknown outcome (network drop, timeout, 5xx)
 * reuses it so the server can replay the original result; a new intent after success gets a fresh key.
 */
export function useMutation<A, R>(fn: (args: A, requestKey: string) => Promise<R>, opts: { invalidates?: string[] } = {}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ApiError | undefined>();
  const busy = useRef(false);
  const key = useRef<string | null>(null);
  const mutate = useCallback(async (args: A): Promise<R | undefined> => {
    if (busy.current) return undefined; // duplicate submit (double click, Enter + click)
    busy.current = true; setPending(true); setError(undefined);
    key.current ??= newRequestKey();
    try {
      const r = await fn(args, key.current);
      key.current = null;
      opts.invalidates?.forEach(invalidate);
      return r;
    } catch (e) {
      const err = e instanceof ApiError ? e : new ApiError('server', 'Đã xảy ra lỗi không mong muốn.');
      if (!err.outcomeUnknown) key.current = null;
      setError(err); throw err;
    } finally { busy.current = false; setPending(false); }
  }, [fn, opts.invalidates]);
  return { mutate, pending, error, reset: () => { setError(undefined); key.current = null; } };
}

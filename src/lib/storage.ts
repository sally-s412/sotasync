/** Storage that never throws (sandboxed frames / private mode may block Web Storage). */
const safe = (kind: 'local' | 'session') => ({
  get(key: string): string | null {
    try { return (kind === 'local' ? window.localStorage : window.sessionStorage).getItem(key); } catch { return null; }
  },
  set(key: string, value: string) {
    try { (kind === 'local' ? window.localStorage : window.sessionStorage).setItem(key, value); } catch { /* ignore */ }
  },
  remove(key: string) {
    try { (kind === 'local' ? window.localStorage : window.sessionStorage).removeItem(key); } catch { /* ignore */ }
  },
});
export const local = safe('local');
export const session = safe('session');

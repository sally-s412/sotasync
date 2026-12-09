/** Deterministic helpers for seed data. Dates are relative to the day the workspace data was first created. */
export function todayISO(now = new Date()) {
  const y = now.getFullYear(), m = String(now.getMonth() + 1).padStart(2, '0'), d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
export function addDays(iso: string, n: number) {
  const t = new Date(Date.parse(iso.slice(0, 10) + 'T00:00:00Z') + n * 86_400_000);
  return t.toISOString().slice(0, 10);
}
export function at(iso: string, hhmm: string) {
  return `${iso.slice(0, 10)}T${hhmm}:00`;
}
/** Mulberry32 PRNG so seeded datasets are identical on every first load. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const pick = <T,>(r: () => number, arr: readonly T[]) => arr[Math.floor(r() * arr.length)];
export const int = (r: () => number, min: number, max: number) => Math.floor(r() * (max - min + 1)) + min;
export const initialsOf = (name: string) => {
  const p = name.trim().split(/\s+/);
  return (p.length === 1 ? p[0].slice(0, 2) : p[p.length - 2][0] + p[p.length - 1][0]).toUpperCase();
};
export const slug = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.|\.$/g, '');

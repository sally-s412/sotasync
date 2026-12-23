import type { Tx } from './db.js';
import { problems } from './problem.js';

export type Ref = { id: string; displayName: string };

/** EmployeeRef resolver for members of this tenant (membership id + account display name). */
export async function employeeRefs(tx: Tx, tenantId: string, ids: (string | null | undefined)[]) {
  const want = [...new Set(ids.filter((x): x is string => !!x))];
  const ms = want.length ? await tx.membership.findMany({ where: { tenantId, id: { in: want } } }) : [];
  const us = ms.length ? await tx.user.findMany({ where: { id: { in: ms.map((m) => m.userId) } } }) : [];
  const names = new Map(us.map((u) => [u.id, u.displayName]));
  const refs = new Map(ms.map((m) => [m.id, { id: m.id, displayName: names.get(m.userId) ?? '' }]));
  return (id: string): Ref => refs.get(id) ?? { id, displayName: '' };
}

export const stamp = (r: { createdAt: Date; createdById: string; updatedAt: Date; updatedById: string }, ref: (id: string) => Ref) =>
  ({ createdAt: r.createdAt.toISOString(), createdBy: ref(r.createdById), updatedAt: r.updatedAt.toISOString(), updatedBy: ref(r.updatedById) });

/** Opaque keyset cursor over (createdAt DESC, id DESC). */
export const cursorOf = (r: { createdAt: Date; id: string }) => Buffer.from(JSON.stringify([r.createdAt.toISOString(), r.id])).toString('base64url');
export function parseCursor(c: string | undefined) {
  if (!c) return undefined;
  try {
    const [at, id] = JSON.parse(Buffer.from(c, 'base64url').toString());
    const d = new Date(at); if (Number.isNaN(d.getTime()) || typeof id !== 'string') throw new Error();
    return { at: d, id };
  } catch { throw problems.badRequest('CURSOR_INVALID', 'Con trỏ phân trang không hợp lệ.'); }
}
export const afterCursor = (cur: { at: Date; id: string } | undefined) =>
  cur ? { OR: [{ createdAt: { lt: cur.at } }, { createdAt: cur.at, id: { lt: cur.id } }] } : {};
export const pageLimit = (v: string | undefined) => Math.min(100, Math.max(1, Number(v ?? 25) || 25));
export function page<T extends { createdAt: Date; id: string }>(rows: T[], limit: number) {
  const items = rows.slice(0, limit);
  return { items, page: { hasMore: rows.length > limit, nextCursor: rows.length > limit ? cursorOf(items[items.length - 1]) : null } };
}

/** `ref` is `{id}:{verb}` (contract action style); returns [id, verb]. */
export function splitAction(ref: string): [string, string] {
  const i = ref.lastIndexOf(':');
  return i > 0 ? [ref.slice(0, i), ref.slice(i + 1)] : [ref, ''];
}

/** Calendar date (YYYY-MM-DD) in the tenant's time zone. */
export const todayIn = (timeZone: string, now = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
export const isoDate = (d: Date) => d.toISOString().slice(0, 10);

import type { Tx } from './db.js';

/** Per-workspace, per-year document number (e.g. BG-2026-0001). Row-locked upsert, so concurrent requests never share a number. */
export async function nextNumber(tx: Tx, tenantId: string, kind: string, prefix: string, year: number) {
  const [r] = await tx.$queryRaw<{ next: number }[]>`
    INSERT INTO "NumberSequence" ("tenantId", kind, year, next) VALUES (${tenantId}, ${kind}, ${year}, 1)
    ON CONFLICT ("tenantId", kind, year) DO UPDATE SET next = "NumberSequence".next + 1 RETURNING next`;
  return `${prefix}-${year}-${String(r.next).padStart(4, '0')}`;
}

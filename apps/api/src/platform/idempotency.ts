import { db, isUniqueViolation, type Tx } from './db.js';
import { newId, sha256 } from './ids.js';
import { problems } from './problem.js';

export interface Outcome<T> { status: number; body: T }

/**
 * Idempotent write: the stored response is committed in the same transaction as the write, so a retry after a
 * lost response replays the original outcome, and two concurrent requests with one key create one record
 * (the loser hits the unique index, rolls back, and replays the winner). Same key + different body → 409.
 */
export async function idempotent<T>(
  o: { key: string | undefined; scope: string; actorId: string; fingerprint: unknown; conflictCode?: string },
  inTx: (run: (tx: Tx) => Promise<Outcome<T>>) => Promise<Outcome<T>>,
  run: (tx: Tx) => Promise<Outcome<T>>,
): Promise<Outcome<T> & { replayed: boolean }> {
  if (!o.key) return { ...(await inTx(run)), replayed: false };
  const hash = sha256(JSON.stringify(o.fingerprint));
  const where = { scope_actorId_key: { scope: o.scope, actorId: o.actorId, key: o.key } };
  const replay = async () => {
    const r = await db().idempotencyRecord.findUnique({ where });
    if (!r) return undefined;
    if (r.requestHash !== hash) throw problems.conflict(o.conflictCode ?? 'IDEMPOTENCY_CONFLICT', 'Idempotency-Key đã được dùng cho một yêu cầu khác.');
    return { status: r.status, body: r.body as T, replayed: true };
  };
  const prior = await replay();
  if (prior) return prior;
  try {
    const out = await inTx(async (tx) => {
      const res = await run(tx);
      await tx.idempotencyRecord.create({ data: { id: newId('idk'), scope: o.scope, actorId: o.actorId, key: o.key!, requestHash: hash, status: res.status, body: res.body as object } });
      return res;
    });
    return { ...out, replayed: false };
  } catch (e) {
    if (isUniqueViolation(e)) { const r = await replay(); if (r) return r; }
    throw e;
  }
}

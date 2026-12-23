import type { Tx } from './db.js';
import { newId } from './ids.js';

/** Append-only (DB trigger). Tenant events must be written inside withTenant (RLS WITH CHECK). */
export function audit(tx: Tx, e: { tenantId: string | null; actorUserId: string | null; action: string; entity: string; entityId: string; before?: unknown; after?: unknown; requestId?: string }) {
  // createMany: no RETURNING, so an insert does not need read access to the row (audit is write-only for the app).
  return tx.auditEvent.createMany({ data: [{
    id: newId('aud'), tenantId: e.tenantId, actorUserId: e.actorUserId, action: e.action, entity: e.entity, entityId: e.entityId,
    before: (e.before ?? undefined) as object | undefined, after: (e.after ?? undefined) as object | undefined, requestId: e.requestId || null,
  }] });
}

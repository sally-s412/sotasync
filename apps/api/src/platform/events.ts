/**
 * Domain events for outbound webhooks. Emitted inside the business transaction, so a delivery exists if and only if
 * the change committed. Payloads carry ids and a few fields; receivers fetch details through the API (with a key).
 */
import { newId } from './ids.js';
import type { Tx } from './db.js';

export const EVENTS = ['lead.created', 'opportunity.stage_changed', 'ticket.created', 'payment.recorded'] as const;
export type EventName = (typeof EVENTS)[number];

export async function emit(tx: Tx, tenantId: string, event: EventName, data: Record<string, unknown>) {
  const hooks = await tx.webhook.findMany({ where: { active: true, events: { has: event } }, select: { id: true } });
  if (!hooks.length) return;
  const now = new Date();
  for (const h of hooks) {
    const id = newId('whd');
    const payload = { id, type: event, occurredAt: now.toISOString(), workspaceId: tenantId, data };
    await tx.webhookDelivery.create({ data: { id, tenantId, webhookId: h.id, event, payload: payload as object, status: 'pending', nextAttemptAt: now, createdAt: now, updatedAt: now } });
    await tx.webhookDispatch.create({ data: { deliveryId: id, tenantId, dueAt: now } });
  }
}

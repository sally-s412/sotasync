/**
 * Email notifications to workspace members, written to the existing email outbox inside the caller's transaction
 * (so they exist only if the change commits) and delivered after commit. Members who turned email off, inactive
 * members and the person who made the change are skipped. Messages carry only what is needed to recognise the item
 * and a link; details (amounts, leave reasons, notes) stay in the app behind sign-in.
 */
import type { TenantCtx } from './auth.js';
import type { Tx } from './db.js';
import { permissionsOf } from './rbac.js';
import { deliver, enqueueEmail } from '../modules/email.controller.js';

export interface MemberMail { memberIds: string[]; subject: string; line: string; path: string; entityType: string; entityId: string }

/** Active member ids of this workspace whose role grants `permission`. Membership is not tenant-scoped by RLS, so filter explicitly. */
export async function membersWith(tx: Tx, tenantId: string, permission: string) {
  const ms = await tx.membership.findMany({ where: { tenantId, active: true }, select: { id: true, role: true } });
  return ms.filter((m) => permissionsOf(m.role).includes(permission)).map((m) => m.id);
}

export async function mailMembers(tx: Tx, c: TenantCtx, origin: string, m: MemberMail): Promise<string[]> {
  const ids = [...new Set(m.memberIds)].filter((id) => id && id !== c.memberId);
  if (!ids.length) return [];
  const [ms, off] = await Promise.all([
    tx.membership.findMany({ where: { tenantId: c.tenantId, id: { in: ids }, active: true }, select: { id: true, userId: true } }),
    tx.notificationState.findMany({ where: { memberId: { in: ids }, emailEnabled: false }, select: { memberId: true } }),
  ]);
  const skip = new Set(off.map((o) => o.memberId));
  const targets = ms.filter((x) => !skip.has(x.id));
  if (!targets.length) return [];
  const users = await tx.user.findMany({ where: { id: { in: targets.map((t) => t.userId) } }, select: { id: true, email: true, displayName: true } });
  const out: string[] = [];
  for (const u of users) {
    const body = `Xin chào ${u.displayName},\n\n${m.line}\n\nMở trong SotaSync: ${origin}${m.path}\n\n—\nBạn nhận email này vì là thành viên của không gian làm việc trên SotaSync. Tắt email thông báo: bấm chuông thông báo trong ứng dụng, bỏ chọn "Gửi cho tôi qua email".`;
    const row = await enqueueEmail(tx, c, { to: u.email, toName: u.displayName, subject: m.subject, body, entityType: m.entityType, entityId: m.entityId });
    if (row.status === 'queued') out.push(row.id);
  }
  return out;
}

/** After commit: one attempt each; failures are retried by the scheduled dispatcher. Never fails the request. */
export async function deliverAll(tenantId: string, ids: string[]) {
  for (const id of ids) { try { await deliver(tenantId, id); } catch { /* retried by the dispatcher */ } }
}

/** Cross-cutting service helpers: current session, permissions (FE simulation only), audit trail, notifications, lookups. */
import type { Db } from '../data/seed';
import type { AuditEvent, EntityType, Permission, User } from '../domain/types';
import { getDb, nextId, nowISO, update, useDb } from './store';

export class ServiceError extends Error {}
export const fail = (msg: string): never => { throw new ServiceError(msg); };

export const me = (d: Db = getDb()) => d.users.find((u) => u.id === d.currentUserId)!;
export const roleOf = (d: Db, u: User) => d.roles.find((r) => r.id === u.roleId)!;

/**
 * FE permission check. It only shapes navigation and hides actions for the selected role so flows can be reviewed per role.
 * It is NOT a security boundary — authorization and tenant isolation must be enforced by the backend.
 */
export function can(d: Db, p: Permission, u: User = me(d)) { return roleOf(d, u)?.permissions.includes(p) ?? false; }
export function useCan() { const d = useDb(); return (p: Permission) => can(d, p); }
export function assertCan(d: Db, p: Permission) { if (!can(d, p)) fail('Vai trò hiện tại không có quyền thực hiện thao tác này.'); }

export function audit(d: Db, entity: EntityType, refId: string, action: string, detail?: string, actorId?: AuditEvent['actorId']) {
  d.audit.unshift({ id: nextId(d, 'audit', 'EV-', 6), at: nowISO(), actorId: actorId ?? d.currentUserId, action, entity, refId, detail });
}
export function notify(d: Db, title: string, body: string, link?: string, kind: 'approval' | 'task' | 'system' | 'ai' | 'mention' = 'system', userId?: string) {
  d.notifications.unshift({ id: nextId(d, 'notif', 'n-'), at: nowISO(), title, body, link, kind, read: false, userId });
}

export const userName = (d: Db, id?: string) => (id === 'system' ? 'Hệ thống' : id === 'ai' ? 'Trợ lý AI' : d.users.find((u) => u.id === id)?.name ?? d.employees.find((e) => e.id === id)?.name ?? '—');
export const userById = (d: Db, id?: string) => d.users.find((u) => u.id === id);
export const accountName = (d: Db, id?: string) => d.accounts.find((a) => a.id === id)?.name ?? '—';

/** Resolve a related record to a label + route, used for cross-module navigation. */
export function refLink(d: Db, type: EntityType, id: string): { label: string; to: string } {
  switch (type) {
    case 'lead': { const l = d.leads.find((x) => x.id === id); return { label: l ? `${l.contactName} · ${l.company}` : id, to: `/app/crm/leads/${id}` }; }
    case 'account': return { label: accountName(d, id), to: `/app/crm/accounts/${id}` };
    case 'contact': { const c = d.contacts.find((x) => x.id === id); return { label: c?.name ?? id, to: `/app/crm/contacts/${id}` }; }
    case 'opportunity': { const o = d.opportunities.find((x) => x.id === id); return { label: o ? `${o.name} · ${accountName(d, o.accountId)}` : id, to: `/app/crm/opportunities/${id}` }; }
    case 'quote': return { label: id, to: `/app/erp/quotes/${id}` };
    case 'order': return { label: id, to: `/app/erp/orders/${id}` };
    case 'invoice': return { label: id, to: `/app/erp/receivables/${id}` };
    case 'ticket': return { label: id, to: `/app/erp/tickets/${id}` };
    case 'employee': return { label: d.employees.find((e) => e.id === id)?.name ?? id, to: `/app/hrm/employees/${id}` };
    case 'leave': return { label: id, to: `/app/hrm/leave` };
    case 'inquiry': { const q = d.inquiries.find((x) => x.id === id); return { label: q ? `${q.name} · ${q.code}` : id, to: `/app/edu/inquiries/${id}` }; }
    case 'application': return { label: id, to: `/app/edu/applications/${id}` };
    case 'program': return { label: d.programs.find((p) => p.id === id)?.name ?? id, to: `/app/edu/programs` };
    case 'message': return { label: id, to: `/app/ai/outbox/${id}` };
    case 'user': return { label: userName(d, id), to: `/app/admin/users` };
    case 'role': return { label: d.roles.find((r) => r.id === id)?.name ?? id, to: `/app/admin/roles` };
    case 'approval': return { label: id, to: `/app/erp/approvals/${id}` };
    default: return { label: id, to: '/app' };
  }
}

/* ---------------- Session (FE only) ---------------- */
export function switchUser(userId: string) {
  update((d) => {
    const u = d.users.find((x) => x.id === userId);
    if (!u) return;
    d.currentUserId = userId;
    if (!u.workspace.includes(d.workspace)) d.workspace = u.workspace[0];
  });
}
export function switchWorkspace(ws: 'business' | 'education') { update((d) => { d.workspace = ws; }); }
export function markNotification(id: string | 'all') {
  update((d) => { d.notifications.forEach((n) => { if (id === 'all' || n.id === id) n.read = true; }); });
}
export const myNotifications = (d: Db) => d.notifications.filter((n) => !n.userId || n.userId === d.currentUserId);

/** AI suggestions are only shown to roles that can open the record they refer to. */
const PERM_BY_ENTITY: Partial<Record<EntityType, Permission>> = {
  lead: 'crm.view', account: 'crm.view', contact: 'crm.view', opportunity: 'crm.view', activity: 'crm.view',
  quote: 'erp.view', order: 'erp.view', invoice: 'erp.view', payment: 'erp.view', ticket: 'erp.view', approval: 'erp.view', product: 'erp.view',
  employee: 'hrm.view', department: 'hrm.view', position: 'hrm.view', leave: 'hrm.view',
  inquiry: 'edu.view', application: 'edu.view', program: 'edu.view',
};
export function canSeeRef(d: Db, type?: EntityType) { const p = type && PERM_BY_ENTITY[type]; return !p || can(d, p); }

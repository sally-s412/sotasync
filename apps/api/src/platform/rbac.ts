/**
 * Role templates (ADR-004). The server derives permissions from the member's role on every request;
 * the frontend only uses the list to hide actions. Permission names follow the contracts' x-kimkim-permission.
 */
export const ROLES = ['owner', 'admin', 'sales', 'approver', 'viewer', 'finance', 'support'] as const;
export type Role = (typeof ROLES)[number];
export const MODULES = ['crm', 'sales', 'care'] as const;
export type ModuleKey = (typeof MODULES)[number];

const READ = ['lead:read', 'customer:read', 'quotation:read', 'sales-order:read', 'invoice:read', 'product:read', 'opportunity:read', 'activity:read', 'ticket:read', 'dashboard:read', 'email:read'];
const FINANCE = ['invoice:create', 'payment:record', 'ai:use'];
const SELL = ['lead:write', 'lead:convert', 'customer:write', 'quotation:create', 'quotation:record-customer-response', 'sales-order:create', 'opportunity:write', 'activity:write', 'email:send', 'ai:use'];
const CONTROL = ['quotation:approve', 'quotation:verify-response', 'ai:use'];
/** Price list changes are limited to owners and admins (prices flow into every quotation). */
const CATALOG = ['product:write'];
/** Working tickets: care agents (support), owners and admins. Every member can read tickets and the dashboard. */
const CARE = ['ticket:write', 'email:send', 'ai:use'];
const ADMIN = ['email:suppress', 'workspace:members', 'workspace:modules', 'workspace:settings', 'audit:read'];

export const ROLE_PERMISSIONS: Record<Role, string[]> = {
  owner: [...READ, ...SELL, ...CONTROL, ...FINANCE, ...CATALOG, ...CARE, ...ADMIN],
  admin: [...READ, ...SELL, ...CONTROL, ...FINANCE, ...CATALOG, ...CARE, ...ADMIN],
  sales: [...READ, ...SELL],
  approver: [...READ, ...CONTROL],
  finance: [...READ, 'quotation:verify-response', ...FINANCE],
  support: [...READ, ...CARE],
  viewer: READ,
};
export const permissionsOf = (role: string) => ROLE_PERMISSIONS[role as Role] ?? [];

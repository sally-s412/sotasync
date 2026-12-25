/**
 * Role templates (ADR-004). The server derives permissions from the member's role on every request;
 * the frontend only uses the list to hide actions. Permission names follow the contracts' x-kimkim-permission.
 */
export const ROLES = ['owner', 'admin', 'sales', 'approver', 'viewer', 'finance', 'support'] as const;
export type Role = (typeof ROLES)[number];
export const MODULES = ['crm', 'sales', 'care', 'hrm'] as const;
export type ModuleKey = (typeof MODULES)[number];

const READ = ['lead:read', 'customer:read', 'quotation:read', 'sales-order:read', 'invoice:read', 'product:read', 'opportunity:read', 'activity:read', 'ticket:read', 'dashboard:read', 'email:read'];
const FINANCE = ['invoice:create', 'payment:record', 'ai:use'];
const SELL = ['lead:write', 'lead:convert', 'customer:write', 'quotation:create', 'quotation:record-customer-response', 'sales-order:create', 'opportunity:write', 'activity:write', 'email:send', 'ai:use'];
const CONTROL = ['quotation:approve', 'quotation:verify-response', 'ai:use'];
/** Price list changes are limited to owners and admins (prices flow into every quotation). */
const CATALOG = ['product:write'];
/** Working tickets: care agents (support), owners and admins. Every member can read tickets and the dashboard. */
const CARE = ['ticket:write', 'email:send', 'ai:use'];
/** HRM Lite: every member uses self-service (own attendance and leave, the directory); owners and admins manage HR data. Line managers approve their reports' leave (from the data, not a permission). */
const HR_SELF = ['hr:self'];
const HR_MANAGE = ['hr:manage'];
const ADMIN = ['email:suppress', 'workspace:members', 'workspace:modules', 'workspace:settings', 'audit:read'];

export const ROLE_PERMISSIONS: Record<Role, string[]> = {
  owner: [...READ, ...SELL, ...CONTROL, ...FINANCE, ...CATALOG, ...CARE, ...ADMIN, ...HR_SELF, ...HR_MANAGE],
  admin: [...READ, ...SELL, ...CONTROL, ...FINANCE, ...CATALOG, ...CARE, ...ADMIN, ...HR_SELF, ...HR_MANAGE],
  sales: [...READ, ...SELL, ...HR_SELF],
  approver: [...READ, ...CONTROL, ...HR_SELF],
  finance: [...READ, 'quotation:verify-response', ...FINANCE, ...HR_SELF],
  support: [...READ, ...CARE, ...HR_SELF],
  viewer: [...READ, ...HR_SELF],
};
export const permissionsOf = (role: string) => ROLE_PERMISSIONS[role as Role] ?? [];

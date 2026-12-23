/**
 * Role templates (ADR-004). The server derives permissions from the member's role on every request;
 * the frontend only uses the list to hide actions. Permission names follow the contracts' x-kimkim-permission.
 */
export const ROLES = ['owner', 'admin', 'sales', 'approver', 'viewer', 'finance', 'support'] as const;
export type Role = (typeof ROLES)[number];
export const MODULES = ['crm', 'sales', 'care'] as const;
export type ModuleKey = (typeof MODULES)[number];

const READ = ['lead:read', 'customer:read', 'quotation:read', 'sales-order:read', 'invoice:read'];
const FINANCE = ['invoice:create', 'payment:record'];
const SELL = ['lead:write', 'lead:convert', 'customer:write', 'quotation:create', 'quotation:record-customer-response', 'sales-order:create'];
const CONTROL = ['quotation:approve', 'quotation:verify-response'];
const ADMIN = ['workspace:members', 'workspace:modules', 'workspace:settings', 'audit:read'];

export const ROLE_PERMISSIONS: Record<Role, string[]> = {
  owner: [...READ, ...SELL, ...CONTROL, ...FINANCE, ...ADMIN],
  admin: [...READ, ...SELL, ...CONTROL, ...FINANCE, ...ADMIN],
  sales: [...READ, ...SELL],
  approver: [...READ, ...CONTROL],
  finance: [...READ, 'quotation:verify-response', ...FINANCE],
  support: READ,
  viewer: READ,
};
export const permissionsOf = (role: string) => ROLE_PERMISSIONS[role as Role] ?? [];

/**
 * Role templates (ADR-004). The server derives permissions from the member's role on every request;
 * the frontend only uses the list to hide actions.
 */
export const ROLES = ['owner', 'admin', 'sales', 'approver', 'viewer', 'finance', 'support'] as const;
export type Role = (typeof ROLES)[number];
export const MODULES = ['crm', 'sales', 'care'] as const;
export type ModuleKey = (typeof MODULES)[number];

const READ = ['lead:read', 'customer:read'];
const ALL = [
  ...READ, 'lead:write', 'lead:convert', 'customer:write',
  'workspace:members', 'workspace:modules', 'audit:read',
];
export const ROLE_PERMISSIONS: Record<Role, string[]> = {
  owner: ALL,
  admin: ALL,
  sales: [...READ, 'lead:write', 'lead:convert', 'customer:write'],
  approver: READ,
  finance: READ,
  support: READ,
  viewer: READ,
};
export const permissionsOf = (role: string) => ROLE_PERMISSIONS[role as Role] ?? [];

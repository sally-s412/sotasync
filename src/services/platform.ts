/** Platform admin (FE simulation): tenant profile, users, roles & permission matrix, preferences, integrations. */
import type { Permission, Role, Tenant, User } from '../domain/types';
import { EMAIL_RE } from '../domain/rules';
import { initialsOf } from '../data/seed/util';
import { assertCan, audit, fail } from './core';
import { nowISO, uid, update } from './store';

export function saveTenant(patch: Partial<Tenant>, edu = false) {
  update((d) => {
    assertCan(d, 'admin.settings');
    if (patch.name !== undefined && !patch.name.trim()) fail('Nhập tên đơn vị');
    if (patch.taxCode && !/^\d{10}(-\d{3})?$/.test(patch.taxCode)) fail('Mã số thuế gồm 10 chữ số');
    if (patch.email && !EMAIL_RE.test(patch.email)) fail('Email không hợp lệ');
    Object.assign(edu ? d.eduTenant : d.tenant, patch);
    audit(d, 'settings', 'tenant', 'Cập nhật thông tin đơn vị');
  });
}
export function inviteUser(v: { name: string; email: string; roleId: string; title: string; workspace: User['workspace'] }) {
  return update((d) => {
    assertCan(d, 'admin.users');
    if (!v.name.trim()) fail('Nhập họ tên');
    if (!EMAIL_RE.test(v.email)) fail('Email không hợp lệ');
    if (d.users.some((u) => u.email.toLowerCase() === v.email.toLowerCase())) fail('Email đã có tài khoản');
    if (!v.workspace.length) fail('Chọn ít nhất một không gian làm việc');
    const u: User = { ...v, id: uid('u'), initials: initialsOf(v.name), status: 'invited' };
    d.users.push(u);
    audit(d, 'user', u.id, 'Tạo lời mời người dùng', `${u.email} · ${d.roles.find((r) => r.id === v.roleId)?.name}`);
    return u;
  });
}
export function updateUser(id: string, patch: Partial<Pick<User, 'roleId' | 'status' | 'title' | 'workspace'>>) {
  update((d) => {
    assertCan(d, 'admin.users');
    const u = d.users.find((x) => x.id === id) ?? fail('Không tìm thấy');
    if (id === d.currentUserId && (patch.status === 'disabled' || (patch.roleId && patch.roleId !== u.roleId))) fail('Không thể tự khoá hoặc đổi vai trò của chính mình');
    const owners = d.users.filter((x) => x.roleId === 'r-owner' && x.status === 'active');
    if (u.roleId === 'r-owner' && owners.length === 1 && ((patch.roleId && patch.roleId !== 'r-owner') || patch.status === 'disabled')) fail('Cần ít nhất một Chủ sở hữu đang hoạt động');
    Object.assign(u, patch);
    audit(d, 'user', id, patch.status ? (patch.status === 'disabled' ? 'Khoá người dùng' : 'Mở khoá người dùng') : 'Cập nhật người dùng', patch.roleId ? d.roles.find((r) => r.id === patch.roleId)?.name : undefined);
  });
}
export function saveRole(v: Partial<Role> & Pick<Role, 'name' | 'description' | 'permissions'>) {
  return update((d) => {
    assertCan(d, 'admin.roles');
    if (!v.name.trim()) fail('Nhập tên vai trò');
    if (d.roles.some((r) => r.name === v.name.trim() && r.id !== v.id)) fail('Tên vai trò đã tồn tại');
    if (v.id) {
      const r = d.roles.find((x) => x.id === v.id) ?? fail('Không tìm thấy');
      if (r.id === 'r-owner') fail('Không thể sửa quyền của vai trò Chủ sở hữu');
      Object.assign(r, v); audit(d, 'role', r.id, 'Cập nhật vai trò', r.name); return r;
    }
    const r: Role = { ...v, id: uid('r'), name: v.name.trim() }; d.roles.push(r); audit(d, 'role', r.id, 'Tạo vai trò', r.name); return r;
  });
}
export function togglePermission(roleId: string, p: Permission) {
  update((d) => {
    assertCan(d, 'admin.roles');
    const r = d.roles.find((x) => x.id === roleId) ?? fail('Không tìm thấy');
    if (r.id === 'r-owner') fail('Vai trò Chủ sở hữu luôn có toàn quyền');
    r.permissions = r.permissions.includes(p) ? r.permissions.filter((x) => x !== p) : [...r.permissions, p];
    audit(d, 'role', roleId, r.permissions.includes(p) ? 'Cấp quyền' : 'Thu hồi quyền', p);
  });
}
export function deleteRole(id: string) {
  update((d) => {
    assertCan(d, 'admin.roles');
    const r = d.roles.find((x) => x.id === id) ?? fail('Không tìm thấy');
    if (r.system) fail('Không thể xoá vai trò hệ thống');
    if (d.users.some((u) => u.roleId === id)) fail('Vai trò đang được gán cho người dùng');
    d.roles = d.roles.filter((x) => x.id !== id); audit(d, 'role', id, 'Xoá vai trò', r.name);
  });
}
export function savePreferences(patch: Partial<import('../domain/types').Preferences>) {
  update((d) => { Object.assign(d.preferences, patch); });
}
export function saveProfile(patch: { name?: string; title?: string }) {
  update((d) => {
    const u = d.users.find((x) => x.id === d.currentUserId)!;
    if (patch.name !== undefined && !patch.name.trim()) fail('Nhập họ tên');
    Object.assign(u, patch); if (patch.name) u.initials = initialsOf(patch.name);
    audit(d, 'user', u.id, 'Cập nhật hồ sơ cá nhân');
  });
}
/** Integrations require server-side credentials; the FE only records a connection request for the admin team. */
export function requestIntegration(id: string) {
  update((d) => {
    assertCan(d, 'admin.settings');
    const i = d.integrations.find((x) => x.id === id) ?? fail('Không tìm thấy');
    if (i.status !== 'not_connected') fail('Đã có yêu cầu kết nối');
    i.status = 'needs_attention';
    audit(d, 'settings', id, 'Yêu cầu kết nối tích hợp', `${i.name} · ${nowISO().slice(0, 10)}`);
  });
}

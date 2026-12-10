/** HRM Lite: employee records, departments, positions, leave requests. No payroll, tax or attendance. */
import type { Department, Employee, LeaveRequest, Position } from '../domain/types';
import { EMAIL_RE, PHONE_RE, leaveOverlaps, normPhone, workingDays } from '../domain/rules';
import { initialsOf } from '../data/seed/util';
import { LEAVE_TYPE } from '../domain/labels';
import { assertCan, audit, fail, me, notify } from './core';
import { nextId, nowISO, today, uid, update } from './store';

export function validateEmployee(v: Partial<Employee>) {
  const e: Record<string, string> = {};
  if (!v.name?.trim()) e.name = 'Nhập họ tên';
  if (!v.email || !EMAIL_RE.test(v.email)) e.email = 'Email công việc không hợp lệ';
  if (v.phone && !PHONE_RE.test(normPhone(v.phone))) e.phone = 'Số điện thoại không hợp lệ';
  if (!v.departmentId) e.departmentId = 'Chọn phòng ban';
  if (!v.positionId) e.positionId = 'Chọn vị trí';
  if (!v.startDate) e.startDate = 'Chọn ngày vào làm';
  return e;
}
export function saveEmployee(v: Partial<Employee>) {
  return update((d) => {
    assertCan(d, 'hrm.edit');
    const errs = validateEmployee(v);
    if (Object.keys(errs).length) fail(Object.values(errs)[0]);
    if (d.employees.some((x) => x.email.toLowerCase() === v.email!.toLowerCase() && x.id !== v.id)) fail('Email đã được dùng cho nhân viên khác');
    if (v.managerId && v.managerId === v.id) fail('Nhân viên không thể là quản lý của chính mình');
    if (v.id) {
      const x = d.employees.find((y) => y.id === v.id) ?? fail('Không tìm thấy nhân viên');
      const prev = { dept: x.departmentId, pos: x.positionId, status: x.status };
      Object.assign(x, v, { initials: initialsOf(v.name!) });
      const changes = [prev.dept !== x.departmentId && 'phòng ban', prev.pos !== x.positionId && 'vị trí', prev.status !== x.status && 'trạng thái'].filter(Boolean).join(', ');
      audit(d, 'employee', x.id, 'Cập nhật hồ sơ nhân viên', changes || undefined);
      return x;
    }
    const x: Employee = { status: 'probation', type: 'full_time', location: 'Hà Nội', gender: 'female', leaveBalance: 12, phone: '', ...v, id: uid('e'), code: nextId(d, 'emp', 'NV-', 3), initials: initialsOf(v.name!) } as Employee;
    d.employees.unshift(x);
    audit(d, 'employee', x.id, 'Thêm nhân viên', `${x.code} · ${x.name}`);
    return x;
  });
}
export function saveDepartment(v: Partial<Department> & Pick<Department, 'name' | 'code'>) {
  return update((d) => {
    assertCan(d, 'hrm.edit');
    if (!v.name.trim()) fail('Nhập tên phòng ban');
    if (!/^[A-Z]{2,6}$/.test(v.code)) fail('Mã phòng ban gồm 2–6 chữ in hoa');
    if (d.departments.some((x) => x.code === v.code && x.id !== v.id)) fail('Mã phòng ban đã tồn tại');
    if (v.id && v.parentId === v.id) fail('Phòng ban cha không hợp lệ');
    if (v.id) { const x = d.departments.find((y) => y.id === v.id) ?? fail('Không tìm thấy'); Object.assign(x, v); audit(d, 'department', x.id, 'Cập nhật phòng ban'); return x; }
    const x: Department = { ...v, id: uid('dp') };
    d.departments.push(x); audit(d, 'department', x.id, 'Tạo phòng ban', x.name); return x;
  });
}
export function deleteDepartment(id: string) {
  update((d) => {
    assertCan(d, 'hrm.edit');
    if (d.employees.some((e) => e.departmentId === id && e.status !== 'resigned')) fail('Phòng ban còn nhân viên. Chuyển nhân viên trước khi xoá.');
    if (d.departments.some((x) => x.parentId === id)) fail('Phòng ban có đơn vị trực thuộc.');
    d.departments = d.departments.filter((x) => x.id !== id);
    d.positions = d.positions.filter((p) => p.departmentId !== id);
    audit(d, 'department', id, 'Xoá phòng ban');
  });
}
export function savePosition(v: Partial<Position> & Pick<Position, 'title' | 'departmentId' | 'level'>) {
  return update((d) => {
    assertCan(d, 'hrm.edit');
    if (!v.title.trim()) fail('Nhập tên vị trí');
    if (v.id) { const x = d.positions.find((y) => y.id === v.id) ?? fail('Không tìm thấy'); Object.assign(x, v); audit(d, 'position', x.id, 'Cập nhật vị trí'); return x; }
    const x: Position = { ...v, id: uid('ps') }; d.positions.push(x); audit(d, 'position', x.id, 'Tạo vị trí', x.title); return x;
  });
}
export function deletePosition(id: string) {
  update((d) => {
    assertCan(d, 'hrm.edit');
    if (d.employees.some((e) => e.positionId === id && e.status !== 'resigned')) fail('Vị trí đang có nhân viên.');
    d.positions = d.positions.filter((x) => x.id !== id); audit(d, 'position', id, 'Xoá vị trí');
  });
}

export function requestLeave(v: { employeeId: string; type: LeaveRequest['type']; from: string; to: string; reason: string }) {
  return update((d) => {
    const emp = d.employees.find((e) => e.id === v.employeeId) ?? fail('Chọn nhân viên');
    if (!v.from || !v.to) fail('Chọn ngày bắt đầu và kết thúc');
    if (v.to < v.from) fail('Ngày kết thúc phải sau ngày bắt đầu');
    if (!v.reason.trim()) fail('Nhập lý do');
    const days = workingDays(v.from, v.to);
    if (days === 0) fail('Khoảng ngày chọn không có ngày làm việc');
    if (v.type === 'annual' && days > emp.leaveBalance) fail(`Vượt số ngày phép còn lại (${emp.leaveBalance} ngày)`);
    if (d.leaves.some((l) => l.employeeId === v.employeeId && ['pending', 'approved'].includes(l.status) && leaveOverlaps(l, v))) fail('Trùng với đơn nghỉ khác');
    const approverId = emp.managerId ?? 'e-kim';
    const l: LeaveRequest = { ...v, id: nextId(d, 'leave', `LV-${today().slice(0, 4)}-`), days, status: 'pending', approverId, createdAt: nowISO() };
    d.leaves.unshift(l);
    audit(d, 'leave', l.id, 'Tạo đơn nghỉ', `${emp.name} · ${LEAVE_TYPE[v.type]} · ${days} ngày`);
    const approverUser = d.users.find((u) => u.employeeId === approverId);
    notify(d, 'Đơn nghỉ chờ duyệt', `${emp.name} · ${days} ngày`, '/app/hrm/leave', 'approval', approverUser?.id);
    return l;
  });
}
export function decideLeave(id: string, approve: boolean, note?: string) {
  update((d) => {
    assertCan(d, 'hrm.approve');
    const l = d.leaves.find((x) => x.id === id) ?? fail('Không tìm thấy đơn');
    if (l.status !== 'pending') fail('Đơn đã được xử lý');
    if (!approve && !note?.trim()) fail('Nhập lý do từ chối');
    if (me(d).employeeId === l.employeeId) fail('Không thể tự duyệt đơn của mình');
    l.status = approve ? 'approved' : 'rejected'; l.decidedAt = nowISO(); l.decisionNote = note;
    const emp = d.employees.find((e) => e.id === l.employeeId)!;
    if (approve && l.type === 'annual') emp.leaveBalance = Math.max(0, emp.leaveBalance - l.days);
    audit(d, 'leave', id, approve ? 'Duyệt đơn nghỉ' : 'Từ chối đơn nghỉ', `${emp.name}${note ? ` · ${note}` : ''}`);
  });
}
export function cancelLeave(id: string) {
  update((d) => {
    const l = d.leaves.find((x) => x.id === id) ?? fail('Không tìm thấy đơn');
    if (l.status !== 'pending') fail('Chỉ huỷ được đơn đang chờ duyệt');
    l.status = 'cancelled'; audit(d, 'leave', id, 'Huỷ đơn nghỉ');
  });
}

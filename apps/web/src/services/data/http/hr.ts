/** HRM Lite (real API only): employees, departments, attendance, leave, work hours. */
import { request } from './client';

export interface HrSettings { workStart: string; workEnd: string; workDays: number[]; graceMinutes: number; version: number }
export interface Employee { id: string; memberId: string | null; fullName: string; email: string | null; jobTitle: string | null; departmentId: string | null; departmentName: string | null; managerId: string | null; managerName: string | null; status: 'active' | 'left'; version: number; phone?: string | null; startDate?: string | null; annualLeaveDays?: number }
export interface Department { id: string; name: string; archived: boolean; headcount: number; version: number }
export interface Attendance { id: string; employeeId: string; employeeName: string; workDate: string; checkInAt: string | null; checkOutAt: string | null; checkInDevice: string | null; checkOutDevice: string | null; note: string | null; lateMinutes: number; earlyLeaveMinutes: number; workedMinutes: number | null; adjusted: boolean; adjustReason: string | null; version: number }
export type LeaveType = 'annual' | 'sick' | 'unpaid' | 'other';
export type LeaveStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';
export interface Leave { id: string; employeeId: string; employeeName: string; type: LeaveType; startDate: string; endDate: string; halfDay: boolean; days: number; reason: string | null; status: LeaveStatus; decidedBy: string | null; decidedAt: string | null; decisionNote: string | null; createdAt: string; version: number }
export interface LeaveBalance { year: number; allowance: number; used: number; pending: number; remaining: number }
export interface HrMe { employee: Employee | null; today: string; timeZone: string; settings: HrSettings; attendance: Attendance | null; leave: LeaveBalance | null; reports: number; canManage: boolean }
export type EmployeeInput = Partial<Pick<Employee, 'fullName' | 'email' | 'phone' | 'jobTitle' | 'departmentId' | 'managerId' | 'startDate' | 'annualLeaveDays' | 'memberId' | 'status'>>;

const q = (o: Record<string, string | undefined>) => { const s = new URLSearchParams(Object.entries(o).filter((e): e is [string, string] => !!e[1])).toString(); return s ? `?${s}` : ''; };
export const hrApi = {
  me: () => request<HrMe>('/hr/me'),
  checkIn: (note?: string) => request<Attendance>('/hr/attendance:check-in', { method: 'POST', body: note ? { note } : {} }),
  checkOut: (note?: string) => request<Attendance>('/hr/attendance:check-out', { method: 'POST', body: note ? { note } : {} }),
  attendance: (o: { from?: string; to?: string; employeeId?: string } = {}) => request<{ from: string; to: string; items: Attendance[] }>(`/hr/attendance${q(o)}`),
  addAttendance: (body: { employeeId: string; workDate: string; checkInAt?: string; checkOutAt?: string; reason: string }) => request<Attendance>('/hr/attendance', { method: 'POST', body }),
  adjust: (a: Attendance, body: { checkInAt?: string | null; checkOutAt?: string | null; reason: string }) => request<Attendance>(`/hr/attendance/${encodeURIComponent(a.id)}`, { method: 'PATCH', body, ifMatchVersion: a.version }),
  settings: () => request<HrSettings>('/hr/settings'),
  saveSettings: (body: Partial<HrSettings>) => request<HrSettings>('/hr/settings', { method: 'PATCH', body }),
  employees: (status: 'active' | 'left' | 'all' = 'active') => request<{ items: Employee[] }>(`/hr/employees?status=${status}`),
  addEmployee: (body: EmployeeInput) => request<Employee>('/hr/employees', { method: 'POST', body }),
  updateEmployee: (e: Employee, body: EmployeeInput) => request<Employee>(`/hr/employees/${encodeURIComponent(e.id)}`, { method: 'PATCH', body, ifMatchVersion: e.version }),
  departments: () => request<{ items: Department[] }>('/hr/departments'),
  addDepartment: (name: string) => request<Department>('/hr/departments', { method: 'POST', body: { name } }),
  updateDepartment: (id: string, body: { name?: string; archived?: boolean }) => request<Department>(`/hr/departments/${encodeURIComponent(id)}`, { method: 'PATCH', body }),
  leave: (scope: 'mine' | 'team' | 'all', status?: LeaveStatus) => request<{ items: Leave[] }>(`/hr/leave-requests${q({ scope, status })}`),
  requestLeave: (body: { type: LeaveType; startDate: string; endDate: string; halfDay?: boolean; reason?: string | null }) => request<Leave>('/hr/leave-requests', { method: 'POST', body }),
  decide: (id: string, verb: 'approve' | 'reject' | 'cancel', note?: string) => request<Leave>(`/hr/leave-requests/${encodeURIComponent(id)}:${verb}`, { method: 'POST', body: note ? { note } : {} }),
};

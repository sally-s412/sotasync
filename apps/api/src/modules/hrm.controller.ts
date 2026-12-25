/**
 * HRM Lite (module `hrm`): departments, employees, attendance (check-in / check-out) and leave requests.
 *
 * Who does what:
 * - every member (`hr:self`): reads the directory and departments, checks in and out, requests leave, sees their own records;
 * - line managers (an employee whose `managerId` points at them): also see their direct reports' attendance and decide their leave;
 * - owners and admins (`hr:manage`): manage employees, departments, work hours, correct attendance (reason required), see everything.
 * Nobody decides their own leave. Nothing is deleted. No location or photo is collected: only times and the device kind.
 */
import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import type { AttendanceRecord, Department, Employee, HrSettings, LeaveRequest } from '../generated/prisma/client.js';
import { audit } from '../platform/audit.js';
import { deliverAll, mailMembers, membersWith } from '../platform/notify-email.js';
import { appOrigin } from './sso.controller.js';
import { requireTenant, type TenantCtx } from '../platform/auth.js';
import { withTenant, type Tx } from '../platform/db.js';
import { newId } from '../platform/ids.js';
import { isoDate, splitAction, todayIn } from '../platform/present.js';
import { problems } from '../platform/problem.js';
import { ifMatch, V } from '../platform/validate.js';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const PHONE = /^[0-9+().\s-]{6,40}$/;
const LEAVE_TYPES = ['annual', 'sick', 'unpaid', 'other'] as const;

export const hr = (req: Request, manage = false) => requireTenant(req, { permission: manage ? 'hr:manage' : 'hr:self', module: 'hrm' });
export const canManage = (c: TenantCtx) => c.permissions.includes('hr:manage');
const toDate = (s: string) => new Date(`${s}T00:00:00.000Z`);
const num = (d: unknown) => Number(d);
const device = (req: Request) => (/Mobi|Android|iPhone|iPad/i.test(req.header('user-agent') ?? '') ? 'mobile' : 'web');

// ---------- settings and time arithmetic ----------

type Settings = { workStart: string; workEnd: string; workDays: number[]; graceMinutes: number; version: number };
const DEFAULTS: Settings = { workStart: '08:30', workEnd: '17:30', workDays: [1, 2, 3, 4, 5], graceMinutes: 5, version: 0 };
async function settingsOf(tx: Tx, tenantId: string): Promise<Settings> {
  const s = await tx.hrSettings.findUnique({ where: { tenantId } });
  return s ? pickSettings(s) : DEFAULTS;
}
const pickSettings = (s: HrSettings | Settings): Settings => ({ workStart: s.workStart, workEnd: s.workEnd, workDays: [...s.workDays], graceMinutes: s.graceMinutes, version: s.version });
const minutesOf = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
/** Minutes since local midnight of an instant in the workspace time zone. */
function localMinutes(at: Date, timeZone: string) {
  const p = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(at);
  return Number(p.find((x) => x.type === 'hour')!.value) * 60 + Number(p.find((x) => x.type === 'minute')!.value);
}
/** ISO weekday (Mon = 1 … Sun = 7) of a calendar date. */
const weekday = (d: Date) => ((d.getUTCDay() + 6) % 7) + 1;
/** Working days in [start, end]: the workspace's work weekdays, minus its public holidays. */
function workingDays(start: Date, end: Date, days: number[], holidays: Set<string> = new Set()) {
  let n = 0;
  for (let d = new Date(start); d <= end; d = new Date(d.getTime() + 86_400_000)) if (days.includes(weekday(d)) && !holidays.has(d.toISOString().slice(0, 10))) n++;
  return n;
}
const holidaysIn = async (tx: Tx, start: Date, end: Date) => new Set((await tx.holiday.findMany({ where: { date: { gte: start, lte: end } }, select: { date: true } })).map((h) => h.date.toISOString().slice(0, 10)));

// ---------- presenters ----------

type Names = { employees: Map<string, string>; departments: Map<string, string> };
async function names(tx: Tx): Promise<Names> {
  const [es, ds] = await Promise.all([tx.employee.findMany({ select: { id: true, fullName: true } }), tx.department.findMany({ select: { id: true, name: true } })]);
  return { employees: new Map(es.map((e) => [e.id, e.fullName])), departments: new Map(ds.map((d) => [d.id, d.name])) };
}
/** Contact and contract details (phone, start date, leave allowance) only for HR managers and the person themself. */
const presentEmployee = (e: Employee, n: Names, full: boolean) => ({
  id: e.id, memberId: e.memberId, fullName: e.fullName, email: e.email, jobTitle: e.jobTitle,
  departmentId: e.departmentId, departmentName: e.departmentId ? n.departments.get(e.departmentId) ?? null : null,
  managerId: e.managerId, managerName: e.managerId ? n.employees.get(e.managerId) ?? null : null,
  status: e.status, version: e.version,
  ...(full ? { phone: e.phone, startDate: e.startDate ? isoDate(e.startDate) : null, annualLeaveDays: num(e.annualLeaveDays) } : {}),
});
const presentDepartment = (d: Department, headcount = 0) => ({ id: d.id, name: d.name, archived: d.archived, headcount, version: d.version });
function presentAttendance(r: AttendanceRecord, s: Settings, timeZone: string, employeeName = '') {
  const start = minutesOf(s.workStart), end = minutesOf(s.workEnd);
  const inM = r.checkInAt ? localMinutes(r.checkInAt, timeZone) : null;
  const outM = r.checkOutAt ? localMinutes(r.checkOutAt, timeZone) : null;
  return {
    id: r.id, employeeId: r.employeeId, employeeName, workDate: isoDate(r.workDate),
    checkInAt: r.checkInAt?.toISOString() ?? null, checkOutAt: r.checkOutAt?.toISOString() ?? null,
    checkInDevice: r.checkInDevice, checkOutDevice: r.checkOutDevice, note: r.note,
    lateMinutes: inM !== null && inM > start + s.graceMinutes ? inM - start : 0,
    earlyLeaveMinutes: outM !== null && outM < end ? end - outM : 0,
    workedMinutes: r.checkInAt && r.checkOutAt ? Math.max(0, Math.round((r.checkOutAt.getTime() - r.checkInAt.getTime()) / 60000)) : null,
    adjusted: !!r.adjustedById, adjustReason: r.adjustReason, version: r.version,
  };
}
const presentLeave = (l: LeaveRequest, n: Names) => ({
  id: l.id, employeeId: l.employeeId, employeeName: n.employees.get(l.employeeId) ?? '', type: l.type,
  startDate: isoDate(l.startDate), endDate: isoDate(l.endDate), halfDay: l.halfDay, days: num(l.days), reason: l.reason,
  status: l.status, decidedBy: l.decidedById ? n.employees.get(l.decidedById) ?? null : null, decidedAt: l.decidedAt?.toISOString() ?? null,
  decisionNote: l.decisionNote, createdAt: l.createdAt.toISOString(), version: l.version,
});

// ---------- who am I, who do I manage ----------

/**
 * Every active member of the workspace is an employee: a profile (name and email from the account) is created the
 * first time HR is used, so everyone can check in and request leave without waiting for an admin. Profiles are
 * never removed; someone who leaves is marked `left` and their member account is not given a new profile.
 */
export async function syncMembers(tx: Tx, tenantId: string) {
  const [ms, linked] = await Promise.all([
    tx.membership.findMany({ where: { tenantId, active: true }, select: { id: true, userId: true } }),
    tx.employee.findMany({ where: { memberId: { not: null } }, select: { memberId: true } }),
  ]);
  const have = new Set(linked.map((e) => e.memberId));
  const missing = ms.filter((m) => !have.has(m.id));
  if (!missing.length) return;
  const us = await tx.user.findMany({ where: { id: { in: missing.map((m) => m.userId) } }, select: { id: true, displayName: true, email: true } });
  const u = new Map(us.map((x) => [x.id, x]));
  await tx.employee.createMany({
    data: missing.map((m) => ({ id: newId('emp'), tenantId, memberId: m.id, fullName: u.get(m.userId)?.displayName || u.get(m.userId)?.email || 'Thành viên', email: u.get(m.userId)?.email ?? null })),
    skipDuplicates: true,
  });
}
export const meOf = (tx: Tx, c: TenantCtx) => tx.employee.findFirst({ where: { memberId: c.memberId, status: 'active' } });
async function requireMe(tx: Tx, c: TenantCtx) {
  await syncMembers(tx, c.tenantId);
  const me = await meOf(tx, c);
  if (!me) throw problems.conflict('NOT_AN_EMPLOYEE', 'Hồ sơ nhân viên của bạn đang ở trạng thái đã nghỉ việc. Liên hệ quản trị viên.');
  return me;
}
export const reportsOf = async (tx: Tx, employeeId: string) => (await tx.employee.findMany({ where: { managerId: employeeId }, select: { id: true } })).map((e) => e.id);
/** Employee ids whose records this member may read; null means everyone (HR managers). */
async function visibleIds(tx: Tx, c: TenantCtx): Promise<string[] | null> {
  if (canManage(c)) return null;
  const me = await meOf(tx, c);
  return me ? [me.id, ...(await reportsOf(tx, me.id))] : [];
}

async function leaveBalance(tx: Tx, e: Employee, year: number) {
  const from = toDate(`${year}-01-01`), to = toDate(`${year}-12-31`);
  const rows = await tx.leaveRequest.findMany({ where: { employeeId: e.id, type: 'annual', status: { in: ['approved', 'pending'] }, startDate: { gte: from, lte: to } } });
  const used = rows.filter((r) => r.status === 'approved').reduce((a, r) => a + num(r.days), 0);
  const pending = rows.filter((r) => r.status === 'pending').reduce((a, r) => a + num(r.days), 0);
  const allowance = num(e.annualLeaveDays);
  return { year, allowance, used, pending, remaining: allowance - used - pending };
}

function dateParam(v: string | undefined, field: string) {
  if (v === undefined) return undefined;
  if (!DATE.test(v) || Number.isNaN(toDate(v).getTime())) throw problems.validation([{ field, code: 'date', message: 'Ngày theo dạng YYYY-MM-DD.' }]);
  return toDate(v);
}
function instant(v: V, k: string) {
  if (!v.has(k)) return undefined;
  const x = v.obj[k];
  if (x === null) return null;
  if (typeof x !== 'string' || Number.isNaN(Date.parse(x))) return v.fail(k, 'datetime', 'Thời điểm theo dạng ISO 8601.');
  return new Date(x);
}

// ---------- attendance, own summary, settings ----------

@Controller('hr')
export class HrController {
  /** Everything the self-service screens need in one call. */
  @Get('me')
  async me(@Req() req: Request, @Query('year') year?: string) {
    const c = await hr(req);
    if (year !== undefined && !/^20\d\d$/.test(year)) throw problems.validation([{ field: 'year', code: 'year', message: 'Năm dạng YYYY.' }]);
    return withTenant(c.tenantId, async (tx) => {
      await syncMembers(tx, c.tenantId);
      const [s, me, n] = await Promise.all([settingsOf(tx, c.tenantId), meOf(tx, c), names(tx)]);
      const today = todayIn(c.timeZone);
      const rec = me ? await tx.attendanceRecord.findUnique({ where: { tenantId_employeeId_workDate: { tenantId: c.tenantId, employeeId: me.id, workDate: toDate(today) } } }) : null;
      return {
        employee: me ? presentEmployee(me, n, true) : null, today, timeZone: c.timeZone, settings: s,
        attendance: rec ? presentAttendance(rec, s, c.timeZone, me!.fullName) : null,
        leave: me ? await leaveBalance(tx, me, Number(year ?? today.slice(0, 4))) : null,
        reports: me ? (await reportsOf(tx, me.id)).length : 0, canManage: canManage(c),
      };
    });
  }

  @Get('settings')
  async settings(@Req() req: Request) {
    const c = await hr(req);
    return withTenant(c.tenantId, (tx) => settingsOf(tx, c.tenantId));
  }

  @Patch('settings')
  async updateSettings(@Req() req: Request, @Body() body: unknown) {
    const c = await hr(req, true);
    const v = new V(body);
    const data: Partial<Settings> = {};
    for (const k of ['workStart', 'workEnd'] as const) if (v.has(k)) { const x = v.str(k, { required: true, max: 5 }); if (x && !HHMM.test(x)) v.fail(k, 'time', 'Giờ theo dạng HH:MM.'); else if (x) data[k] = x; }
    if (v.has('workDays')) {
      const d = v.obj.workDays;
      if (!Array.isArray(d) || !d.length || d.some((x) => !Number.isInteger(x) || x < 1 || x > 7)) v.fail('workDays', 'enum', 'Danh sách thứ trong tuần, 1 (thứ Hai) đến 7 (Chủ nhật).');
      else data.workDays = [...new Set(d as number[])].sort();
    }
    if (v.has('graceMinutes')) { const g = v.obj.graceMinutes; if (!Number.isInteger(g) || (g as number) < 0 || (g as number) > 120) v.fail('graceMinutes', 'range', 'Từ 0 đến 120 phút.'); else data.graceMinutes = g as number; }
    if (!Object.keys(data).length && !v.errors.length) v.fail('', 'empty', 'Không có trường nào để cập nhật.');
    v.done();
    return withTenant(c.tenantId, async (tx) => {
      const before = await settingsOf(tx, c.tenantId);
      const next = { ...before, ...data };
      if (minutesOf(next.workEnd) <= minutesOf(next.workStart)) throw problems.validation([{ field: 'workEnd', code: 'order', message: 'Giờ kết thúc phải sau giờ bắt đầu.' }]);
      const row = await tx.hrSettings.upsert({ where: { tenantId: c.tenantId }, create: { tenantId: c.tenantId, ...data }, update: { ...data, version: { increment: 1 }, updatedAt: new Date() } });
      await audit(tx, { tenantId: c.tenantId, actorUserId: c.userId, action: 'hr.settings_changed', entity: 'hr-settings', entityId: c.tenantId, before, after: pickSettings(row), requestId: c.requestId });
      return pickSettings(row);
    });
  }

  @Get('attendance')
  async attendance(@Req() req: Request, @Query() q: Record<string, string | undefined>) {
    const c = await hr(req);
    const today = todayIn(c.timeZone);
    const from = dateParam(q.from, 'from') ?? toDate(`${today.slice(0, 8)}01`);
    const to = dateParam(q.to, 'to') ?? toDate(today);
    if (to < from || to.getTime() - from.getTime() > 92 * 86_400_000) throw problems.validation([{ field: 'to', code: 'range', message: 'Khoảng ngày tối đa 93 ngày, "đến" không trước "từ".' }]);
    return withTenant(c.tenantId, async (tx) => {
      const ids = await visibleIds(tx, c);
      if (q.employeeId && ids && !ids.includes(q.employeeId)) throw problems.notFound('Nhân viên');
      const where = { workDate: { gte: from, lte: to }, ...(q.employeeId ? { employeeId: q.employeeId } : ids ? { employeeId: { in: ids } } : {}) };
      const [rows, s, n] = await Promise.all([tx.attendanceRecord.findMany({ where, orderBy: [{ workDate: 'desc' }, { employeeId: 'asc' }], take: 5000 }), settingsOf(tx, c.tenantId), names(tx)]);
      return { from: isoDate(from), to: isoDate(to), items: rows.map((r) => presentAttendance(r, s, c.timeZone, n.employees.get(r.employeeId) ?? '')) };
    });
  }

  // This controller is registered after the other /hr controllers so that POST /hr/:ref does not shadow them.
  /** POST /hr/attendance:check-in, /hr/attendance:check-out (self) and POST /hr/attendance (HR manager adds a missing day). */
  @Post(':ref')
  async post(@Req() req: Request, @Param('ref') ref: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const [what, verb] = splitAction(ref);
    if (what !== 'attendance') throw problems.notFound('Thao tác');
    if (verb === 'check-in' || verb === 'check-out') { res.status(200); return this.clock(req, body, verb); }
    if (verb) throw problems.notFound('Thao tác');
    const c = await hr(req, true);
    const v = new V(body);
    const employeeId = v.str('employeeId', { required: true, max: 100 })!;
    const workDate = v.str('workDate', { required: true, max: 10 });
    if (workDate && !DATE.test(workDate)) v.fail('workDate', 'date', 'Ngày theo dạng YYYY-MM-DD.');
    const checkInAt = instant(v, 'checkInAt'), checkOutAt = instant(v, 'checkOutAt');
    const reason = v.str('reason', { required: true, min: 3, max: 500 })?.trim();
    if (!checkInAt && !checkOutAt) v.fail('checkInAt', 'required', 'Nhập giờ vào hoặc giờ ra.');
    if (checkInAt && checkOutAt && checkOutAt < checkInAt) v.fail('checkOutAt', 'order', 'Giờ ra phải sau giờ vào.');
    v.done();
    const out = await withTenant(c.tenantId, async (tx) => {
      const e = await tx.employee.findUnique({ where: { id: employeeId } });
      if (!e) throw problems.notFound('Nhân viên');
      const exists = await tx.attendanceRecord.findUnique({ where: { tenantId_employeeId_workDate: { tenantId: c.tenantId, employeeId, workDate: toDate(workDate!) } } });
      if (exists) throw problems.conflict('ATTENDANCE_EXISTS', 'Ngày này đã có bản ghi chấm công. Hãy sửa bản ghi đó.');
      const row = await tx.attendanceRecord.create({ data: { id: newId('att'), tenantId: c.tenantId, employeeId, workDate: toDate(workDate!), checkInAt: checkInAt ?? null, checkOutAt: checkOutAt ?? null, adjustedById: c.memberId, adjustReason: reason! } });
      const s = await settingsOf(tx, c.tenantId);
      const dto = presentAttendance(row, s, c.timeZone, e.fullName);
      await audit(tx, { tenantId: c.tenantId, actorUserId: c.userId, action: 'hr.attendance_added', entity: 'attendance', entityId: row.id, after: dto, requestId: c.requestId });
      return dto;
    });
    res.status(201);
    return out;
  }

  private async clock(req: Request, body: unknown, verb: 'check-in' | 'check-out') {
    const c = await hr(req);
    const v = new V(body ?? {});
    const note = v.has('note') ? v.str('note', { max: 300, nullable: true })?.trim() || null : undefined;
    v.done();
    const dev = device(req);
    return withTenant(c.tenantId, async (tx) => {
      const me = await requireMe(tx, c);
      const workDate = toDate(todayIn(c.timeZone));
      const key = { tenantId_employeeId_workDate: { tenantId: c.tenantId, employeeId: me.id, workDate } };
      const cur = await tx.attendanceRecord.findUnique({ where: key });
      const now = new Date();
      let row: AttendanceRecord;
      if (verb === 'check-in') {
        if (cur?.checkInAt) throw problems.conflict('ALREADY_CHECKED_IN', 'Hôm nay bạn đã chấm công vào.');
        row = cur
          ? await tx.attendanceRecord.update({ where: { id: cur.id }, data: { checkInAt: now, checkInDevice: dev, ...(note !== undefined ? { note } : {}), version: { increment: 1 }, updatedAt: now } })
          : await tx.attendanceRecord.create({ data: { id: newId('att'), tenantId: c.tenantId, employeeId: me.id, workDate, checkInAt: now, checkInDevice: dev, note: note ?? null } });
      } else {
        if (!cur?.checkInAt) throw problems.conflict('NOT_CHECKED_IN', 'Bạn chưa chấm công vào hôm nay.');
        if (cur.checkOutAt) throw problems.conflict('ALREADY_CHECKED_OUT', 'Hôm nay bạn đã chấm công ra.');
        row = await tx.attendanceRecord.update({ where: { id: cur.id }, data: { checkOutAt: now, checkOutDevice: dev, ...(note !== undefined ? { note } : {}), version: { increment: 1 }, updatedAt: now } });
      }
      const dto = presentAttendance(row, await settingsOf(tx, c.tenantId), c.timeZone, me.fullName);
      await audit(tx, { tenantId: c.tenantId, actorUserId: c.userId, action: verb === 'check-in' ? 'hr.checked_in' : 'hr.checked_out', entity: 'attendance', entityId: row.id, after: { at: now.toISOString(), device: dev }, requestId: c.requestId });
      return dto;
    });
  }

  /** HR manager corrects a day; the reason and who made it are kept on the record and in the audit log. */
  @Patch('attendance/:id')
  async adjust(@Req() req: Request, @Param('id') id: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const c = await hr(req, true);
    const version = ifMatch(req.header('if-match'));
    const v = new V(body);
    const checkInAt = instant(v, 'checkInAt'), checkOutAt = instant(v, 'checkOutAt');
    const reason = v.str('reason', { required: true, min: 3, max: 500 })?.trim();
    if (checkInAt === undefined && checkOutAt === undefined && !v.errors.length) v.fail('', 'empty', 'Nhập giờ vào hoặc giờ ra cần sửa.');
    v.done();
    const dto = await withTenant(c.tenantId, async (tx) => {
      const cur = await tx.attendanceRecord.findUnique({ where: { id } });
      if (!cur) throw problems.notFound('Bản ghi chấm công');
      if (cur.version !== version) throw problems.versionMismatch();
      const inAt = checkInAt === undefined ? cur.checkInAt : checkInAt, outAt = checkOutAt === undefined ? cur.checkOutAt : checkOutAt;
      if (inAt && outAt && outAt < inAt) throw problems.validation([{ field: 'checkOutAt', code: 'order', message: 'Giờ ra phải sau giờ vào.' }]);
      const n = await tx.attendanceRecord.updateMany({ where: { id, version }, data: { checkInAt: inAt, checkOutAt: outAt, adjustedById: c.memberId, adjustReason: reason!, version: { increment: 1 }, updatedAt: new Date() } });
      if (n.count !== 1) throw problems.versionMismatch();
      const s = await settingsOf(tx, c.tenantId);
      const e = await tx.employee.findUnique({ where: { id: cur.employeeId } });
      const row = await tx.attendanceRecord.findUniqueOrThrow({ where: { id } });
      const after = presentAttendance(row, s, c.timeZone, e?.fullName ?? '');
      await audit(tx, { tenantId: c.tenantId, actorUserId: c.userId, action: 'hr.attendance_adjusted', entity: 'attendance', entityId: id, before: presentAttendance(cur, s, c.timeZone, e?.fullName ?? ''), after, requestId: c.requestId });
      return after;
    });
    res.setHeader('ETag', `"${dto.version}"`);
    return dto;
  }
}

// ---------- departments ----------

@Controller('hr/departments')
export class HrDepartmentsController {
  @Get()
  async list(@Req() req: Request) {
    const c = await hr(req);
    return withTenant(c.tenantId, async (tx) => {
      const [ds, counts] = await Promise.all([tx.department.findMany({ orderBy: { name: 'asc' } }), tx.employee.groupBy({ by: ['departmentId'], where: { status: 'active' }, _count: true })]);
      const hc = new Map(counts.map((x) => [x.departmentId, x._count]));
      return { items: ds.map((d) => presentDepartment(d, hc.get(d.id) ?? 0)) };
    });
  }

  @Post()
  async create(@Req() req: Request, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const c = await hr(req, true);
    const v = new V(body);
    const name = v.str('name', { required: true, min: 1, max: 100 })!.trim();
    v.done();
    const dto = await withTenant(c.tenantId, async (tx) => {
      if (await tx.department.findFirst({ where: { name: { equals: name, mode: 'insensitive' }, archived: false } })) throw problems.conflict('DEPARTMENT_EXISTS', 'Đã có phòng ban cùng tên.');
      const d = await tx.department.create({ data: { id: newId('dep'), tenantId: c.tenantId, name } });
      await audit(tx, { tenantId: c.tenantId, actorUserId: c.userId, action: 'hr.department_created', entity: 'department', entityId: d.id, after: { name }, requestId: c.requestId });
      return presentDepartment(d);
    });
    res.status(201);
    return dto;
  }

  @Patch(':id')
  async update(@Req() req: Request, @Param('id') id: string, @Body() body: unknown) {
    const c = await hr(req, true);
    const v = new V(body);
    const data: { name?: string; archived?: boolean } = {};
    if (v.has('name')) data.name = v.str('name', { required: true, min: 1, max: 100 })?.trim();
    if (v.has('archived')) data.archived = v.bool('archived');
    if (!Object.keys(data).length && !v.errors.length) v.fail('', 'empty', 'Không có trường nào để cập nhật.');
    v.done();
    return withTenant(c.tenantId, async (tx) => {
      const cur = await tx.department.findUnique({ where: { id } });
      if (!cur) throw problems.notFound('Phòng ban');
      if (data.archived && (await tx.employee.count({ where: { departmentId: id, status: 'active' } }))) throw problems.conflict('DEPARTMENT_NOT_EMPTY', 'Phòng ban còn nhân viên. Hãy chuyển họ sang phòng ban khác trước.');
      const d = await tx.department.update({ where: { id }, data: { ...data, version: { increment: 1 }, updatedAt: new Date() } });
      await audit(tx, { tenantId: c.tenantId, actorUserId: c.userId, action: 'hr.department_updated', entity: 'department', entityId: id, before: presentDepartment(cur), after: presentDepartment(d), requestId: c.requestId });
      return presentDepartment(d);
    });
  }
}

// ---------- employees ----------

export async function readEmployee(v: V, tx: Tx, c: TenantCtx, selfId: string | null, creating: boolean) {
  const data: Record<string, unknown> = {};
  if (creating || v.has('fullName')) data.fullName = v.str('fullName', { required: true, min: 1, max: 160 })?.trim();
  if (v.has('email')) { const e = v.str('email', { max: 254, nullable: true, email: true }); data.email = e ? e.toLowerCase() : null; }
  if (v.has('phone')) { const p = v.str('phone', { max: 40, nullable: true }); if (p && !PHONE.test(p)) v.fail('phone', 'phone', 'Số điện thoại không hợp lệ.'); data.phone = p || null; }
  if (v.has('jobTitle')) data.jobTitle = v.str('jobTitle', { max: 100, nullable: true })?.trim() || null;
  if (v.has('startDate')) { const s = v.str('startDate', { max: 10, nullable: true }); if (s && !DATE.test(s)) v.fail('startDate', 'date', 'Ngày theo dạng YYYY-MM-DD.'); data.startDate = s ? toDate(s) : null; }
  if (v.has('annualLeaveDays')) { const a = v.obj.annualLeaveDays; if (typeof a !== 'number' || a < 0 || a > 60 || Math.round(a * 2) !== a * 2) v.fail('annualLeaveDays', 'range', 'Từ 0 đến 60 ngày, bước 0,5.'); else data.annualLeaveDays = a; }
  if (!creating && v.has('status')) data.status = v.oneOf('status', ['active', 'left'] as const);
  if (v.has('departmentId')) {
    const d = v.str('departmentId', { max: 100, nullable: true });
    if (d && !(await tx.department.findFirst({ where: { id: d, archived: false } }))) v.fail('departmentId', 'unknown', 'Phòng ban không tồn tại.');
    data.departmentId = d || null;
  }
  if (v.has('managerId')) {
    const m = v.str('managerId', { max: 100, nullable: true });
    if (m) {
      if (m === selfId) v.fail('managerId', 'self', 'Không thể là quản lý của chính mình.');
      else if (!(await tx.employee.findFirst({ where: { id: m, status: 'active' } }))) v.fail('managerId', 'unknown', 'Quản lý không tồn tại.');
      else if (selfId) {
        // No cycles: walking up from the new manager must never reach this employee.
        let up: string | null = m;
        for (let i = 0; up && i < 50; i++) { if (up === selfId) { v.fail('managerId', 'cycle', 'Tạo vòng lặp quản lý.'); break; } up = (await tx.employee.findUnique({ where: { id: up }, select: { managerId: true } }))?.managerId ?? null; }
      }
    }
    data.managerId = m || null;
  }
  if (v.has('memberId')) {
    const mid = v.str('memberId', { max: 100, nullable: true });
    if (mid) {
      const m = await tx.membership.findFirst({ where: { id: mid, tenantId: c.tenantId } });
      if (!m) v.fail('memberId', 'unknown', 'Thành viên không thuộc không gian làm việc này.');
      else if (await tx.employee.findFirst({ where: { memberId: mid, ...(selfId ? { id: { not: selfId } } : {}) } })) v.fail('memberId', 'taken', 'Thành viên này đã gắn với một hồ sơ nhân viên khác.');
    }
    data.memberId = mid || null;
  }
  return data;
}
/** A linked account stays linked (it would otherwise get a second profile on the next sync): mark the person as left instead. */
function keepLink(v: V, cur: Employee, data: Record<string, unknown>) {
  if (cur.memberId && 'memberId' in data && data.memberId !== cur.memberId) v.fail('memberId', 'linked', 'Hồ sơ đã gắn tài khoản thì không đổi tài khoản. Đánh dấu nghỉ việc nếu người này rời công ty.');
}

@Controller('hr/employees')
export class HrEmployeesController {
  @Get()
  async list(@Req() req: Request, @Query() q: Record<string, string | undefined>) {
    const c = await hr(req);
    const status = q.status ?? 'active';
    if (!['active', 'left', 'all'].includes(status)) throw problems.validation([{ field: 'status', code: 'enum', message: 'active, left hoặc all.' }]);
    return withTenant(c.tenantId, async (tx) => {
      await syncMembers(tx, c.tenantId);
      const [rows, n, me] = await Promise.all([tx.employee.findMany({ where: status === 'all' ? {} : { status }, orderBy: { fullName: 'asc' }, take: 2000 }), names(tx), meOf(tx, c)]);
      const full = canManage(c);
      return { items: rows.map((e) => presentEmployee(e, n, full || e.id === me?.id)) };
    });
  }

  @Post()
  async create(@Req() req: Request, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const c = await hr(req, true);
    const v = new V(body);
    const dto = await withTenant(c.tenantId, async (tx) => {
      const data = await readEmployee(v, tx, c, null, true);
      v.done();
      const e = await tx.employee.create({ data: { id: newId('emp'), tenantId: c.tenantId, ...(data as { fullName: string }) } });
      const out = presentEmployee(e, await names(tx), true);
      await audit(tx, { tenantId: c.tenantId, actorUserId: c.userId, action: 'hr.employee_created', entity: 'employee', entityId: e.id, after: out, requestId: c.requestId });
      return out;
    });
    res.status(201); res.setHeader('ETag', `"${dto.version}"`);
    return dto;
  }

  @Patch(':id')
  async update(@Req() req: Request, @Param('id') id: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const c = await hr(req, true);
    const version = ifMatch(req.header('if-match'));
    const v = new V(body);
    const dto = await withTenant(c.tenantId, async (tx) => {
      const cur = await tx.employee.findUnique({ where: { id } });
      if (!cur) throw problems.notFound('Nhân viên');
      const data = await readEmployee(v, tx, c, id, false);
      keepLink(v, cur, data);
      if (!Object.keys(data).length && !v.errors.length) v.fail('', 'empty', 'Không có trường nào để cập nhật.');
      v.done();
      if (cur.version !== version) throw problems.versionMismatch();
      const n = await tx.employee.updateMany({ where: { id, version }, data: { ...data, version: { increment: 1 }, updatedAt: new Date() } });
      if (n.count !== 1) throw problems.versionMismatch();
      const nm = await names(tx);
      const row = await tx.employee.findUniqueOrThrow({ where: { id } });
      const after = presentEmployee(row, nm, true);
      await audit(tx, { tenantId: c.tenantId, actorUserId: c.userId, action: data.status === 'left' && cur.status !== 'left' ? 'hr.employee_left' : 'hr.employee_updated', entity: 'employee', entityId: id, before: presentEmployee(cur, nm, true), after, requestId: c.requestId });
      return after;
    });
    res.setHeader('ETag', `"${dto.version}"`);
    return dto;
  }
}

// ---------- leave ----------

const dmy = (d: string) => d.split('-').reverse().join('/');
const leaveSpan = (l: { startDate: string; endDate: string; days: number }) =>
  `${l.startDate === l.endDate ? `ngày ${dmy(l.startDate)}` : `từ ${dmy(l.startDate)} đến ${dmy(l.endDate)}`} (${l.days} ngày)`;

@Controller('hr/leave-requests')

export class HrLeaveController {
  /** scope=mine (default), team (direct reports; everyone for HR managers), or all (HR managers). */
  @Get()
  async list(@Req() req: Request, @Query() q: Record<string, string | undefined>) {
    const c = await hr(req);
    const scope = q.scope ?? 'mine';
    if (!['mine', 'team', 'all'].includes(scope)) throw problems.validation([{ field: 'scope', code: 'enum', message: 'mine, team hoặc all.' }]);
    if (q.status && !['pending', 'approved', 'rejected', 'cancelled'].includes(q.status)) throw problems.validation([{ field: 'status', code: 'enum', message: 'pending, approved, rejected hoặc cancelled.' }]);
    if (scope === 'all' && !canManage(c)) throw problems.forbidden();
    return withTenant(c.tenantId, async (tx) => {
      const me = await meOf(tx, c);
      const ids: string[] | null = scope === 'mine' ? (me ? [me.id] : [])
        : scope === 'all' ? null
        : canManage(c) ? (await tx.employee.findMany({ where: me ? { id: { not: me.id } } : {}, select: { id: true } })).map((e) => e.id)
        : me ? await reportsOf(tx, me.id) : [];
      const rows = await tx.leaveRequest.findMany({ where: { ...(ids ? { employeeId: { in: ids } } : {}), ...(q.status ? { status: q.status } : {}) }, orderBy: [{ createdAt: 'desc' }], take: 500 });
      const n = await names(tx);
      return { items: rows.map((l) => presentLeave(l, n)) };
    });
  }

  @Post()
  async create(@Req() req: Request, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const c = await hr(req);
    const v = new V(body);
    const type = v.oneOf('type', LEAVE_TYPES);
    const sd = v.str('startDate', { required: true, max: 10 }), ed = v.str('endDate', { required: true, max: 10 });
    for (const [k, x] of [['startDate', sd], ['endDate', ed]] as const) if (x && !DATE.test(x)) v.fail(k, 'date', 'Ngày theo dạng YYYY-MM-DD.');
    const halfDay = v.has('halfDay') ? v.bool('halfDay') : false;
    const reason = v.has('reason') ? v.str('reason', { max: 500, nullable: true })?.trim() || null : null;
    v.done();
    const start = toDate(sd!), end = toDate(ed!);
    if (end < start) throw problems.validation([{ field: 'endDate', code: 'order', message: 'Ngày kết thúc không trước ngày bắt đầu.' }]);
    if (halfDay && sd !== ed) throw problems.validation([{ field: 'halfDay', code: 'single_day', message: 'Nghỉ nửa ngày chỉ áp dụng cho một ngày.' }]);
    if (end.getTime() - start.getTime() > 60 * 86_400_000) throw problems.validation([{ field: 'endDate', code: 'range', message: 'Mỗi đơn tối đa 61 ngày.' }]);
    let mail: string[] = [];
    const dto = await withTenant(c.tenantId, async (tx) => {
      const me = await requireMe(tx, c);
      const s = await settingsOf(tx, c.tenantId);
      const wd = workingDays(start, end, s.workDays, await holidaysIn(tx, start, end));
      if (!wd) throw problems.validation([{ field: 'startDate', code: 'no_working_day', message: 'Khoảng ngày này không có ngày làm việc (cuối tuần hoặc ngày lễ).' }]);
      const days = halfDay ? 0.5 : wd;
      const overlap = await tx.leaveRequest.findFirst({ where: { employeeId: me.id, status: { in: ['pending', 'approved'] }, startDate: { lte: end }, endDate: { gte: start } } });
      if (overlap) throw problems.conflict('LEAVE_OVERLAP', 'Bạn đã có đơn nghỉ trùng ngày.');
      if (type === 'annual') {
        const b = await leaveBalance(tx, me, start.getUTCFullYear());
        if (days > b.remaining) throw problems.validation([{ field: 'endDate', code: 'balance', message: `Vượt số ngày phép năm còn lại (${b.remaining} ngày).` }]);
      }
      const l = await tx.leaveRequest.create({ data: { id: newId('lv'), tenantId: c.tenantId, employeeId: me.id, type: type!, startDate: start, endDate: end, halfDay: !!halfDay, days, reason } });
      const out = presentLeave(l, await names(tx));
      await audit(tx, { tenantId: c.tenantId, actorUserId: c.userId, action: 'hr.leave_requested', entity: 'leave-request', entityId: l.id, after: out, requestId: c.requestId });
      // Email whoever decides: the line manager, or the HR managers when there is none.
      const boss = me.managerId ? await tx.employee.findFirst({ where: { id: me.managerId, status: 'active' } }) : null;
      const deciders = boss?.memberId ? [boss.memberId] : await membersWith(tx, c.tenantId, 'hr:manage');
      mail = await mailMembers(tx, c, appOrigin(req), { memberIds: deciders, path: '/app/approvals', entityType: 'leave-request', entityId: l.id,
        subject: `Đơn nghỉ cần duyệt: ${me.fullName}`, line: `${me.fullName} đã gửi đơn nghỉ ${leaveSpan(out)}.` });
      return out;
    });
    await deliverAll(c.tenantId, mail);
    res.status(201);
    return dto;
  }

  /** POST /hr/leave-requests/{id}:approve | :reject (manager or HR manager, never one's own) | :cancel (the requester, while pending). */
  @Post(':ref')
  @HttpCode(200)
  async act(@Req() req: Request, @Param('ref') ref: string, @Body() body: unknown) {
    const [id, verb] = splitAction(ref);
    if (!['approve', 'reject', 'cancel'].includes(verb)) throw problems.notFound('Thao tác');
    const c = await hr(req);
    const v = new V(body ?? {});
    const note = v.has('note') ? v.str('note', { max: 500, nullable: true })?.trim() || null : null;
    if (verb === 'reject' && !note) v.fail('note', 'required', 'Nhập lý do từ chối.');
    v.done();
    let mail: string[] = [];
    const dto = await withTenant(c.tenantId, async (tx) => {
      const l = await tx.leaveRequest.findUnique({ where: { id } });
      const me = await meOf(tx, c);
      const ids = await visibleIds(tx, c);
      if (!l || (ids && !ids.includes(l.employeeId))) throw problems.notFound('Đơn nghỉ');
      if (l.status !== 'pending') throw problems.conflict('LEAVE_NOT_PENDING', 'Đơn này đã được xử lý.');
      const own = me?.id === l.employeeId;
      if (verb === 'cancel' && !own) throw problems.forbidden('Chỉ người gửi đơn mới huỷ được.');
      if (verb !== 'cancel') {
        if (own) throw problems.forbidden('Không tự duyệt đơn nghỉ của mình.');
        const emp = await tx.employee.findUnique({ where: { id: l.employeeId } });
        if (!canManage(c) && emp?.managerId !== me?.id) throw problems.forbidden();
      }
      const status = verb === 'approve' ? 'approved' : verb === 'reject' ? 'rejected' : 'cancelled';
      const n = await tx.leaveRequest.updateMany({ where: { id, status: 'pending' }, data: { status, decidedById: me?.id ?? null, decidedAt: new Date(), decisionNote: note, version: { increment: 1 }, updatedAt: new Date() } });
      if (n.count !== 1) throw problems.conflict('LEAVE_NOT_PENDING', 'Đơn này đã được xử lý.');
      const nm = await names(tx);
      const after = presentLeave(await tx.leaveRequest.findUniqueOrThrow({ where: { id } }), nm);
      await audit(tx, { tenantId: c.tenantId, actorUserId: c.userId, action: `hr.leave_${status}`, entity: 'leave-request', entityId: id, before: presentLeave(l, nm), after, requestId: c.requestId });
      if (status !== 'cancelled') {
        const emp = await tx.employee.findUnique({ where: { id: l.employeeId } });
        const who = me?.fullName ?? 'Quản trị viên';
        if (emp?.memberId) mail = await mailMembers(tx, c, appOrigin(req), { memberIds: [emp.memberId], path: '/app/hr/leave', entityType: 'leave-request', entityId: id,
          subject: status === 'approved' ? 'Đơn nghỉ đã được duyệt' : 'Đơn nghỉ bị từ chối', line: `${who} đã ${status === 'approved' ? 'duyệt' : 'từ chối'} đơn nghỉ ${leaveSpan(after)} của bạn.` });
      }
      return after;
    });
    await deliverAll(c.tenantId, mail);
    return dto;
  }
}

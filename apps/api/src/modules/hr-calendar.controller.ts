/**
 * Public holidays and the team leave calendar (phân hệ hrm).
 * - Holidays: everyone in HR reads them; HR managers add or remove them. Leave requests do not count them as working days.
 *   A preset adds Vietnam's fixed-date public holidays for a year (lunar-calendar holidays such as Tết and Giỗ Tổ
 *   change every year and are added by hand) — a convenience, not legal advice.
 * - Calendar: pending and approved leave overlapping a month. HR managers see everyone; a line manager sees their
 *   reports; everyone sees colleagues in their own department. Leave type is shown only to the person, their
 *   manager and HR managers; reasons are never shown here.
 */
import { Body, Controller, Delete, Get, HttpCode, Param, Post, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { audit } from '../platform/audit.js';
import { withTenant } from '../platform/db.js';
import { newId } from '../platform/ids.js';
import { problems } from '../platform/problem.js';
import { V } from '../platform/validate.js';
import { canManage, hr, meOf, reportsOf, syncMembers } from './hrm.controller.js';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;
const toDate = (s: string) => new Date(`${s}T00:00:00.000Z`);
const iso = (d: Date) => d.toISOString().slice(0, 10);
/** Fixed-date public holidays in Vietnam (Bộ luật Lao động 2019, Điều 112). */
export const VN_FIXED = [['01-01', 'Tết Dương lịch'], ['04-30', 'Ngày Chiến thắng'], ['05-01', 'Quốc tế Lao động'], ['09-02', 'Quốc khánh']] as const;
const present = (h: { id: string; date: Date; name: string }) => ({ id: h.id, date: iso(h.date), name: h.name });

@Controller('hr/holidays')
export class HrHolidaysController {
  @Get()
  async list(@Req() req: Request, @Query() q: Record<string, string | undefined>) {
    const c = await hr(req);
    const year = q.year ? Number(q.year) : new Date().getUTCFullYear();
    if (!Number.isInteger(year) || year < 2000 || year > 2100) throw problems.validation([{ field: 'year', code: 'range', message: 'Năm từ 2000 đến 2100.' }]);
    return withTenant(c.tenantId, async (tx) => ({
      items: (await tx.holiday.findMany({ where: { date: { gte: toDate(`${year}-01-01`), lte: toDate(`${year}-12-31`) } }, orderBy: { date: 'asc' } })).map(present),
    }));
  }

  @Post()
  async create(@Req() req: Request, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const c = await hr(req, true);
    const v = new V(body);
    const date = v.str('date', { required: true, max: 10 });
    if (date && (!DATE.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`)) || iso(toDate(date)) !== date)) v.fail('date', 'date', 'Ngày theo dạng YYYY-MM-DD.');
    const name = v.str('name', { required: true, min: 1, max: 100 });
    v.done();
    const dto = await withTenant(c.tenantId, async (tx) => {
      if (await tx.holiday.findFirst({ where: { date: toDate(date!) } })) throw problems.conflict('HOLIDAY_EXISTS', 'Ngày này đã là ngày lễ.');
      const h = await tx.holiday.create({ data: { id: newId('hol'), tenantId: c.tenantId, date: toDate(date!), name: name! } });
      await audit(tx, { tenantId: c.tenantId, actorUserId: c.userId, action: 'hr.holiday_added', entity: 'holiday', entityId: h.id, after: present(h), requestId: c.requestId });
      return present(h);
    });
    res.status(201);
    return dto;
  }

  /** Adds the fixed-date national holidays of a year that are not there yet. */
  @Post(':year/preset')
  @HttpCode(200)
  async preset(@Req() req: Request, @Param('year') y: string) {
    const c = await hr(req, true);
    const year = Number(y);
    if (!Number.isInteger(year) || year < 2000 || year > 2100) throw problems.validation([{ field: 'year', code: 'range', message: 'Năm từ 2000 đến 2100.' }]);
    return withTenant(c.tenantId, async (tx) => {
      const have = new Set((await tx.holiday.findMany({ where: { date: { gte: toDate(`${year}-01-01`), lte: toDate(`${year}-12-31`) } } })).map((h) => iso(h.date)));
      const add = VN_FIXED.map(([md, name]) => ({ date: `${year}-${md}`, name })).filter((x) => !have.has(x.date));
      for (const x of add) {
        const h = await tx.holiday.create({ data: { id: newId('hol'), tenantId: c.tenantId, date: toDate(x.date), name: x.name } });
        await audit(tx, { tenantId: c.tenantId, actorUserId: c.userId, action: 'hr.holiday_added', entity: 'holiday', entityId: h.id, after: { ...present(h), source: 'preset' }, requestId: c.requestId });
      }
      return { added: add.length, items: (await tx.holiday.findMany({ where: { date: { gte: toDate(`${year}-01-01`), lte: toDate(`${year}-12-31`) } }, orderBy: { date: 'asc' } })).map(present) };
    });
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@Req() req: Request, @Param('id') id: string) {
    const c = await hr(req, true);
    await withTenant(c.tenantId, async (tx) => {
      const h = await tx.holiday.findUnique({ where: { id } });
      if (!h) throw problems.notFound('Ngày lễ');
      await tx.holiday.delete({ where: { id } });
      await audit(tx, { tenantId: c.tenantId, actorUserId: c.userId, action: 'hr.holiday_removed', entity: 'holiday', entityId: id, before: present(h), requestId: c.requestId });
    });
  }
}

@Controller('hr/calendar')
export class HrCalendarController {
  @Get()
  async month(@Req() req: Request, @Query() q: Record<string, string | undefined>) {
    const c = await hr(req);
    const m = MONTH.exec(q.month ?? '');
    if (!m) throw problems.validation([{ field: 'month', code: 'pattern', message: 'Tháng theo dạng YYYY-MM.' }]);
    const start = toDate(`${m[1]}-${m[2]}-01`);
    const end = new Date(Date.UTC(Number(m[1]), Number(m[2]), 0));
    return withTenant(c.tenantId, async (tx) => {
      await syncMembers(tx, c.tenantId);
      const me = await meOf(tx, c);
      const manage = canManage(c);
      const reports = me ? new Set(await reportsOf(tx, me.id)) : new Set<string>();
      const people = await tx.employee.findMany({ where: { status: 'active' }, select: { id: true, fullName: true, departmentId: true } });
      const visible = people.filter((p) => manage || p.id === me?.id || reports.has(p.id) || (!!me?.departmentId && p.departmentId === me.departmentId));
      const ids = visible.map((p) => p.id);
      const [leave, holidays, deps] = await Promise.all([
        ids.length ? tx.leaveRequest.findMany({ where: { employeeId: { in: ids }, status: { in: ['pending', 'approved'] }, startDate: { lte: end }, endDate: { gte: start } }, orderBy: { startDate: 'asc' } }) : [],
        tx.holiday.findMany({ where: { date: { gte: start, lte: end } }, orderBy: { date: 'asc' } }),
        tx.department.findMany({ select: { id: true, name: true } }),
      ]);
      const dn = new Map(deps.map((d) => [d.id, d.name]));
      const pn = new Map(visible.map((p) => [p.id, p]));
      return {
        month: `${m[1]}-${m[2]}`, start: iso(start), end: iso(end),
        holidays: holidays.map(present),
        people: visible.map((p) => ({ id: p.id, name: p.fullName, department: p.departmentId ? dn.get(p.departmentId) ?? null : null })).sort((a, b) => a.name.localeCompare(b.name, 'vi')),
        items: leave.map((l) => {
          const detail = manage || l.employeeId === me?.id || reports.has(l.employeeId);
          return { id: l.id, employeeId: l.employeeId, employeeName: pn.get(l.employeeId)?.fullName ?? '', startDate: iso(l.startDate), endDate: iso(l.endDate),
            halfDay: l.halfDay, status: l.status, type: detail ? l.type : null };
        }),
      };
    });
  }
}

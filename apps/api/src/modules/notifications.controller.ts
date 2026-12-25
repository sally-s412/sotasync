/**
 * Notification bell. Two parts, both computed for the signed-in member on each call (nothing is copied):
 * - `groups`: work waiting on them, split into overdue / today / later (approvals by the quotation's validity or the
 *   leave start date) — quotations to approve, leave to decide,
 *   their planned activities, tickets assigned to them;
 * - `feed`: what other people changed on their records in the last 30 days (their quotations, leads, activities,
 *   tickets, leave requests), from the audit log. `unread` counts feed items newer than the last time they opened it.
 * Each part only covers modules that are on and records the member may see.
 */
import { Body, Controller, Get, HttpCode, Patch, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { requireTenant, type TenantCtx } from '../platform/auth.js';
import { withTenant, type Tx } from '../platform/db.js';
import { mailConfig } from '../platform/mailer.js';
import { todayIn } from '../platform/present.js';
import { V } from '../platform/validate.js';
import { canSee, COMMENT_TYPES, targets, type CommentType } from './comments.controller.js';

type Bucket = 'late' | 'today' | 'future';
type Group = { key: string; label: string; link: string; late: number; today: number; future: number };
const ACTIVE_TICKET = ['open', 'in_progress', 'waiting_customer'];

/** Calendar day of an instant (or a DATE column) in the workspace time zone, compared with today. */
function bucketOf(d: Date, today: string, timeZone: string, dateOnly = false): Bucket {
  const day = dateOnly ? d.toISOString().slice(0, 10) : todayIn(timeZone, d);
  return day < today ? 'late' : day === today ? 'today' : 'future';
}
function group(key: string, label: string, link: string, dates: Date[], today: string, tz: string, dateOnly = false): Group {
  const g: Group = { key, label, link, late: 0, today: 0, future: 0 };
  for (const d of dates) g[bucketOf(d, today, tz, dateOnly)]++;
  return g;
}

const VERB: Record<string, string> = {
  'quotation.approve': 'đã duyệt báo giá', 'quotation.request_changes': 'yêu cầu sửa báo giá', 'quotation.verify_response': 'đã xác minh phản hồi của khách cho báo giá',
  'quotation.create_order': 'đã tạo đơn bán từ báo giá', 'quotation.update': 'đã sửa báo giá', 'quotation.submit': 'đã gửi duyệt báo giá', 'quotation.mark_sent': 'đã ghi nhận gửi khách báo giá',
  'quotation.record_response': 'đã ghi nhận phản hồi của khách cho báo giá', 'quotation.record_contract': 'đã ghi nhận hợp đồng cho báo giá', 'quotation.expire': 'Báo giá đã hết hạn:',
  'hr.leave_approved': 'đã duyệt đơn nghỉ', 'hr.leave_rejected': 'đã từ chối đơn nghỉ', 'hr.leave_cancelled': 'đã huỷ đơn nghỉ',
  'ticket.assign': 'đã giao cho bạn yêu cầu', 'ticket.reply': 'đã trả lời yêu cầu', 'ticket.note': 'đã ghi chú vào yêu cầu', 'ticket.reprioritize': 'đã đổi mức ưu tiên yêu cầu',
  'ticket.resolved': 'đã giải quyết yêu cầu', 'ticket.closed': 'đã đóng yêu cầu', 'ticket.open': 'đã mở lại yêu cầu', 'ticket.in_progress': 'đang xử lý yêu cầu', 'ticket.waiting_customer': 'đang chờ khách cho yêu cầu',
  'lead.created': 'đã giao cho bạn lead', 'activity.created': 'đã giao cho bạn hoạt động',
  'comment.created': 'đã bình luận ở', 'comment.mention': 'đã nhắc đến bạn ở', 'comment.deleted': 'đã xoá một bình luận ở',
  'opportunity.updated': 'đã sửa cơ hội', 'customer.updated': 'đã sửa khách hàng',
};
const verbOf = (action: string) => VERB[action] ?? 'đã cập nhật';

async function sources(tx: Tx, c: TenantCtx) {
  const m = c.modules;
  const me = m.includes('hrm') ? await tx.employee.findFirst({ where: { memberId: c.memberId } }) : null;
  const [qs, leads, acts, tickets, leaves, custs, opps] = await Promise.all([
    m.includes('sales') ? tx.quotation.findMany({ where: { ownerId: c.memberId }, select: { id: true, number: true, title: true } }) : [],
    m.includes('crm') ? tx.lead.findMany({ where: { ownerId: c.memberId }, select: { id: true, companyName: true } }) : [],
    m.includes('crm') ? tx.activity.findMany({ where: { ownerId: c.memberId }, select: { id: true, subject: true } }) : [],
    m.includes('care') ? tx.ticket.findMany({ where: { assigneeId: c.memberId }, select: { id: true, number: true, subject: true } }) : [],
    me ? tx.leaveRequest.findMany({ where: { employeeId: me.id }, select: { id: true, startDate: true } }) : [],
    m.includes('crm') ? tx.customer.findMany({ where: { ownerId: c.memberId }, select: { id: true, name: true } }) : [],
    m.includes('crm') ? tx.opportunity.findMany({ where: { ownerId: c.memberId }, select: { id: true, title: true } }) : [],
  ]);
  const map = new Map<string, { title: string; link: string }>();
  for (const q of qs) map.set(q.id, { title: `${q.number} · ${q.title}`, link: `/app/sales/quotations/${q.id}` });
  for (const l of leads) map.set(l.id, { title: l.companyName, link: `/app/crm/leads/${l.id}` });
  for (const a of acts) map.set(a.id, { title: a.subject, link: '/app/crm/activities' });
  for (const t of tickets) map.set(t.id, { title: `${t.number} · ${t.subject}`, link: `/app/care/tickets/${t.id}` });
  for (const x of custs) map.set(x.id, { title: x.name, link: `/app/crm/customers/${x.id}` });
  for (const o of opps) map.set(o.id, { title: o.title, link: `/app/crm/opportunities/${o.id}` });
  for (const l of leaves) map.set(l.id, { title: `từ ${l.startDate.toISOString().slice(0, 10).split('-').reverse().join('/')}`, link: '/app/hr/leave' });
  return { map, me };
}

@Controller('notifications')
export class NotificationsController {
  @Get()
  async list(@Req() req: Request) {
    const c = await requireTenant(req);
    const today = todayIn(c.timeZone);
    const can = (p: string) => c.permissions.includes(p);
    return withTenant(c.tenantId, async (tx) => {
      const t = await tx.tenant.findUniqueOrThrow({ where: { id: c.tenantId } });
      const { map, me } = await sources(tx, c);
      const groups: Group[] = [];
      if (c.modules.includes('sales') && can('quotation:approve')) {
        const qs = await tx.quotation.findMany({ where: { status: 'pending_approval', ...(t.allowSelfApproval ? {} : { NOT: [{ ownerId: c.memberId }, { createdById: c.memberId }] }) }, select: { validUntil: true } });
        groups.push(group('quotations', 'Duyệt báo giá', '/app/approvals', qs.map((q) => q.validUntil), today, c.timeZone, true));
      }
      if (c.modules.includes('hrm') && me) {
        const manage = can('hr:manage');
        const reports = manage ? null : (await tx.employee.findMany({ where: { managerId: me.id }, select: { id: true } })).map((e) => e.id);
        if (manage || reports!.length) {
          const ls = await tx.leaveRequest.findMany({ where: { status: 'pending', employeeId: reports ? { in: reports } : { not: me.id } }, select: { startDate: true } });
          groups.push(group('leave', 'Duyệt nghỉ phép', '/app/approvals', ls.map((l) => l.startDate), today, c.timeZone, true));
        }
      }
      if (c.modules.includes('crm')) {
        const as = await tx.activity.findMany({ where: { ownerId: c.memberId, status: 'planned' }, select: { dueAt: true } });
        groups.push(group('activities', 'Hoạt động của tôi', '/app/crm/activities', as.map((a) => a.dueAt), today, c.timeZone));
      }
      if (c.modules.includes('care')) {
        const ts = await tx.ticket.findMany({ where: { assigneeId: c.memberId, status: { in: ACTIVE_TICKET } }, select: { resolutionDue: true } });
        groups.push(group('tickets', 'Yêu cầu hỗ trợ của tôi', '/app/care/tickets', ts.map((x) => x.resolutionDue), today, c.timeZone));
      }
      const since = new Date(Date.now() - 30 * 86_400_000);
      const ids = [...map.keys()];
      const owned = ids.length ? await tx.auditEvent.findMany({
        where: { entityId: { in: ids }, at: { gte: since }, OR: [{ actorUserId: null }, { actorUserId: { not: c.userId } }] },
        orderBy: { at: 'desc' }, take: 30,
      }) : [];
      // Mentions of this member in comments on records they may see, wherever the record is.
      const mentioned = (await tx.auditEvent.findMany({
        where: { action: 'comment.created', at: { gte: since }, actorUserId: { not: c.userId }, entity: { in: COMMENT_TYPES.filter((t) => canSee(c, t)) }, after: { path: ['mentions'], array_contains: [c.memberId] } },
        orderBy: { at: 'desc' }, take: 30,
      }));
      for (const t of COMMENT_TYPES) {
        const need = mentioned.filter((e) => e.entity === t && !map.has(e.entityId)).map((e) => e.entityId);
        for (const [id, x] of await targets(tx, t as CommentType, [...new Set(need)])) map.set(id, { title: x.title, link: x.link });
      }
      const mentionIds = new Set(mentioned.map((e) => e.id));
      const events = [...new Map([...owned, ...mentioned].map((e) => [e.id, e])).values()].filter((e) => map.has(e.entityId)).sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, 30);
      const actors = await tx.user.findMany({ where: { id: { in: [...new Set(events.map((e) => e.actorUserId).filter((x): x is string => !!x))] } }, select: { id: true, displayName: true } });
      const an = new Map(actors.map((a) => [a.id, a.displayName]));
      const st = await tx.notificationState.findUnique({ where: { tenantId_memberId: { tenantId: c.tenantId, memberId: c.memberId } } });
      const seenAt = st?.seenAt ?? new Date(0);
      const feed = events.map((e) => ({
        id: e.id, at: e.at.toISOString(), actor: e.actorUserId ? an.get(e.actorUserId) ?? '' : 'Hệ thống', action: mentionIds.has(e.id) ? 'comment.mention' : e.action,
        verb: verbOf(mentionIds.has(e.id) ? 'comment.mention' : e.action),
        title: map.get(e.entityId)!.title, link: map.get(e.entityId)!.link, unread: e.at > seenAt,
      }));
      // Approvals are waiting on this member now, whatever their dates; own work counts once it is due.
      const pending = groups.reduce((n, g) => n + g.late + g.today + (g.link === '/app/approvals' ? g.future : 0), 0);
      return { groups, feed, unread: feed.filter((f) => f.unread).length, pending, seenAt: st?.seenAt.toISOString() ?? null,
        email: { enabled: st?.emailEnabled ?? true, configured: mailConfig().configured } };
    });
  }

  /** The member's own choice: email notifications on or off (on by default). */
  @Patch('settings')
  async settings(@Req() req: Request, @Body() body: unknown) {
    const c = await requireTenant(req);
    const v = new V(body ?? {}); const email = v.bool('email'); v.done();
    const row = await withTenant(c.tenantId, (tx) => tx.notificationState.upsert({
      where: { tenantId_memberId: { tenantId: c.tenantId, memberId: c.memberId } },
      create: { tenantId: c.tenantId, memberId: c.memberId, seenAt: new Date(0), emailEnabled: email! }, update: { emailEnabled: email! },
    }));
    return { email: { enabled: row.emailEnabled, configured: mailConfig().configured } };
  }

  @Post('seen')
  @HttpCode(200)
  async seen(@Req() req: Request) {
    const c = await requireTenant(req);
    const now = new Date();
    await withTenant(c.tenantId, (tx) => tx.notificationState.upsert({
      where: { tenantId_memberId: { tenantId: c.tenantId, memberId: c.memberId } },
      create: { tenantId: c.tenantId, memberId: c.memberId, seenAt: now }, update: { seenAt: now },
    }));
    return { seenAt: now.toISOString() };
  }
}

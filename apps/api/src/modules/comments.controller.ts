/**
 * Comments with @mentions on quotations, customers, opportunities and tickets.
 * Reading or writing needs read access to the record (its module on + its read permission). Mentioned members are
 * told in the bell and by email (item + link only, never the comment text); the record's owner sees the comment in
 * the bell feed through the audit log. Only the author can withdraw a comment; it is kept as "đã xoá", never removed.
 */
import { Body, Controller, Delete, Get, HttpCode, Param, Post, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { audit } from '../platform/audit.js';
import { requireTenant, type TenantCtx } from '../platform/auth.js';
import { withTenant, type Tx } from '../platform/db.js';
import { newId } from '../platform/ids.js';
import { deliverAll, mailMembers } from '../platform/notify-email.js';
import { problems } from '../platform/problem.js';
import { permissionsOf } from '../platform/rbac.js';
import { V } from '../platform/validate.js';
import { appOrigin } from './sso.controller.js';

export const COMMENT_TYPES = ['quotation', 'customer', 'opportunity', 'ticket'] as const;
export type CommentType = (typeof COMMENT_TYPES)[number];
type Target = { title: string; link: string; noun: string };

export const COMMENT_ACCESS: Record<CommentType, { permission: string; module: string }> = {
  quotation: { permission: 'quotation:read', module: 'sales' },
  customer: { permission: 'customer:read', module: 'crm' },
  opportunity: { permission: 'opportunity:read', module: 'crm' },
  ticket: { permission: 'ticket:read', module: 'care' },
};
export const canSee = (c: TenantCtx, t: CommentType) => c.modules.includes(COMMENT_ACCESS[t].module) && c.permissions.includes(COMMENT_ACCESS[t].permission);

/** Titles and links of records, by type (only ids the caller passes; RLS keeps it inside the workspace). */
export async function targets(tx: Tx, type: CommentType, ids: string[]): Promise<Map<string, Target>> {
  const out = new Map<string, Target>();
  if (!ids.length) return out;
  if (type === 'quotation') for (const q of await tx.quotation.findMany({ where: { id: { in: ids } }, select: { id: true, number: true, title: true } })) out.set(q.id, { title: `${q.number} · ${q.title}`, link: `/app/sales/quotations/${q.id}`, noun: 'báo giá' });
  if (type === 'customer') for (const x of await tx.customer.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })) out.set(x.id, { title: x.name, link: `/app/crm/customers/${x.id}`, noun: 'khách hàng' });
  if (type === 'opportunity') for (const o of await tx.opportunity.findMany({ where: { id: { in: ids } }, select: { id: true, title: true } })) out.set(o.id, { title: o.title, link: `/app/crm/opportunities/${o.id}`, noun: 'cơ hội' });
  if (type === 'ticket') for (const t of await tx.ticket.findMany({ where: { id: { in: ids } }, select: { id: true, number: true, subject: true } })) out.set(t.id, { title: `${t.number} · ${t.subject}`, link: `/app/care/tickets/${t.id}`, noun: 'yêu cầu hỗ trợ' });
  return out;
}

async function people(tx: Tx, tenantId: string, ids?: string[]) {
  const ms = await tx.membership.findMany({ where: { tenantId, ...(ids ? { id: { in: ids } } : { active: true }) } });
  const us = ms.length ? await tx.user.findMany({ where: { id: { in: ms.map((m) => m.userId) } }, select: { id: true, displayName: true, email: true } }) : [];
  const u = new Map(us.map((x) => [x.id, x]));
  return ms.map((m) => ({ id: m.id, displayName: u.get(m.userId)?.displayName || u.get(m.userId)?.email || '', active: m.active, role: m.role }));
}

function readTarget(c: TenantCtx, type: unknown, id: unknown) {
  if (typeof type !== 'string' || !COMMENT_TYPES.includes(type as CommentType)) throw problems.validation([{ field: 'entityType', code: 'enum', message: `Giá trị hợp lệ: ${COMMENT_TYPES.join(', ')}.` }]);
  if (typeof id !== 'string' || !id || id.length > 100) throw problems.validation([{ field: 'entityId', code: 'required', message: 'Bắt buộc nhập.' }]);
  if (!canSee(c, type as CommentType)) throw problems.forbidden();
  return { type: type as CommentType, id };
}

@Controller('comments')
export class CommentsController {
  @Get('people')
  async mentionable(@Req() req: Request) {
    const c = await requireTenant(req);
    return withTenant(c.tenantId, async (tx) => ({ items: (await people(tx, c.tenantId)).map(({ id, displayName }) => ({ id, displayName })).sort((a, b) => a.displayName.localeCompare(b.displayName, 'vi')) }));
  }

  @Get()
  async list(@Req() req: Request, @Query() q: Record<string, string | undefined>) {
    const c = await requireTenant(req);
    const t = readTarget(c, q.entityType, q.entityId);
    return withTenant(c.tenantId, async (tx) => {
      if (!(await targets(tx, t.type, [t.id])).size) throw problems.notFound('Bản ghi');
      const rows = await tx.comment.findMany({ where: { entityType: t.type, entityId: t.id }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], take: 500 });
      const ppl = new Map((await people(tx, c.tenantId, [...new Set(rows.flatMap((r) => [r.authorId, ...r.mentions]))])).map((p) => [p.id, p]));
      const ref = (id: string) => ({ id, displayName: ppl.get(id)?.displayName ?? '' });
      return { items: rows.map((r) => ({ id: r.id, body: r.deletedAt ? null : r.body, deleted: !!r.deletedAt, author: ref(r.authorId), mentions: r.deletedAt ? [] : r.mentions.map(ref),
        createdAt: r.createdAt.toISOString(), mine: r.authorId === c.memberId })) };
    });
  }

  @Post()
  async create(@Req() req: Request, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const c = await requireTenant(req);
    const v = new V(body);
    const t = readTarget(c, v.obj.entityType, v.obj.entityId);
    const text = v.str('body', { required: true, min: 1, max: 4000 });
    const raw = v.obj.mentions;
    if (raw !== undefined && (!Array.isArray(raw) || raw.length > 20 || raw.some((x) => typeof x !== 'string'))) v.fail('mentions', 'type', 'Tối đa 20 người, mỗi phần tử là id thành viên.');
    const extra = Object.keys(v.obj).filter((k) => !['entityType', 'entityId', 'body', 'mentions'].includes(k));
    if (extra.length) v.fail(extra[0], 'unknown_field', 'Trường không được hỗ trợ.');
    v.done();
    let mail: string[] = [];
    const dto = await withTenant(c.tenantId, async (tx) => {
      const target = (await targets(tx, t.type, [t.id])).get(t.id);
      if (!target) throw problems.notFound('Bản ghi');
      const wanted = [...new Set((raw as string[] | undefined) ?? [])];
      const ok = wanted.length ? (await people(tx, c.tenantId, wanted)).filter((p) => p.active) : [];
      if (ok.length !== wanted.length) throw problems.validation([{ field: 'mentions', code: 'unknown_member', message: 'Có người được nhắc không thuộc không gian làm việc này.' }]);
      const blind = ok.filter((p) => !permissionsOf(p.role).includes(COMMENT_ACCESS[t.type].permission));
      if (blind.length) throw problems.validation([{ field: 'mentions', code: 'no_access', message: `${blind.map((p) => p.displayName).join(', ')} không có quyền xem ${target.noun} này.` }]);
      const row = await tx.comment.create({ data: { id: newId('cmt'), tenantId: c.tenantId, entityType: t.type, entityId: t.id, authorId: c.memberId, body: text!, mentions: wanted } });
      await audit(tx, { tenantId: c.tenantId, actorUserId: c.userId, action: 'comment.created', entity: t.type, entityId: t.id, after: { commentId: row.id, mentions: wanted }, requestId: c.requestId });
      const me = (await people(tx, c.tenantId, [c.memberId]))[0]?.displayName || 'Một đồng nghiệp';
      mail = await mailMembers(tx, c, appOrigin(req), { memberIds: wanted, subject: `${me} đã nhắc đến bạn: ${target.title}`, line: `${me} đã nhắc đến bạn trong bình luận ở ${target.noun} ${target.title}.`,
        path: target.link, entityType: t.type, entityId: t.id });
      const ppl = new Map([...ok, { id: c.memberId, displayName: me }].map((p) => [p.id, p]));
      return { id: row.id, body: row.body, deleted: false, author: { id: c.memberId, displayName: me }, mentions: wanted.map((id) => ({ id, displayName: ppl.get(id)?.displayName ?? '' })),
        createdAt: row.createdAt.toISOString(), mine: true };
    });
    await deliverAll(c.tenantId, mail);
    res.status(201);
    return dto;
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@Req() req: Request, @Param('id') id: string) {
    const c = await requireTenant(req);
    await withTenant(c.tenantId, async (tx) => {
      const row = await tx.comment.findUnique({ where: { id } });
      if (!row || !canSee(c, row.entityType as CommentType)) throw problems.notFound('Bình luận');
      if (row.authorId !== c.memberId) throw problems.forbidden();
      if (row.deletedAt) return;
      await tx.comment.update({ where: { id }, data: { deletedAt: new Date(), body: '', mentions: [] } });
      await audit(tx, { tenantId: c.tenantId, actorUserId: c.userId, action: 'comment.deleted', entity: row.entityType, entityId: row.entityId, before: { commentId: id }, requestId: c.requestId });
    });
  }
}

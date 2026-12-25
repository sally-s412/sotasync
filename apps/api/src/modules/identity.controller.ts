import { Body, Controller, Get, HttpCode, Param, Patch, Post, Req, Res } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import type { Request, Response } from 'express';
import { audit } from '../platform/audit.js';
import { bearer, hashPassword, issueSession, requireSession, requireTenant, verifyPassword } from '../platform/auth.js';
import { db, isUniqueViolation, withTenant } from '../platform/db.js';
import { idempotent } from '../platform/idempotency.js';
import { newId, sha256 } from '../platform/ids.js';
import { splitAction } from '../platform/present.js';
import { appOrigin } from './sso.controller.js';
import { Problem, problems } from '../platform/problem.js';
import { MODULES, ROLES } from '../platform/rbac.js';
import { idempotencyKey, V } from '../platform/validate.js';

const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_FAILURES = 10;
/** Organisations are created by the operator; self-service creation is a Staging/test switch (PO decision: entry by invitation). */
/**
 * Self-service workspaces: on with ALLOW_WORKSPACE_CREATION=true (local, CI, test deployments).
 * On Vercel, a database with no workspace yet lets the first account create the first one, so a new deployment needs
 * no terminal; after that it is invitation-only. ALLOW_WORKSPACE_CREATION=false turns that off too.
 */
async function canCreateWorkspace(): Promise<boolean> {
  const flag = process.env.ALLOW_WORKSPACE_CREATION;
  if (flag === 'true') return true;
  if (flag === 'false' || process.env.VERCEL !== '1') return false;
  return (await db().tenant.count()) === 0;
}
const DEFAULT_MODULES = ['crm', 'sales'];


const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
type InvRow = { id: string; tenantId: string; email: string; role: string; invitedById: string; createdAt: Date; expiresAt: Date; acceptedAt: Date | null; revokedAt: Date | null };
const invStatus = (i: InvRow) => (i.revokedAt ? 'revoked' : i.acceptedAt ? 'accepted' : i.expiresAt <= new Date() ? 'expired' : 'pending');
/** Pending invitations to this email, for the workspace picker ("token" is the invitation id: accepting it needs a session with this email). */
async function pendingFor(email: string) {
  const rows = await db().invitation.findMany({ where: { email, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } }, orderBy: { createdAt: 'desc' } });
  if (!rows.length) return [];
  const [ts, us] = await Promise.all([
    db().tenant.findMany({ where: { id: { in: rows.map((r) => r.tenantId) } } }),
    db().user.findMany({ where: { id: { in: rows.map((r) => r.invitedById) } } }),
  ]);
  const tn = new Map(ts.map((t) => [t.id, t.name])), un = new Map(us.map((u) => [u.id, u.displayName]));
  return rows.map((r) => ({ token: r.id, workspaceName: tn.get(r.tenantId) ?? '', role: r.role, inviterName: un.get(r.invitedById) ?? '' }));
}
/** Raw link token (ssi_…) for anyone holding the link, or the invitation id for its signed-in addressee. */
async function findInvitation(ref: string) {
  if (ref.startsWith('ssi_') && ref.length < 200) return db().invitation.findUnique({ where: { tokenHash: sha256(ref) } });
  if (ref.startsWith('inv_') && ref.length < 100) return db().invitation.findUnique({ where: { id: ref } });
  return null;
}

const sessionBody = (s: { token: string; expiresAt: Date }, u: { displayName: string; email: string }, extra: object = {}) =>
  ({ token: s.token, expiresAt: s.expiresAt.toISOString(), displayName: u.displayName, email: u.email, ...extra });

@Controller('auth')
export class AuthController {
  @Post('register')
  async register(@Body() body: unknown) {
    const v = new V(body);
    const email = v.str('email', { required: true, max: 254, email: true })?.toLowerCase();
    const password = typeof v.obj.password === 'string' ? v.obj.password : v.fail('password', 'required', 'Bắt buộc nhập.');
    if (typeof password === 'string' && (password.length < 12 || password.length > 128)) v.fail('password', 'too_short', 'Mật khẩu cần 12–128 ký tự.');
    const displayName = v.str('displayName', { required: true, min: 2, max: 100 });
    v.done();
    const id = newId('usr');
    try {
      await db().$transaction(async (tx) => {
        await tx.user.create({ data: { id, email: email!, displayName: displayName!, passwordHash: await hashPassword(password as string) } });
        await audit(tx, { tenantId: null, actorUserId: id, action: 'account.registered', entity: 'user', entityId: id });
      });
    } catch (e) {
      if (isUniqueViolation(e)) throw problems.conflict('ACCOUNT_EXISTS', 'Email này đã có tài khoản. Hãy đăng nhập.');
      throw e;
    }
    return sessionBody(await issueSession(id, null), { displayName: displayName!, email: email! });
  }

  @Post('login')
  @HttpCode(200)
  async login(@Body() body: unknown) {
    const v = new V(body);
    const email = v.str('email', { required: true, max: 254 })?.toLowerCase();
    const password = typeof v.obj.password === 'string' && v.obj.password.length <= 128 ? v.obj.password : v.fail('password', 'required', 'Bắt buộc nhập.');
    v.done();
    const since = new Date(Date.now() - LOGIN_WINDOW_MS);
    const failures = await db().loginAttempt.count({ where: { email: email!, ok: false, at: { gte: since } } });
    if (failures >= LOGIN_MAX_FAILURES) throw problems.rateLimited();
    const u = await db().user.findUnique({ where: { email: email! } });
    const ok = await verifyPassword(password as string, u?.passwordHash);
    await db().loginAttempt.create({ data: { id: newId('lga'), email: email!, ok } });
    if (!ok || !u) throw problems.invalidCredentials();
    return sessionBody(await issueSession(u.id, null), u);
  }

  @Post('logout')
  @HttpCode(200)
  async logout(@Req() req: Request) {
    const s = await requireSession(req);
    await db().session.update({ where: { id: s.sessionId }, data: { revokedAt: new Date() } });
    return {};
  }

}

@Controller('workspaces')
export class WorkspacesController {
  @Get()
  async list(@Req() req: Request) {
    const s = await requireSession(req);
    const ms = await db().membership.findMany({ where: { userId: s.userId, active: true }, orderBy: { createdAt: 'asc' } });
    const ts = await db().tenant.findMany({ where: { id: { in: ms.map((m) => m.tenantId) } } });
    const byId = new Map(ts.map((t) => [t.id, t]));
    return {
      user: { id: s.userId, email: s.email, displayName: s.displayName },
      selectedId: s.tenantId,
      items: ms.filter((m) => byId.has(m.tenantId)).map((m) => ({ id: m.tenantId, name: byId.get(m.tenantId)!.name, role: m.role, modules: byId.get(m.tenantId)!.modules })),
      invitations: await pendingFor(s.email),
      canCreateWorkspace: await canCreateWorkspace(),
    };
  }

  @Post()
  async create(@Req() req: Request, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const s = await requireSession(req);
    if (!(await canCreateWorkspace())) throw problems.forbidden('Tổ chức mới do quản trị hệ thống tạo. Hãy dùng lời mời từ tổ chức của bạn.');
    const key = idempotencyKey(req.header('idempotency-key'), false);
    const v = new V(body);
    const name = v.str('name', { required: true, min: 2, max: 100 });
    v.done();
    const out = await idempotent({ key, scope: 'workspace.create', actorId: s.userId, fingerprint: { name } }, (run) => db().$transaction(run), async (tx) => {
      if (process.env.ALLOW_WORKSPACE_CREATION !== 'true') {
        // First-workspace bootstrap: serialise and re-check so two first accounts cannot both create one.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(7314001)`;
        if ((await tx.tenant.count()) > 0) throw problems.forbidden('Tổ chức mới do quản trị hệ thống tạo. Hãy dùng lời mời từ tổ chức của bạn.');
      }
      const id = newId('ten'); const memberId = newId('mem');
      await tx.tenant.create({ data: { id, name: name!, modules: DEFAULT_MODULES, createdBy: s.userId } });
      await tx.membership.create({ data: { id: memberId, tenantId: id, userId: s.userId, role: 'owner' } });
      await tx.$queryRaw`SELECT set_config('app.tenant_id', ${id}, true)`;
      await audit(tx, { tenantId: id, actorUserId: s.userId, action: 'workspace.created', entity: 'workspace', entityId: id, after: { name, modules: DEFAULT_MODULES } });
      return { status: 201, body: { id, name: name! } };
    });
    res.status(out.status);
    return out.body;
  }

  @Post(':id/select')
  @HttpCode(200)
  async select(@Req() req: Request, @Param('id') id: string) {
    const s = await requireSession(req);
    const m = await db().membership.findUnique({ where: { tenantId_userId: { tenantId: id, userId: s.userId } } });
    if (!m || !m.active) throw problems.notFound('Không gian làm việc');
    return sessionBody(await issueSession(s.userId, id), s, { tenantId: id, role: m.role });
  }

  /** Owner/admin of that workspace; anyone else gets 404 (not a member) or 403 (member without the right). */
  private async manager(req: Request, tenantId: string) {
    const s = await requireSession(req);
    const m = await db().membership.findUnique({ where: { tenantId_userId: { tenantId, userId: s.userId } } });
    if (!m || !m.active) throw problems.notFound('Không gian làm việc');
    if (m.role !== 'owner' && m.role !== 'admin') throw problems.forbidden();
    return { s, m };
  }

  @Get(':id/members')
  async members(@Req() req: Request, @Param('id') id: string) {
    await this.manager(req, id);
    const ms = await db().membership.findMany({ where: { tenantId: id }, orderBy: { createdAt: 'asc' } });
    const us = await db().user.findMany({ where: { id: { in: ms.map((m) => m.userId) } } });
    const u = new Map(us.map((x) => [x.id, x]));
    return ms.map((m) => ({ memberId: m.id, userId: m.userId, email: u.get(m.userId)?.email ?? '', displayName: u.get(m.userId)?.displayName ?? '', role: m.role, active: m.active }));
  }

  @Post(':id/members')
  @HttpCode(200)
  async setMember(@Req() req: Request, @Param('id') id: string, @Body() body: unknown) {
    const { s, m: me } = await this.manager(req, id);
    const v = new V(body);
    const email = v.str('email', { required: true, max: 254, email: true })?.toLowerCase();
    const role = v.oneOf('role', ROLES.filter((r) => r !== 'owner'));
    const active = v.bool('active');
    v.done();
    if (role === 'admin' && me.role !== 'owner') throw problems.forbidden('Chỉ chủ sở hữu mới cấp được quyền quản trị.');
    const u = await db().user.findUnique({ where: { email: email! } });
    if (!u) throw problems.notFound('Tài khoản với email này');
    await withTenant(id, async (tx) => {
      const cur = await tx.membership.findUnique({ where: { tenantId_userId: { tenantId: id, userId: u.id } } });
      if (cur?.role === 'owner') throw problems.conflict('OWNER_IMMUTABLE', 'Không thể đổi quyền của chủ sở hữu.');
      if (cur?.role === 'admin' && me.role !== 'owner') throw problems.forbidden('Chỉ chủ sở hữu mới đổi được quyền của quản trị viên.');
      const next = cur
        ? await tx.membership.update({ where: { id: cur.id }, data: { role: role!, active: active! } })
        : await tx.membership.create({ data: { id: newId('mem'), tenantId: id, userId: u.id, role: role!, active: active! } });
      await audit(tx, { tenantId: id, actorUserId: s.userId, action: cur ? 'member.updated' : 'member.added', entity: 'member', entityId: next.id,
        before: cur ? { role: cur.role, active: cur.active } : undefined, after: { role, active }, requestId: String(req.headers['x-request-id'] ?? '') });
    });
    return {};
  }

  @Get(':id/invitations')
  async invitations(@Req() req: Request, @Param('id') id: string) {
    await this.manager(req, id);
    const rows = await db().invitation.findMany({ where: { tenantId: id, acceptedAt: null, revokedAt: null }, orderBy: { createdAt: 'desc' }, take: 200 });
    const us = await db().user.findMany({ where: { id: { in: rows.map((r) => r.invitedById) } } });
    const un = new Map(us.map((u) => [u.id, u.displayName]));
    return { items: rows.map((r) => ({ id: r.id, email: r.email, role: r.role, status: invStatus(r), invitedBy: un.get(r.invitedById) ?? '', createdAt: r.createdAt.toISOString(), expiresAt: r.expiresAt.toISOString() })) };
  }

  /** Creates an invitation link (7 days, single use). The link is returned once; only its hash is stored. */
  @Post(':id/invitations')
  async invite(@Req() req: Request, @Param('id') id: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const { s, m: me } = await this.manager(req, id);
    const v = new V(body);
    const email = v.str('email', { required: true, max: 254, email: true })?.trim().toLowerCase();
    const role = v.oneOf('role', ROLES.filter((r) => r !== 'owner'));
    v.done();
    if (role === 'admin' && me.role !== 'owner') throw problems.forbidden('Chỉ chủ sở hữu mới mời được quản trị viên.');
    const u = await db().user.findUnique({ where: { email: email! } });
    if (u) {
      const cur = await db().membership.findUnique({ where: { tenantId_userId: { tenantId: id, userId: u.id } } });
      if (cur?.active) throw problems.conflict('ALREADY_MEMBER', 'Người này đã là thành viên của không gian làm việc.');
    }
    const token = `ssi_${randomBytes(32).toString('base64url')}`;
    const inv = await withTenant(id, async (tx) => {
      // A new link replaces any earlier pending one for the same email.
      await tx.invitation.updateMany({ where: { tenantId: id, email: email!, acceptedAt: null, revokedAt: null }, data: { revokedAt: new Date() } });
      const row = await tx.invitation.create({ data: { id: newId('inv'), tenantId: id, email: email!, role: role!, tokenHash: sha256(token), invitedById: s.userId, expiresAt: new Date(Date.now() + INVITE_TTL_MS) } });
      await audit(tx, { tenantId: id, actorUserId: s.userId, action: 'member.invited', entity: 'invitation', entityId: row.id, after: { email, role } });
      return row;
    });
    res.status(201);
    return { id: inv.id, email: inv.email, role: inv.role, status: 'pending', expiresAt: inv.expiresAt.toISOString(), inviteUrl: `${appOrigin(req)}/invite/${token}`, accountExists: !!u };
  }

  @Post(':id/invitations/:ref')
  @HttpCode(200)
  async revoke(@Req() req: Request, @Param('id') id: string, @Param('ref') ref: string) {
    const [invId, verb] = splitAction(ref);
    if (verb !== 'revoke') throw problems.notFound('Thao tác');
    const { s } = await this.manager(req, id);
    const inv = await db().invitation.findFirst({ where: { id: invId, tenantId: id } });
    if (!inv) throw problems.notFound('Lời mời');
    if (inv.acceptedAt || inv.revokedAt) throw problems.conflict('INVITATION_NOT_PENDING', 'Lời mời này không còn hiệu lực.');
    await withTenant(id, async (tx) => {
      await tx.invitation.update({ where: { id: invId }, data: { revokedAt: new Date() } });
      await audit(tx, { tenantId: id, actorUserId: s.userId, action: 'member.invitation_revoked', entity: 'invitation', entityId: invId });
    });
    return {};
  }

  @Patch(':id/modules')
  async modules(@Req() req: Request, @Param('id') id: string, @Body() body: unknown) {
    const { s } = await this.manager(req, id);
    const v = new V(body);
    const list = v.obj.modules;
    if (!Array.isArray(list) || list.some((x) => !MODULES.includes(x))) v.fail('modules', 'enum', `Giá trị hợp lệ: ${MODULES.join(', ')}.`);
    v.done();
    const modules = MODULES.filter((m) => (list as string[]).includes(m));
    await withTenant(id, async (tx) => {
      const t = await tx.tenant.findUniqueOrThrow({ where: { id } });
      await tx.tenant.update({ where: { id }, data: { modules } });
      await audit(tx, { tenantId: id, actorUserId: s.userId, action: 'workspace.modules_changed', entity: 'workspace', entityId: id, before: { modules: t.modules }, after: { modules } });
    });
    return {};
  }
}

/** Extension (erp-controls.yaml): workspace controls that are PO proposals, so owners/admins can change them. */
@Controller('workspace-settings')
export class WorkspaceSettingsController {
  @Get()
  async get(@Req() req: Request) {
    const c = await requireTenant(req);
    const t = await db().tenant.findUniqueOrThrow({ where: { id: c.tenantId } });
    return { allowSelfApproval: t.allowSelfApproval, acceptanceVerification: t.acceptanceVerification };
  }

  @Patch()
  async update(@Req() req: Request, @Body() body: unknown) {
    const c = await requireTenant(req, { permission: 'workspace:settings' });
    const v = new V(body);
    const data: { allowSelfApproval?: boolean; acceptanceVerification?: boolean } = {};
    if (v.has('allowSelfApproval')) data.allowSelfApproval = v.bool('allowSelfApproval');
    if (v.has('acceptanceVerification')) data.acceptanceVerification = v.bool('acceptanceVerification');
    if (!Object.keys(data).length && !v.errors.length) v.fail('', 'empty', 'Không có trường nào để cập nhật.');
    v.done();
    return withTenant(c.tenantId, async (tx) => {
      const before = await tx.tenant.findUniqueOrThrow({ where: { id: c.tenantId } });
      const t = await tx.tenant.update({ where: { id: c.tenantId }, data });
      const pick = (x: typeof t) => ({ allowSelfApproval: x.allowSelfApproval, acceptanceVerification: x.acceptanceVerification });
      await audit(tx, { tenantId: c.tenantId, actorUserId: c.userId, action: 'workspace.settings_changed', entity: 'workspace', entityId: c.tenantId, before: pick(before), after: pick(t), requestId: c.requestId });
      return pick(t);
    });
  }
}

/** Invitation links (/invite/:token in the web app). Reading needs no session; accepting needs the invited email. */
@Controller('invitations')
export class InvitationsController {
  @Get(':ref')
  async get(@Param('ref') ref: string) {
    const inv = await findInvitation(ref);
    if (!inv) throw problems.notFound('Lời mời');
    const [t, by, u] = await Promise.all([db().tenant.findUnique({ where: { id: inv.tenantId } }), db().user.findUnique({ where: { id: inv.invitedById } }), db().user.findUnique({ where: { email: inv.email } })]);
    return { workspaceName: t?.name ?? '', inviterName: by?.displayName ?? '', email: inv.email, role: inv.role, status: invStatus(inv), accountExists: !!u };
  }

  /** POST /invitations/{token}:accept. Existing account: signed in as the invited email. New email: creates the account (name + password) and returns a session. */
  @Post(':ref')
  @HttpCode(200)
  async accept(@Req() req: Request, @Param('ref') ref: string, @Body() body: unknown) {
    const [token, verb] = splitAction(ref);
    if (verb !== 'accept') throw problems.notFound('Thao tác');
    const inv = await findInvitation(token);
    if (!inv) throw problems.notFound('Lời mời');
    if (invStatus(inv) !== 'pending') throw problems.conflict('INVITATION_NOT_PENDING', 'Lời mời này không còn hiệu lực.');
    const session = bearer(req) ? await requireSession(req) : null;
    if (session && session.email !== inv.email) throw problems.forbidden('Lời mời này dành cho một tài khoản khác.');
    let user = await db().user.findUnique({ where: { email: inv.email } });
    let created = false;
    if (user && !session) throw new Problem(401, 'LOGIN_REQUIRED', 'Unauthorized', 'Vui lòng đăng nhập bằng tài khoản được mời.');
    if (!user) {
      if (token.startsWith('inv_')) throw problems.notFound('Lời mời');
      const v = new V(body ?? {});
      const displayName = v.str('displayName', { required: true, min: 2, max: 100 });
      const password = typeof v.obj.password === 'string' ? v.obj.password : v.fail('password', 'required', 'Bắt buộc nhập.');
      if (typeof password === 'string' && (password.length < 12 || password.length > 128)) v.fail('password', 'too_short', 'Mật khẩu cần 12–128 ký tự.');
      v.done();
      const uid = newId('usr');
      try {
        await db().$transaction(async (tx) => {
          await tx.user.create({ data: { id: uid, email: inv.email, displayName: displayName!, passwordHash: await hashPassword(password as string) } });
          await audit(tx, { tenantId: null, actorUserId: uid, action: 'account.registered', entity: 'user', entityId: uid, after: { via: 'invitation' } });
        });
      } catch (e) {
        if (isUniqueViolation(e)) throw problems.conflict('ACCOUNT_EXISTS', 'Email này đã có tài khoản. Hãy đăng nhập.');
        throw e;
      }
      user = await db().user.findUniqueOrThrow({ where: { id: uid } });
      created = true;
    }
    const u = user;
    await withTenant(inv.tenantId, async (tx) => {
      const won = await tx.invitation.updateMany({ where: { id: inv.id, acceptedAt: null, revokedAt: null }, data: { acceptedAt: new Date(), acceptedById: u.id } });
      if (won.count !== 1) throw problems.conflict('INVITATION_NOT_PENDING', 'Lời mời này không còn hiệu lực.');
      const cur = await tx.membership.findUnique({ where: { tenantId_userId: { tenantId: inv.tenantId, userId: u.id } } });
      const m = cur
        ? cur.role === 'owner' ? cur : await tx.membership.update({ where: { id: cur.id }, data: { role: inv.role, active: true } })
        : await tx.membership.create({ data: { id: newId('mem'), tenantId: inv.tenantId, userId: u.id, role: inv.role, active: true } });
      await audit(tx, { tenantId: inv.tenantId, actorUserId: u.id, action: 'member.joined', entity: 'member', entityId: m.id, after: { role: m.role, invitationId: inv.id } });
    });
    return created ? sessionBody(await issueSession(u.id, null), u) : {};
  }
}

@Controller('me')
export class MeController {
  @Get()
  async me(@Req() req: Request) {
    const c = await requireTenant(req);
    return { id: c.memberId, displayName: c.displayName, tenantId: c.tenantId, permissions: c.permissions, timeZone: c.timeZone };
  }
}

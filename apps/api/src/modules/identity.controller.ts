import { Body, Controller, Get, HttpCode, Param, Patch, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { audit } from '../platform/audit.js';
import { hashPassword, issueSession, requireSession, requireTenant, verifyPassword } from '../platform/auth.js';
import { db, isUniqueViolation, withTenant } from '../platform/db.js';
import { idempotent } from '../platform/idempotency.js';
import { newId } from '../platform/ids.js';
import { problems } from '../platform/problem.js';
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

  /** No identity provider is configured yet: an empty list hides third-party sign-in in the web app. */
  @Get('sso/providers')
  providers() { return { providers: [] as string[] }; }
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
      invitations: [],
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
    return ms.map((m) => ({ userId: m.userId, email: u.get(m.userId)?.email ?? '', displayName: u.get(m.userId)?.displayName ?? '', role: m.role, active: m.active }));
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

@Controller('me')
export class MeController {
  @Get()
  async me(@Req() req: Request) {
    const c = await requireTenant(req);
    return { id: c.memberId, displayName: c.displayName, tenantId: c.tenantId, permissions: c.permissions, timeZone: c.timeZone };
  }
}

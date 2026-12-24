import { randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { Request } from 'express';
import { db } from './db.js';
import { newId, sha256 } from './ids.js';
import { problems } from './problem.js';
import { permissionsOf, type ModuleKey } from './rbac.js';

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number, o: object) => Promise<Buffer>;
const SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
export const SESSION_TTL_MS = 5 * 60 * 60 * 1000;

export async function hashPassword(pw: string) {
  const salt = randomBytes(16);
  const key = await scrypt(pw, salt, 64, SCRYPT);
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString('base64url')}$${key.toString('base64url')}`;
}
const DUMMY = 'scrypt$16384$8$1$AAAAAAAAAAAAAAAAAAAAAA$' + 'A'.repeat(86);
/** Constant work whether or not the account exists, so timing does not reveal registered emails. */
export async function verifyPassword(pw: string, stored: string | undefined) {
  const [, n, r, p, salt, key] = (stored ?? DUMMY).split('$');
  const want = Buffer.from(key, 'base64url');
  const got = await scrypt(pw, Buffer.from(salt, 'base64url'), want.length, { N: +n, r: +r, p: +p, maxmem: SCRYPT.maxmem });
  return stored !== undefined && timingSafeEqual(want, got);
}

/** Opaque bearer token; only its SHA-256 is stored, so a database leak does not leak sessions. */
export async function issueSession(userId: string, tenantId: string | null) {
  const token = `ss_${randomBytes(32).toString('base64url')}`;
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  await db().session.create({ data: { id: newId('ses'), tokenHash: sha256(token), userId, tenantId, expiresAt } });
  return { token, expiresAt };
}

export interface SessionCtx { sessionId: string; userId: string; email: string; displayName: string; tenantId: string | null }
export interface TenantCtx extends SessionCtx {
  tenantId: string; memberId: string; role: string; permissions: string[]; modules: string[]; timeZone: string; requestId: string;
}

export function bearer(req: Request) {
  const h = req.headers.authorization;
  return h?.startsWith('Bearer ') ? h.slice(7).trim() : undefined;
}

export async function requireSession(req: Request): Promise<SessionCtx> {
  const token = bearer(req);
  if (!token || token.length > 200) throw problems.unauthorized();
  const s = await db().session.findUnique({ where: { tokenHash: sha256(token) } });
  if (!s || s.revokedAt || s.expiresAt <= new Date()) throw problems.unauthorized();
  const u = await db().user.findUnique({ where: { id: s.userId } });
  if (!u) throw problems.unauthorized();
  return { sessionId: s.id, userId: u.id, email: u.email, displayName: u.displayName, tenantId: s.tenantId };
}

/**
 * Session bound to a workspace + live membership check on every request (removing a member takes effect
 * immediately) + module entitlement + permission. Order matters: permission before body validation.
 */
export async function requireTenant(req: Request, o: { permission?: string; module?: ModuleKey } = {}): Promise<TenantCtx> {
  const token = bearer(req);
  if (token?.startsWith('ssk_')) return (await import('./integrations.js')).apiKeyContext(req, token, o);
  const s = await requireSession(req);
  if (!s.tenantId) throw problems.workspaceRequired();
  const [m, t] = await Promise.all([
    db().membership.findUnique({ where: { tenantId_userId: { tenantId: s.tenantId, userId: s.userId } } }),
    db().tenant.findUnique({ where: { id: s.tenantId } }),
  ]);
  if (!m || !m.active || !t) throw problems.forbidden('Bạn không còn là thành viên của không gian làm việc này.');
  if (o.module && !t.modules.includes(o.module)) throw problems.moduleDisabled(o.module);
  const permissions = permissionsOf(m.role);
  if (o.permission && !permissions.includes(o.permission)) throw problems.forbidden();
  return { ...s, tenantId: t.id, memberId: m.id, role: m.role, permissions, modules: t.modules, timeZone: t.timeZone, requestId: String(req.headers['x-request-id'] ?? '') };
}

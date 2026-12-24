/**
 * Workspace API keys and outbound webhook delivery.
 * - Keys look like `ssk_<prefix>_<secret>`; only the SHA-256 of the whole key is stored. A key acts as the member who
 *   created it, limited to its scopes (scopes ∩ that member's current role); it stops working when that member is
 *   removed, when it is revoked or when it expires. Keys never carry admin permissions.
 * - Webhook secrets are stored encrypted (AES-256-GCM, key from INTEGRATIONS_SECRET) because they are needed to sign.
 *   Deliveries are signed `X-SotaSync-Signature: t=<unix>,v1=<hex HMAC-SHA256("<t>.<body>")>`.
 * - Private and loopback destinations are refused (SSRF guard) unless WEBHOOK_ALLOW_PRIVATE=true (tests only).
 */
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import type { Request } from 'express';
import { db, withTenant } from './db.js';
import { sha256 } from './ids.js';
import { problems } from './problem.js';
import { permissionsOf, ROLE_PERMISSIONS, type ModuleKey } from './rbac.js';
import type { TenantCtx } from './auth.js';

const ADMIN_ONLY = new Set(['workspace:members', 'workspace:modules', 'workspace:settings', 'audit:read', 'email:suppress']);
/** What a key may be granted: reads plus a few writes for typical syncs. Never admin, approvals, payments or sending. */
export const KEY_SCOPES = [...new Set(ROLE_PERMISSIONS.viewer), 'lead:write', 'customer:write', 'activity:write'].filter((p) => !ADMIN_ONLY.has(p));

export function newApiKey() {
  const prefix = randomBytes(6).toString('hex');
  const token = `ssk_${prefix}_${randomBytes(32).toString('base64url')}`;
  return { prefix, token, hash: sha256(token) };
}

export async function apiKeyContext(req: Request, token: string, o: { permission?: string; module?: ModuleKey }): Promise<TenantCtx> {
  const m = /^ssk_([0-9a-f]{12})_[\w-]{20,}$/.exec(token);
  if (!m) throw problems.unauthorized();
  const ref = await db().apiKeyRef.findUnique({ where: { prefix: m[1] } });
  if (!ref) throw problems.unauthorized();
  const key = await withTenant(ref.tenantId, (tx) => tx.apiKey.findUnique({ where: { id: ref.keyId } }));
  const ok = !!key && timingSafeEqual(Buffer.from(key.secretHash), Buffer.from(sha256(token)));
  if (!key || !ok || key.revokedAt || (key.expiresAt && key.expiresAt <= new Date())) throw problems.unauthorized();
  const [member, t] = await Promise.all([db().membership.findUnique({ where: { id: key.ownerId } }), db().tenant.findUnique({ where: { id: ref.tenantId } })]);
  if (!member || !member.active || member.tenantId !== ref.tenantId || !t) throw problems.unauthorized();
  const user = await db().user.findUnique({ where: { id: member.userId } });
  if (!user) throw problems.unauthorized();
  if (o.module && !t.modules.includes(o.module)) throw problems.moduleDisabled(o.module);
  const role = permissionsOf(member.role);
  const permissions = key.scopes.filter((s) => role.includes(s) && !ADMIN_ONLY.has(s));
  if (o.permission && !permissions.includes(o.permission)) throw problems.forbidden();
  if (!key.lastUsedAt || Date.now() - key.lastUsedAt.getTime() > 60_000) await withTenant(ref.tenantId, (tx) => tx.apiKey.update({ where: { id: key.id }, data: { lastUsedAt: new Date() } }));
  return { sessionId: `key:${key.id}`, userId: user.id, email: user.email, displayName: `${user.displayName} (khoá API ${key.name})`, tenantId: t.id, memberId: member.id, role: member.role,
    permissions, modules: t.modules, timeZone: t.timeZone, requestId: String(req.headers['x-request-id'] ?? '') };
}

/* ------------------------------------------------------------------ webhook secrets */

const encKey = () => (process.env.INTEGRATIONS_SECRET ? createHash('sha256').update(process.env.INTEGRATIONS_SECRET).digest() : null);
export const webhooksConfigured = () => !!encKey();
export function sealSecret(plain: string) {
  const k = encKey(); if (!k) throw problems.unavailable('WEBHOOKS_NOT_CONFIGURED', 'Môi trường này chưa cấu hình khoá mã hoá cho webhook.');
  const iv = randomBytes(12); const c = createCipheriv('aes-256-gcm', k, iv);
  const data = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return `v1.${iv.toString('base64url')}.${c.getAuthTag().toString('base64url')}.${data.toString('base64url')}`;
}
export function openSecret(sealed: string) {
  const k = encKey(); if (!k) return null;
  const [, iv, tag, data] = sealed.split('.');
  const d = createDecipheriv('aes-256-gcm', k, Buffer.from(iv, 'base64url')); d.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([d.update(Buffer.from(data, 'base64url')), d.final()]).toString('utf8');
}

/* ------------------------------------------------------------------ destination checks */

const PRIVATE_V4 = [/^10\./, /^127\./, /^169\.254\./, /^172\.(1[6-9]|2\d|3[01])\./, /^192\.168\./, /^0\./, /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./];
const isPrivate = (ip: string) => (isIP(ip) === 4 ? PRIVATE_V4.some((r) => r.test(ip)) : /^(::1|fc|fd|fe80|::ffff:(10|127|192\.168|169\.254)\.)/i.test(ip) || ip === '::');
export const allowPrivate = () => process.env.WEBHOOK_ALLOW_PRIVATE === 'true';

/** Shape check at save time: https only (http allowed only with WEBHOOK_ALLOW_PRIVATE for local tests). */
export function urlProblem(raw: string): string | null {
  let u: URL; try { u = new URL(raw); } catch { return 'URL không hợp lệ.'; }
  if (u.username || u.password) return 'URL không được chứa thông tin đăng nhập.';
  if (u.protocol !== 'https:' && !(allowPrivate() && u.protocol === 'http:')) return 'Chỉ chấp nhận địa chỉ https://.';
  if (!allowPrivate() && (u.hostname === 'localhost' || u.hostname.endsWith('.local') || u.hostname.endsWith('.internal') || (isIP(u.hostname) && isPrivate(u.hostname)))) return 'Không gửi tới địa chỉ nội bộ.';
  return null;
}
/** Resolution check right before sending. DNS rebinding between this check and the connect remains a known limit. */
async function destinationProblem(raw: string) {
  const shape = urlProblem(raw); if (shape) return shape;
  if (allowPrivate()) return null;
  try { const addrs = await lookup(new URL(raw).hostname, { all: true }); return addrs.some((a) => isPrivate(a.address)) ? 'Tên miền trỏ tới địa chỉ nội bộ.' : null; }
  catch { return 'Không phân giải được tên miền.'; }
}

/* ------------------------------------------------------------------ delivery */

const BACKOFF_MIN = [1, 5, 30, 120, 720];
const DISABLE_AFTER = 20;
export const signWebhook = (secret: string, body: string, ts = Math.floor(Date.now() / 1000)) => `t=${ts},v1=${createHmac('sha256', secret).update(`${ts}.${body}`).digest('hex')}`;

export async function deliverWebhook(tenantId: string, id: string) {
  const claimed = await withTenant(tenantId, async (tx) => {
    const n = await tx.webhookDelivery.updateMany({ where: { id, OR: [{ status: 'pending', nextAttemptAt: { lte: new Date() } }, { status: 'delivering', updatedAt: { lt: new Date(Date.now() - 5 * 60_000) } }] }, data: { status: 'delivering', updatedAt: new Date() } });
    if (n.count !== 1) return null;
    const d = await tx.webhookDelivery.findUniqueOrThrow({ where: { id } });
    return { d, hook: await tx.webhook.findUniqueOrThrow({ where: { id: d.webhookId } }) };
  });
  if (!claimed) return 'skipped' as const;
  const { d, hook } = claimed;
  let result: { ok: boolean; code: number | null; error: string | null; retry: boolean };
  const secret = openSecret(hook.secretEnc);
  const bad = !hook.active ? 'Webhook đang tắt.' : !secret ? 'Chưa cấu hình khoá mã hoá webhook.' : await destinationProblem(hook.url);
  if (bad) result = { ok: false, code: null, error: bad, retry: !hook.active ? false : true };
  else {
    const body = JSON.stringify(d.payload);
    try {
      const r = await fetch(hook.url, { method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(10_000), body,
        headers: { 'Content-Type': 'application/json', 'User-Agent': 'SotaSync-Webhooks/1', 'X-SotaSync-Event': d.event, 'X-SotaSync-Delivery': d.id, 'X-SotaSync-Signature': signWebhook(secret!, body) } });
      await r.body?.cancel().catch(() => undefined);
      result = r.status >= 200 && r.status < 300 ? { ok: true, code: r.status, error: null, retry: false } : { ok: false, code: r.status, error: `HTTP ${r.status}`, retry: r.status !== 410 };
    } catch (e) { result = { ok: false, code: null, error: e instanceof Error && e.name === 'TimeoutError' ? 'timeout' : 'network_error', retry: true }; }
  }
  return withTenant(tenantId, async (tx) => {
    const attempts = d.attempts + 1; const now = new Date();
    if (result.ok) {
      await tx.webhookDelivery.update({ where: { id }, data: { status: 'delivered', attempts, lastStatusCode: result.code, lastError: null, deliveredAt: now, nextAttemptAt: null, updatedAt: now } });
      await tx.webhookDispatch.update({ where: { deliveryId: id }, data: { dueAt: null } });
      await tx.webhook.update({ where: { id: hook.id }, data: { consecutiveFailures: 0 } });
      return 'delivered' as const;
    }
    const final = !result.retry || attempts >= BACKOFF_MIN.length;
    const next = final ? null : new Date(now.getTime() + BACKOFF_MIN[attempts - 1] * 60_000);
    await tx.webhookDelivery.update({ where: { id }, data: { status: final ? 'failed' : 'pending', attempts, lastStatusCode: result.code, lastError: result.error, nextAttemptAt: next, updatedAt: now } });
    await tx.webhookDispatch.update({ where: { deliveryId: id }, data: { dueAt: next } });
    const fails = hook.consecutiveFailures + 1;
    const disable = hook.active && (fails >= DISABLE_AFTER || result.code === 410);
    await tx.webhook.update({ where: { id: hook.id }, data: { consecutiveFailures: fails, ...(disable ? { active: false, disabledReason: result.code === 410 ? 'Bên nhận trả 410 Gone.' : `Tự tắt sau ${DISABLE_AFTER} lần gửi lỗi liên tiếp.`, version: { increment: 1 } } : {}) } });
    return final ? 'failed' as const : 'retry' as const;
  });
}

export async function dispatchWebhooks(limit = 25) {
  const due = await db().webhookDispatch.findMany({ where: { dueAt: { lte: new Date() } }, orderBy: { dueAt: 'asc' }, take: limit });
  const out: Record<string, number> = {};
  for (const x of due) { const r = await deliverWebhook(x.tenantId, x.deliveryId); out[r] = (out[r] ?? 0) + 1; }
  return { processed: due.length, ...out };
}

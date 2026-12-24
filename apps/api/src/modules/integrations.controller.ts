/**
 * Developer integrations (draft contract integrations.yaml): API keys, outbound webhooks and their deliveries,
 * and a background-jobs overview. Managed by owners/admins (`workspace:settings`); keys cannot manage these.
 */
import { Body, Controller, Get, Param, Patch, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { randomBytes } from 'node:crypto';
import type { ApiKey as KeyRow, Webhook as HookRow, WebhookDelivery as DelRow } from '../generated/prisma/client.js';
import { audit } from '../platform/audit.js';
import { requireTenant } from '../platform/auth.js';
import { withTenant } from '../platform/db.js';
import { EVENTS } from '../platform/events.js';
import { newId } from '../platform/ids.js';
import { deliverWebhook, dispatchWebhooks, KEY_SCOPES, newApiKey, sealSecret, urlProblem, webhooksConfigured } from '../platform/integrations.js';
import { employeeRefs, splitAction } from '../platform/present.js';
import { problems } from '../platform/problem.js';
import { ifMatch, V } from '../platform/validate.js';

const presentKey = (k: KeyRow, ref: (id: string) => { id: string; displayName: string }) => ({
  id: k.id, name: k.name, prefix: `ssk_${k.prefix}_…`, scopes: k.scopes, owner: ref(k.ownerId), createdAt: k.createdAt.toISOString(),
  expiresAt: k.expiresAt?.toISOString() ?? null, lastUsedAt: k.lastUsedAt?.toISOString() ?? null, revokedAt: k.revokedAt?.toISOString() ?? null,
  status: k.revokedAt ? 'revoked' : k.expiresAt && k.expiresAt <= new Date() ? 'expired' : 'active',
});
const presentHook = (h: HookRow) => ({ id: h.id, url: h.url, events: h.events, active: h.active, disabledReason: h.disabledReason, consecutiveFailures: h.consecutiveFailures, createdAt: h.createdAt.toISOString(), version: h.version });
const presentDelivery = (d: DelRow) => ({ id: d.id, webhookId: d.webhookId, event: d.event, status: d.status, attempts: d.attempts, lastStatusCode: d.lastStatusCode, lastError: d.lastError, nextAttemptAt: d.nextAttemptAt?.toISOString() ?? null, deliveredAt: d.deliveredAt?.toISOString() ?? null, createdAt: d.createdAt.toISOString() });

function eventsOf(v: V, required: boolean) {
  const e = v.obj.events;
  if (e === undefined) return required ? (v.fail('events', 'required', 'Chọn ít nhất một sự kiện.'), undefined) : undefined;
  if (!Array.isArray(e) || !e.length || e.some((x) => !EVENTS.includes(x))) return v.fail('events', 'enum', `Giá trị hợp lệ: ${EVENTS.join(', ')}.`);
  return [...new Set(e as string[])];
}

@Controller('integrations')
export class IntegrationsController {
  @Get('api-keys')
  async keys(@Req() req: Request) {
    const c = await requireTenant(req, { permission: 'workspace:settings' });
    return withTenant(c.tenantId, async (tx) => {
      const rows = await tx.apiKey.findMany({ orderBy: { createdAt: 'desc' } });
      const ref = await employeeRefs(tx, c.tenantId, rows.map((k) => k.ownerId));
      return { items: rows.map((k) => presentKey(k, ref)), availableScopes: KEY_SCOPES };
    });
  }

  /** The key is returned once in `secret`; only its hash is stored. */
  @Post('api-keys')
  async createKey(@Req() req: Request, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const c = await requireTenant(req, { permission: 'workspace:settings' });
    if (c.sessionId.startsWith('key:')) throw problems.forbidden();
    const v = new V(body);
    const name = v.str('name', { required: true, min: 2, max: 80 });
    const scopes = v.obj.scopes;
    if (!Array.isArray(scopes) || !scopes.length || scopes.some((s) => !KEY_SCOPES.includes(s))) v.fail('scopes', 'enum', `Chọn trong: ${KEY_SCOPES.join(', ')}.`);
    const days = v.obj.expiresInDays;
    if (days !== undefined && days !== null && (!Number.isInteger(days) || (days as number) < 1 || (days as number) > 730)) v.fail('expiresInDays', 'range', 'Từ 1 đến 730 ngày.');
    v.done();
    const k = newApiKey();
    const row = await withTenant(c.tenantId, async (tx) => {
      const id = newId('key');
      const r = await tx.apiKey.create({ data: { id, tenantId: c.tenantId, name: name!, prefix: k.prefix, secretHash: k.hash, scopes: [...new Set(scopes as string[])], ownerId: c.memberId,
        expiresAt: days ? new Date(Date.now() + (days as number) * 864e5) : null } });
      await tx.apiKeyRef.create({ data: { prefix: k.prefix, tenantId: c.tenantId, keyId: id } });
      await audit(tx, { tenantId: c.tenantId, actorUserId: c.userId, action: 'api_key.created', entity: 'api_key', entityId: id, after: { name, scopes: r.scopes, expiresAt: r.expiresAt }, requestId: c.requestId });
      return r;
    });
    res.status(201);
    return { key: presentKey(row, () => ({ id: c.memberId, displayName: c.displayName })), secret: k.token };
  }

  @Post('api-keys/:ref')
  async revoke(@Req() req: Request, @Param('ref') ref: string, @Res({ passthrough: true }) res: Response) {
    const [id, verb] = splitAction(ref);
    if (verb !== 'revoke') throw problems.notFound('Thao tác');
    const c = await requireTenant(req, { permission: 'workspace:settings' });
    const row = await withTenant(c.tenantId, async (tx) => {
      const k = await tx.apiKey.findUnique({ where: { id } });
      if (!k) throw problems.notFound('Khoá API');
      if (k.revokedAt) throw problems.conflict('API_KEY_REVOKED', 'Khoá đã bị thu hồi.');
      const r = await tx.apiKey.update({ where: { id }, data: { revokedAt: new Date(), revokedById: c.memberId } });
      await audit(tx, { tenantId: c.tenantId, actorUserId: c.userId, action: 'api_key.revoked', entity: 'api_key', entityId: id, requestId: c.requestId });
      return r;
    });
    res.status(200);
    return presentKey(row, () => ({ id: row.ownerId, displayName: '' }));
  }

  /* ---------------------------------------------------------------- webhooks */

  @Get('webhooks')
  async hooks(@Req() req: Request) {
    const c = await requireTenant(req, { permission: 'workspace:settings' });
    return withTenant(c.tenantId, async (tx) => ({ items: (await tx.webhook.findMany({ orderBy: { createdAt: 'desc' } })).map(presentHook), events: [...EVENTS], configured: webhooksConfigured() }));
  }

  @Post('webhooks')
  async createHook(@Req() req: Request, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const c = await requireTenant(req, { permission: 'workspace:settings' });
    if (c.sessionId.startsWith('key:')) throw problems.forbidden();
    const v = new V(body);
    const url = v.str('url', { required: true, max: 500 });
    if (url) { const p = urlProblem(url); if (p) v.fail('url', 'url', p); }
    const events = eventsOf(v, true);
    v.done();
    const secret = `whsec_${randomBytes(24).toString('base64url')}`;
    const sealed = sealSecret(secret);
    const row = await withTenant(c.tenantId, async (tx) => {
      const id = newId('whk');
      const r = await tx.webhook.create({ data: { id, tenantId: c.tenantId, url: url!, events: events!, secretEnc: sealed, createdById: c.memberId } });
      await audit(tx, { tenantId: c.tenantId, actorUserId: c.userId, action: 'webhook.created', entity: 'webhook', entityId: id, after: { url, events }, requestId: c.requestId });
      return r;
    });
    res.status(201);
    return { webhook: presentHook(row), secret };
  }

  @Patch('webhooks/:id')
  async updateHook(@Req() req: Request, @Param('id') id: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const c = await requireTenant(req, { permission: 'workspace:settings' });
    const version = ifMatch(req.header('if-match'));
    const v = new V(body);
    const url = v.str('url', { max: 500 });
    if (url) { const p = urlProblem(url); if (p) v.fail('url', 'url', p); }
    const events = eventsOf(v, false);
    const active = v.has('active') ? v.bool('active') : undefined;
    v.done();
    const row = await withTenant(c.tenantId, async (tx) => {
      const cur = await tx.webhook.findUnique({ where: { id } });
      if (!cur) throw problems.notFound('Webhook');
      const n = await tx.webhook.updateMany({ where: { id, version }, data: { ...(url ? { url } : {}), ...(events ? { events } : {}), ...(active !== undefined ? { active, ...(active ? { consecutiveFailures: 0, disabledReason: null } : {}) } : {}), version: { increment: 1 }, updatedAt: new Date() } });
      if (n.count !== 1) throw problems.versionMismatch();
      const r = await tx.webhook.findUniqueOrThrow({ where: { id } });
      await audit(tx, { tenantId: c.tenantId, actorUserId: c.userId, action: 'webhook.updated', entity: 'webhook', entityId: id, before: presentHook(cur), after: presentHook(r), requestId: c.requestId });
      return r;
    });
    res.setHeader('ETag', `"${row.version}"`);
    return presentHook(row);
  }

  /** `POST /integrations/webhooks/{id}:test` sends a `webhook.test` event now and returns the delivery. */
  @Post('webhooks/:ref')
  async testHook(@Req() req: Request, @Param('ref') ref: string, @Res({ passthrough: true }) res: Response) {
    const [id, verb] = splitAction(ref);
    if (verb !== 'test') throw problems.notFound('Thao tác');
    const c = await requireTenant(req, { permission: 'workspace:settings' });
    const delId = await withTenant(c.tenantId, async (tx) => {
      const h = await tx.webhook.findUnique({ where: { id } });
      if (!h) throw problems.notFound('Webhook');
      const did = newId('whd'); const now = new Date();
      await tx.webhookDelivery.create({ data: { id: did, tenantId: c.tenantId, webhookId: id, event: 'webhook.test', status: 'pending', nextAttemptAt: now,
        payload: { id: did, type: 'webhook.test', occurredAt: now.toISOString(), workspaceId: c.tenantId, data: {} } } });
      await tx.webhookDispatch.create({ data: { deliveryId: did, tenantId: c.tenantId, dueAt: now } });
      return did;
    });
    await deliverWebhook(c.tenantId, delId);
    res.status(200);
    return withTenant(c.tenantId, async (tx) => presentDelivery(await tx.webhookDelivery.findUniqueOrThrow({ where: { id: delId } })));
  }

  @Get('webhooks/:id/deliveries')
  async deliveries(@Req() req: Request, @Param('id') id: string) {
    const c = await requireTenant(req, { permission: 'workspace:settings' });
    return withTenant(c.tenantId, async (tx) => ({ items: (await tx.webhookDelivery.findMany({ where: { webhookId: id }, orderBy: { createdAt: 'desc' }, take: 100 })).map(presentDelivery) }));
  }

  /** `POST /integrations/deliveries/{id}:retry` — a failed delivery goes back to the queue and is attempted now. */
  @Post('deliveries/:ref')
  async retry(@Req() req: Request, @Param('ref') ref: string, @Res({ passthrough: true }) res: Response) {
    const [id, verb] = splitAction(ref);
    if (verb !== 'retry') throw problems.notFound('Thao tác');
    const c = await requireTenant(req, { permission: 'workspace:settings' });
    await withTenant(c.tenantId, async (tx) => {
      const d = await tx.webhookDelivery.findUnique({ where: { id } });
      if (!d) throw problems.notFound('Lần gửi');
      if (d.status !== 'failed') throw problems.conflict('DELIVERY_NOT_FAILED', 'Chỉ gửi lại lần gửi đã thất bại.');
      const now = new Date();
      await tx.webhookDelivery.update({ where: { id }, data: { status: 'pending', attempts: 0, nextAttemptAt: now, updatedAt: now } });
      await tx.webhookDispatch.update({ where: { deliveryId: id }, data: { dueAt: now } });
      await audit(tx, { tenantId: c.tenantId, actorUserId: c.userId, action: 'webhook.delivery_retried', entity: 'webhook_delivery', entityId: id, requestId: c.requestId });
    });
    await deliverWebhook(c.tenantId, id);
    res.status(200);
    return withTenant(c.tenantId, async (tx) => presentDelivery(await tx.webhookDelivery.findUniqueOrThrow({ where: { id } })));
  }

  /* ---------------------------------------------------------------- background jobs */

  /** Queues behind the product (email outbox, webhook deliveries, AI runs): counts and recent failures. */
  @Get('jobs')
  async jobs(@Req() req: Request) {
    const c = await requireTenant(req, { permission: 'audit:read' });
    return withTenant(c.tenantId, async (tx) => {
      const [eq, ef, wp, wf, ai, emails, hooks] = await Promise.all([
        tx.emailMessage.count({ where: { status: { in: ['queued', 'sending'] } } }), tx.emailMessage.count({ where: { status: 'failed' } }),
        tx.webhookDelivery.count({ where: { status: { in: ['pending', 'delivering'] } } }), tx.webhookDelivery.count({ where: { status: 'failed' } }),
        tx.aiRun.count({ where: { status: { in: ['requested', 'queued', 'running'] } } }),
        tx.emailMessage.findMany({ where: { status: { in: ['failed', 'queued'] }, lastError: { not: null } }, orderBy: { updatedAt: 'desc' }, take: 10 }),
        tx.webhookDelivery.findMany({ where: { status: { in: ['failed', 'pending'] }, lastError: { not: null } }, orderBy: { updatedAt: 'desc' }, take: 10 }),
      ]);
      const recent = [
        ...emails.map((m) => ({ kind: 'email', id: m.id, label: m.subject, status: m.status, error: m.lastError, attempts: m.attempts, nextAttemptAt: m.nextAttemptAt?.toISOString() ?? null, at: m.updatedAt.toISOString() })),
        ...hooks.map((d) => ({ kind: 'webhook', id: d.id, label: d.event, status: d.status, error: d.lastError, attempts: d.attempts, nextAttemptAt: d.nextAttemptAt?.toISOString() ?? null, at: d.updatedAt.toISOString() })),
      ].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 15);
      return { email: { pending: eq, failed: ef }, webhooks: { pending: wp, failed: wf }, ai: { active: ai }, recentProblems: recent, schedule: 'Thử lại tự động theo lịch chạy nền của môi trường (Vercel Hobby: mỗi ngày một lần).' };
    });
  }
}

/** Vercel Cron: webhook deliveries (Bearer CRON_SECRET). */
@Controller('internal/cron')
export class WebhookCronController {
  @Get('webhooks')
  async run(@Req() req: Request) {
    const secret = process.env.CRON_SECRET;
    if (!secret || req.header('authorization') !== `Bearer ${secret}`) throw problems.unauthorized();
    return dispatchWebhooks();
  }
}


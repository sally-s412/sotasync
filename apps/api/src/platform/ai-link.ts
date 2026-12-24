/**
 * Link to the AI service owned by Tùng (contract v0.1). Configured only through the environment:
 *   AI_SERVICE_URL          base URL of the AI service (its /v1/runs)
 *   AI_SERVICE_KEY          bearer the platform presents to the AI service
 *   AI_TOOLS_TOKEN          bearer the AI service presents to /v1/ai/tools/*
 *   AI_CALLBACK_SECRET      HMAC-SHA256 key for callbacks (X-SotaSync-Signature: t=<unix>,v1=<hex of t.rawBody>)
 *   AI_DELEGATION_SECRET    HMAC key for delegation tokens minted per run
 *   PUBLIC_API_URL          optional; callback base URL given to the AI service (defaults to the request origin)
 * Without all of them the AI features answer "not connected"; nothing is simulated.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';

export function aiConfig() {
  const e = process.env;
  const configured = !!(e.AI_SERVICE_URL && e.AI_SERVICE_KEY && e.AI_TOOLS_TOKEN && e.AI_CALLBACK_SECRET && e.AI_DELEGATION_SECRET);
  return { configured, url: configured ? e.AI_SERVICE_URL!.replace(/\/+$/, '') : null };
}

const b64 = (s: string | Buffer) => Buffer.from(s).toString('base64url');
const hmac = (key: string, data: string) => createHmac('sha256', key).update(data).digest();
const same = (a: Buffer, b: Buffer) => a.length === b.length && timingSafeEqual(a, b);

/** Delegation: who the AI acts for, in which workspace, for which run, until when. Permissions are re-read on every use. */
export interface Delegation { t: string; u: string; m: string; r: string; exp: number }
export const DELEGATION_TTL_S = 15 * 60;

export function mintDelegation(d: Omit<Delegation, 'exp'>, now = Date.now()) {
  const body = b64(JSON.stringify({ ...d, exp: Math.floor(now / 1000) + DELEGATION_TTL_S }));
  return `${body}.${b64(hmac(process.env.AI_DELEGATION_SECRET!, body))}`;
}
export function readDelegation(token: string | undefined, now = Date.now()): Delegation | null {
  if (!token || !process.env.AI_DELEGATION_SECRET) return null;
  const [body, sig] = token.split('.');
  if (!body || !sig || !same(Buffer.from(sig, 'base64url'), hmac(process.env.AI_DELEGATION_SECRET, body))) return null;
  try {
    const d = JSON.parse(Buffer.from(body, 'base64url').toString()) as Delegation;
    return typeof d.exp === 'number' && d.exp * 1000 > now && d.t && d.u && d.m && d.r ? d : null;
  } catch { return null; }
}

/** Callback signature check with a 5-minute clock skew window. */
export function verifyCallback(header: string | undefined, raw: Buffer | undefined, now = Date.now()) {
  const secret = process.env.AI_CALLBACK_SECRET;
  if (!secret || !header || !raw) return false;
  const parts = Object.fromEntries(header.split(',').map((p) => p.trim().split('=') as [string, string]));
  const ts = Number(parts.t);
  if (!Number.isFinite(ts) || Math.abs(now / 1000 - ts) > 300 || !parts.v1) return false;
  return same(Buffer.from(parts.v1, 'hex'), hmac(secret, `${ts}.${raw.toString()}`));
}
export const signCallback = (raw: string, secret: string, ts = Math.floor(Date.now() / 1000)) => `t=${ts},v1=${hmac(secret, `${ts}.${raw}`).toString('hex')}`;

export const bearerIs = (header: string | undefined, expected: string | undefined) =>
  !!expected && !!header && same(Buffer.from(header), Buffer.from(`Bearer ${expected}`));

/** Starts a run on the AI service. Returns its id, or a reason. */
export async function startRun(body: unknown): Promise<{ ok: true; externalRunId: string } | { ok: false; error: string }> {
  const cfg = aiConfig();
  if (!cfg.configured) return { ok: false, error: 'not_configured' };
  try {
    const r = await fetch(`${cfg.url}/v1/runs`, { method: 'POST', signal: AbortSignal.timeout(5000), headers: { Authorization: `Bearer ${process.env.AI_SERVICE_KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const out = await r.json().catch(() => ({})) as { externalRunId?: string };
    if (r.status === 202 && out.externalRunId) return { ok: true, externalRunId: String(out.externalRunId) };
    return { ok: false, error: `HTTP ${r.status}` };
  } catch (e) { return { ok: false, error: e instanceof Error && e.name === 'TimeoutError' ? 'timeout' : 'network_error' }; }
}
export async function cancelRun(externalRunId: string) {
  const cfg = aiConfig();
  if (!cfg.configured) return;
  await fetch(`${cfg.url}/v1/runs/${encodeURIComponent(externalRunId)}:cancel`, { method: 'POST', signal: AbortSignal.timeout(5000), headers: { Authorization: `Bearer ${process.env.AI_SERVICE_KEY}` } }).catch(() => undefined);
}

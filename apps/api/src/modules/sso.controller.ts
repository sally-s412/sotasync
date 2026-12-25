/**
 * Third-party sign-in with Google and Microsoft (OpenID Connect, authorization code + PKCE).
 *
 * Flow: the web app sends the browser to /auth/sso/:provider/start; we redirect to the provider with a random state,
 * nonce and PKCE challenge kept in a short-lived httpOnly cookie. The provider redirects back to
 * /auth/sso/:provider/callback; we trade the code for an ID token directly with the provider (TLS + client secret, so
 * the token's claims are trusted without a signature check, as OIDC Core 3.1.3.7 allows), require a verified email,
 * then find, link or create the user. The browser gets a one-time code on /auth/callback, which the web app trades
 * for a session at POST /auth/sso/exchange. The session token never appears in a URL.
 *
 * A provider is offered only when its client id and secret are set (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET,
 * MICROSOFT_CLIENT_ID / MICROSOFT_CLIENT_SECRET). Apple is not offered: it needs a paid Apple Developer account.
 * Signing in never creates or joins a workspace: that still needs the first-workspace bootstrap or an invitation.
 */
import { Body, Controller, Get, HttpCode, Param, Post, Query, Req, Res } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import type { Request, Response } from 'express';
import { audit } from '../platform/audit.js';
import { hashPassword, issueSession } from '../platform/auth.js';
import { db, isUniqueViolation } from '../platform/db.js';
import { newId, sha256 } from '../platform/ids.js';
import { problems, Problem } from '../platform/problem.js';
import { V } from '../platform/validate.js';

type ProviderKey = 'google' | 'microsoft';
interface ProviderDef {
  env: string;
  authUrl: string;
  tokenUrl: string;
  extraAuth: Record<string, string>;
  issuer: (iss: string) => boolean;
  /** Email we may trust for account matching, or null when the provider does not vouch for it. */
  verifiedEmail: (c: Claims) => string | null;
}
interface Claims { iss?: string; aud?: string | string[]; exp?: number; nonce?: string; sub?: string; email?: string; email_verified?: boolean | string; name?: string; tid?: string; xms_edov?: boolean | string }

/** Microsoft personal accounts (Outlook.com, Hotmail): their email is owned and verified by Microsoft. */
const MS_CONSUMER_TENANT = '9188040d-6c67-4c5b-b112-36a304b66dad';
const truthy = (v: unknown) => v === true || v === 'true' || v === 1 || v === '1';

const PROVIDERS: Record<ProviderKey, ProviderDef> = {
  google: {
    env: 'GOOGLE',
    authUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenUrl: 'https://oauth2.googleapis.com/token',
    extraAuth: { prompt: 'select_account' },
    issuer: (iss) => iss === 'https://accounts.google.com' || iss === 'accounts.google.com',
    verifiedEmail: (c) => (c.email && truthy(c.email_verified) ? c.email : null),
  },
  microsoft: {
    env: 'MICROSOFT',
    authUrl: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize',
    tokenUrl: 'https://login.microsoftonline.com/common/oauth2/v2.0/token',
    extraAuth: { prompt: 'select_account' },
    issuer: (iss) => /^https:\/\/login\.microsoftonline\.com\/[0-9a-f-]{36}\/v2\.0$/.test(iss),
    // Work and school accounts: the email claim is set by the organisation's admin and is only trusted when the
    // "xms_edov" (email domain owner verified) optional claim says so. Personal accounts are always verified.
    verifiedEmail: (c) => (c.email && (c.tid === MS_CONSUMER_TENANT || truthy(c.xms_edov)) ? c.email : null),
  },
};

const isKey = (p: string): p is ProviderKey => p === 'google' || p === 'microsoft';
const creds = (p: ProviderKey) => {
  const e = PROVIDERS[p].env;
  const id = process.env[`${e}_CLIENT_ID`], secret = process.env[`${e}_CLIENT_SECRET`];
  return id && secret ? { id, secret } : null;
};
/** Test-only endpoint override (a local fake provider); ignored on Vercel. */
const endpoint = (p: ProviderKey, kind: 'AUTH' | 'TOKEN') =>
  (process.env.VERCEL !== '1' && process.env[`SSO_${PROVIDERS[p].env}_${kind}_URL`]) || (kind === 'AUTH' ? PROVIDERS[p].authUrl : PROVIDERS[p].tokenUrl);

export const configuredProviders = (): ProviderKey[] => (Object.keys(PROVIDERS) as ProviderKey[]).filter((p) => creds(p));

/** Public origin of the app: APP_URL, else the Vercel production domain, else the request's own host (local dev). */
export function appOrigin(req: Request) {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/+$/, '');
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  return `${req.protocol}://${req.get('host')}`;
}
const callbackUrl = (req: Request, p: ProviderKey) => `${appOrigin(req)}/api/v1/auth/sso/${p}/callback`;

const COOKIE = 'ss_sso';
const COOKIE_PATH = '/api/v1/auth/sso';
const FLOW_TTL_S = 600;
const CODE_TTL_MS = 2 * 60 * 1000;
const b64url = (b: Buffer) => b.toString('base64url');

function readCookie(req: Request, name: string) {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return undefined;
}
function setFlowCookie(res: Response, req: Request, value: string | null) {
  const secure = appOrigin(req).startsWith('https://');
  res.setHeader('Set-Cookie', `${COOKIE}=${value ? encodeURIComponent(value) : ''}; Path=${COOKIE_PATH}; HttpOnly; SameSite=Lax; Max-Age=${value ? FLOW_TTL_S : 0}${secure ? '; Secure' : ''}`);
}

function decodeIdToken(t: unknown): Claims | null {
  if (typeof t !== 'string') return null;
  const parts = t.split('.');
  if (parts.length !== 3) return null;
  try { return JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as Claims; } catch { return null; }
}

type Outcome = { userId: string; linked: boolean; created: boolean } | { failure: 'SSO_EMAIL_UNVERIFIED' | 'SSO_FAILED' };

async function resolveUser(p: ProviderKey, c: Claims): Promise<Outcome> {
  const sub = c.sub!;
  const known = await db().userIdentity.findUnique({ where: { provider_subject: { provider: p, subject: sub } } });
  if (known) {
    await db().userIdentity.update({ where: { id: known.id }, data: { lastUsedAt: new Date() } });
    return { userId: known.userId, linked: false, created: false };
  }
  const raw = PROVIDERS[p].verifiedEmail(c);
  if (!raw) return { failure: 'SSO_EMAIL_UNVERIFIED' };
  const email = raw.trim().toLowerCase();
  if (email.length > 254 || !email.includes('@')) return { failure: 'SSO_FAILED' };
  const existing = await db().user.findUnique({ where: { email } });
  const userId = existing?.id ?? newId('usr');
  try {
    await db().$transaction(async (tx) => {
      if (!existing) {
        const name = (c.name ?? '').trim().slice(0, 100);
        // No usable password: a random one nobody knows. Password sign-in can be added later via password reset.
        await tx.user.create({ data: { id: userId, email, displayName: name.length >= 2 ? name : email.split('@')[0], passwordHash: await hashPassword(b64url(randomBytes(32))) } });
        await audit(tx, { tenantId: null, actorUserId: userId, action: 'account.registered', entity: 'user', entityId: userId, after: { via: p } });
      } else {
        await audit(tx, { tenantId: null, actorUserId: userId, action: 'account.identity_linked', entity: 'user', entityId: userId, after: { provider: p } });
      }
      await tx.userIdentity.create({ data: { id: newId('uid'), provider: p, subject: sub, userId, email } });
    });
  } catch (e) {
    // Two callbacks racing for the same identity or email: the other one won, use what it stored.
    if (!isUniqueViolation(e)) throw e;
    const again = await db().userIdentity.findUnique({ where: { provider_subject: { provider: p, subject: sub } } });
    if (!again) return { failure: 'SSO_FAILED' };
    return { userId: again.userId, linked: false, created: false };
  }
  return { userId, linked: !!existing, created: !existing };
}

@Controller('auth/sso')
export class SsoController {
  /** Providers with credentials configured; an empty list hides third-party sign-in in the web app. */
  @Get('providers')
  providers() { return { providers: configuredProviders() }; }

  @Get(':provider/start')
  start(@Param('provider') provider: string, @Req() req: Request, @Res() res: Response) {
    const back = `${appOrigin(req)}/auth/callback`;
    if (!isKey(provider) || !creds(provider)) return res.redirect(302, `${back}?error=failed`);
    const state = b64url(randomBytes(24)), nonce = b64url(randomBytes(24)), verifier = b64url(randomBytes(48));
    setFlowCookie(res, req, JSON.stringify({ p: provider, s: state, n: nonce, v: verifier }));
    const q = new URLSearchParams({
      client_id: creds(provider)!.id, response_type: 'code', scope: 'openid email profile', redirect_uri: callbackUrl(req, provider),
      state, nonce, code_challenge: b64url(createHash('sha256').update(verifier).digest()), code_challenge_method: 'S256', ...PROVIDERS[provider].extraAuth,
    });
    return res.redirect(302, `${endpoint(provider, 'AUTH')}?${q}`);
  }

  @Get(':provider/callback')
  async callback(@Param('provider') provider: string, @Query() q: Record<string, string>, @Req() req: Request, @Res() res: Response) {
    const back = `${appOrigin(req)}/auth/callback`;
    let flow: { p?: string; s?: string; n?: string; v?: string } = {};
    try { flow = JSON.parse(readCookie(req, COOKIE) ?? '{}'); } catch { /* no flow */ }
    setFlowCookie(res, req, null);
    if (typeof q.error === 'string') return res.redirect(302, `${back}?error=${q.error === 'access_denied' ? 'access_denied' : 'failed'}`);
    const c = isKey(provider) ? creds(provider) : null;
    if (!c || !isKey(provider) || flow.p !== provider || !flow.s || flow.s !== q.state || typeof q.code !== 'string' || q.code.length > 4096) {
      return res.redirect(302, `${back}?error=failed`);
    }
    let claims: Claims | null = null;
    try {
      const r = await fetch(endpoint(provider, 'TOKEN'), {
        method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body: new URLSearchParams({ grant_type: 'authorization_code', code: q.code, redirect_uri: callbackUrl(req, provider), client_id: c.id, client_secret: c.secret, code_verifier: flow.v! }),
        signal: AbortSignal.timeout(10_000),
      });
      if (r.ok) claims = decodeIdToken(((await r.json()) as { id_token?: unknown }).id_token);
    } catch { claims = null; }
    const aud = claims && (Array.isArray(claims.aud) ? claims.aud : [claims.aud]);
    const valid = !!claims && !!claims.sub && !!claims.iss && PROVIDERS[provider].issuer(claims.iss) && !!aud?.includes(c.id)
      && typeof claims.exp === 'number' && claims.exp * 1000 > Date.now() && claims.nonce === flow.n;
    const outcome: Outcome = valid ? await resolveUser(provider, claims!) : { failure: 'SSO_FAILED' };
    const code = b64url(randomBytes(32));
    await db().ssoLoginCode.create({
      data: 'failure' in outcome
        ? { codeHash: sha256(code), provider, failure: outcome.failure, expiresAt: new Date(Date.now() + CODE_TTL_MS) }
        : { codeHash: sha256(code), provider, userId: outcome.userId, linked: outcome.linked, created: outcome.created, expiresAt: new Date(Date.now() + CODE_TTL_MS) },
    });
    return res.redirect(302, `${back}?code=${code}`);
  }

  @Post('exchange')
  @HttpCode(200)
  async exchange(@Body() body: unknown) {
    const v = new V(body);
    const code = v.str('code', { required: true, max: 200 });
    v.done();
    const hash = sha256(code!);
    // Single use: only the request that flips usedAt from null wins.
    const won = await db().ssoLoginCode.updateMany({ where: { codeHash: hash, usedAt: null, expiresAt: { gt: new Date() } }, data: { usedAt: new Date() } });
    const row = won.count === 1 ? await db().ssoLoginCode.findUnique({ where: { codeHash: hash } }) : null;
    if (!row) throw problems.badRequest('SSO_CODE_INVALID', 'Phiên đăng nhập đã hết hạn. Vui lòng thử lại.');
    if (row.failure === 'SSO_EMAIL_UNVERIFIED') throw new Problem(403, 'SSO_EMAIL_UNVERIFIED', 'Forbidden', 'Email của tài khoản này chưa được nhà cung cấp xác minh.');
    if (row.failure || !row.userId) throw problems.badRequest('SSO_FAILED', 'Không thể đăng nhập. Vui lòng thử lại.');
    const u = await db().user.findUnique({ where: { id: row.userId } });
    if (!u) throw problems.badRequest('SSO_FAILED', 'Không thể đăng nhập. Vui lòng thử lại.');
    const s = await issueSession(u.id, null);
    return { token: s.token, expiresAt: s.expiresAt.toISOString(), displayName: u.displayName, email: u.email, linked: row.linked, created: row.created };
  }
}

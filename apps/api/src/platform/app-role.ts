import { createHash } from 'node:crypto';

/** Login role the app connects as (member of app_rw: no BYPASSRLS, no DELETE on business data). */
export const DEFAULT_APP_ROLE = 'sotasync_app';

/**
 * Password of the app role when APP_DB_PASSWORD is not set: derived from the owner's password, so a deployment that
 * only has the owner connection (e.g. Vercel's Neon integration) needs no extra secret. Whoever holds the owner
 * password can already reset this role, so deriving it gives nothing away.
 */
export function derivedAppPassword(ownerPassword: string): string {
  return createHash('sha256').update(`sotasync-app-role:${ownerPassword}`).digest('base64url').slice(0, 32);
}

/** Owner and app-role settings for a database URL, honouring APP_DB_USER / APP_DB_PASSWORD when set. */
export function appRoleFor(ownerUrl: string, env: NodeJS.ProcessEnv = process.env): { user: string; password: string } {
  const u = new URL(ownerUrl);
  return { user: env.APP_DB_USER || DEFAULT_APP_ROLE, password: env.APP_DB_PASSWORD || derivedAppPassword(decodeURIComponent(u.password)) };
}

/**
 * Connection string the app uses at runtime. DATABASE_URL is normally the app role already (manual setup) and is used
 * as is. When Vercel's Neon integration provides it (DATABASE_URL_UNPOOLED or POSTGRES_URL_NON_POOLING is present) it is the owner, so the app
 * switches to the app role on the same pooled host instead of running as owner.
 */
export function runtimeDatabaseUrl(env: NodeJS.ProcessEnv = process.env): string | undefined {
  const url = env.DATABASE_URL;
  if (!url || !(env.DATABASE_URL_UNPOOLED || env.POSTGRES_URL_NON_POOLING)) return url;
  const u = new URL(url);
  const role = appRoleFor(url, env);
  if (decodeURIComponent(u.username) === role.user) return url;
  u.username = encodeURIComponent(role.user);
  u.password = encodeURIComponent(role.password);
  return u.toString();
}

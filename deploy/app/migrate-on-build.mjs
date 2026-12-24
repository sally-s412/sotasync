// Runs during the Vercel build (see vercel.json), after the API is compiled: applies the additive, checksum-guarded
// migrations and creates or refreshes the app role, using the owner connection that Vercel's Neon integration
// provides (DATABASE_URL_UNPOOLED). DIRECT_URL wins when set. With no database connected yet it skips, so the
// first deploy still succeeds; connect Neon and redeploy. The function itself never migrates on boot.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const owner = process.env.DIRECT_URL || process.env.DATABASE_URL_UNPOOLED || process.env.POSTGRES_URL_NON_POOLING;
if (!owner) {
  console.log('[migrate] No database connected yet: skipped. Connect Neon (Storage tab) and redeploy.');
  process.exit(0);
}
const { appRoleFor } = await import('../../apps/api/dist/platform/app-role.js');
const role = appRoleFor(owner);
const script = fileURLToPath(new URL('../../apps/api/scripts/migrate.mjs', import.meta.url));
const r = spawnSync(process.execPath, [script], {
  stdio: 'inherit',
  env: { ...process.env, DIRECT_URL: owner, APP_DB_USER: role.user, APP_DB_PASSWORD: role.password },
});
process.exit(r.status ?? 1);

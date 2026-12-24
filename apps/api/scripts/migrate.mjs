// Applies prisma/migrations/*/migration.sql in order, once each, inside a transaction per file.
// Runs with the owner connection (DIRECT_URL, unpooled). Never runs on app boot.
// Optional: APP_DB_USER + APP_DB_PASSWORD create/refresh the login role the app uses (member of app_rw).
import { readdirSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const url = process.env.DIRECT_URL || process.env.DATABASE_URL;
if (!url) { console.error('DIRECT_URL is required'); process.exit(1); }
const dir = fileURLToPath(new URL('../prisma/migrations/', import.meta.url));
const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  await client.query(`CREATE TABLE IF NOT EXISTS "_sotasync_migrations" (name TEXT PRIMARY KEY, checksum TEXT NOT NULL, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
  const done = new Map((await client.query('SELECT name, checksum FROM "_sotasync_migrations"')).rows.map((r) => [r.name, r.checksum]));
  for (const name of readdirSync(dir).filter((n) => /^\d{12}_/.test(n)).sort()) {
    const sql = readFileSync(`${dir}${name}/migration.sql`, 'utf8');
    const sum = createHash('sha256').update(sql).digest('hex');
    if (done.has(name)) {
      if (done.get(name) !== sum) throw new Error(`Migration ${name} was edited after it was applied. Add a new migration instead.`);
      continue;
    }
    await client.query('BEGIN');
    try {
      await client.query(sql);
      await client.query('INSERT INTO "_sotasync_migrations"(name, checksum) VALUES ($1, $2)', [name, sum]);
      await client.query('COMMIT');
      console.log('applied', name);
    } catch (e) { await client.query('ROLLBACK'); throw e; }
  }
  const { APP_DB_USER: user, APP_DB_PASSWORD: pass } = process.env;
  if (user && pass) {
    if (!/^[a-z_][a-z0-9_]{2,62}$/.test(user)) throw new Error('APP_DB_USER must be a plain lower-case identifier');
    const found = (await client.query('SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = $1', [user])).rows[0];
    const lit = (await client.query('SELECT quote_literal($1) AS q', [pass])).rows[0].q;
    if (found) {
      // Owners that are not superusers (Neon, managed Postgres) may not touch SUPERUSER/BYPASSRLS, so refuse instead.
      if (found.rolsuper || found.rolbypassrls) throw new Error(`${user} must not be a superuser or bypass RLS`);
      await client.query(`ALTER ROLE ${user} LOGIN PASSWORD ${lit}`);
    } else {
      await client.query(`CREATE ROLE ${user} LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD ${lit}`);
    }
    await client.query(`GRANT app_rw TO ${user}`);
    console.log('app role ready:', user);
  }
} finally { await client.end(); }

// Operator tool: create an organisation (workspace) and make an existing account its owner.
// Self-service workspace creation is off in Staging/Production (invitation-only decision), so this is how the first
// workspace of a customer is created. Runs with the owner connection; writes an audit event.
//
//   DIRECT_URL=postgresql://... node scripts/create-workspace.mjs --name "Công ty ABC" --owner owner@abc.vn [--modules crm,sales]
import { randomBytes } from 'node:crypto';
import pg from 'pg';

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, all) => (v.startsWith('--') ? [...a, [v.slice(2), all[i + 1]]] : a), []));
const name = (args.name ?? '').trim();
const email = (args.owner ?? '').trim().toLowerCase();
const modules = (args.modules ?? 'crm,sales').split(',').map((m) => m.trim()).filter(Boolean);
if (name.length < 2 || name.length > 100 || !email.includes('@')) {
  console.error('usage: --name "<2-100 chars>" --owner <email of a registered account> [--modules crm,sales,care]');
  process.exit(2);
}
if (modules.some((m) => !['crm', 'sales', 'care', 'hrm'].includes(m))) { console.error('modules: crm, sales, care, hrm'); process.exit(2); }
if (!process.env.DIRECT_URL) { console.error('DIRECT_URL is required (owner connection)'); process.exit(2); }

const id = (p) => `${p}_${randomBytes(12).toString('hex')}`;
const c = new pg.Client({ connectionString: process.env.DIRECT_URL });
await c.connect();
try {
  await c.query('BEGIN');
  const u = (await c.query('SELECT id FROM "User" WHERE email = $1', [email])).rows[0];
  if (!u) throw new Error(`No account for ${email}. The owner registers first, then run this again.`);
  const tenantId = id('ten'); const memberId = id('mem');
  await c.query('INSERT INTO "Tenant"(id, name, modules, "createdBy") VALUES ($1, $2, $3, $4)', [tenantId, name, modules, u.id]);
  await c.query(`INSERT INTO "Membership"(id, "tenantId", "userId", role) VALUES ($1, $2, $3, 'owner')`, [memberId, tenantId, u.id]);
  await c.query(`SELECT set_config('app.tenant_id', $1, true)`, [tenantId]);
  await c.query(`INSERT INTO "AuditEvent"(id, "tenantId", "actorUserId", action, entity, "entityId", after) VALUES ($1, $2, NULL, 'workspace.created_by_operator', 'workspace', $2, $3)`,
    [id('aud'), tenantId, JSON.stringify({ name, modules, owner: email })]);
  await c.query('COMMIT');
  console.log(JSON.stringify({ tenantId, name, modules, owner: email }));
} catch (e) {
  await c.query('ROLLBACK'); console.error(String(e.message ?? e)); process.exitCode = 1;
} finally { await c.end(); }

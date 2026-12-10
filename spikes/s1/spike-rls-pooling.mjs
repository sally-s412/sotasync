// Spike S1b: is tenant context safe under PgBouncer transaction pooling (Neon's pooler mode)?
// Pool for this alias has ONE server connection, so every client shares it — worst case for leaks.
import pg from 'pg';
const url = process.env.POOLED_URL;
const client = async () => { const c = new pg.Client({ connectionString: url }); await c.connect(); return c; };
const count = async (c) => Number((await c.query('select count(*)::int n from spike_items')).rows[0].n);

// A. Anti-pattern: session-level SET outside a transaction
const c1 = await client(), c2 = await client();
await c1.query("set app.tenant_id = 'org_a'");
const leaked = await count(c2);  // c2 never set a tenant
console.log(`A. session SET by client1, client2 (no tenant) sees ${leaked} rows -> ${leaked > 0 ? 'LEAK (forbidden pattern)' : 'no leak'}`);
await c1.query('reset app.tenant_id');

// B. Approved pattern: set_config(..., true) as first statement inside an explicit transaction
const scoped = async (c, tenant) => {
  await c.query('begin');
  try { await c.query("select set_config('app.tenant_id', $1, true)", [tenant]);
        const r = await c.query('select tenant_id, count(*)::int n from spike_items group by tenant_id');
        await c.query('commit'); return r.rows; }
  catch (e) { await c.query('rollback'); throw e; }
};
const clients = await Promise.all(Array.from({ length: 20 }, client));
let wrong = 0, total = 0;
await Promise.all(clients.map(async (c, i) => {
  for (let k = 0; k < 25; k++) {
    const t = (i + k) % 2 ? 'org_a' : 'org_b';
    const rows = await scoped(c, t); total++;
    if (rows.length !== 1 || rows[0].tenant_id !== t || rows[0].n !== (t === 'org_a' ? 50 : 30)) wrong++;
  }
}));
const after = await count(c2);
console.log(`B. ${total} interleaved tenant-scoped transactions from 20 clients over 1 pooled server connection: ${wrong} wrong results; unscoped query afterwards sees ${after} rows`);

// C. Write isolation: tenant org_b cannot insert a row for org_a
await c2.query('begin'); await c2.query("select set_config('app.tenant_id','org_b',true)");
let blocked = false; try { await c2.query("insert into spike_items(tenant_id,name) values ('org_a','x')"); } catch (e) { blocked = /row-level security/.test(e.message); }
await c2.query('rollback');
console.log(`C. cross-tenant insert blocked by RLS WITH CHECK: ${blocked}`);
for (const c of [c1, c2, ...clients]) await c.end();
process.exit(leaked > 0 && wrong === 0 && after === 0 && blocked ? 0 : 1);

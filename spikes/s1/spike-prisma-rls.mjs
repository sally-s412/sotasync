// Spike S1c: the Prisma 7 + adapter-pg pattern planned for ADR-003 (forTenant) under transaction pooling.
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './dist/generated/prisma/client.js';
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.POOLED_URL, max: 5 }) });
// Batch transaction: set_config is transaction-local and runs on the same server connection as the query.
const forTenant = (tenant, query) => db.$transaction([db.$executeRaw`select set_config('app.tenant_id', ${tenant}, true)`, query()]).then((r) => r[1]);
let wrong = 0; const N = 300;
await Promise.all(Array.from({ length: N }, async (_, i) => {
  const t = i % 2 ? 'org_a' : 'org_b';
  const rows = await forTenant(t, () => db.$queryRaw`select tenant_id, count(*)::int n from spike_items group by tenant_id`);
  if (rows.length !== 1 || rows[0].tenant_id !== t) wrong++;
}));
// Interactive transaction (used by KimKim write paths): set_config first, then work.
const inter = await db.$transaction(async (tx) => { await tx.$executeRaw`select set_config('app.tenant_id', 'org_a', true)`; return tx.$queryRaw`select count(*)::int n from spike_items`; });
const bare = await db.$queryRaw`select count(*)::int n from spike_items`;
console.log(`Prisma batch tx: ${N} concurrent tenant-scoped queries, ${wrong} wrong; interactive tx sees ${inter[0].n} (expect 50); unscoped query sees ${bare[0].n} (expect 0)`);
await db.$disconnect(); process.exit(wrong === 0 && inter[0].n === 50 && bare[0].n === 0 ? 0 : 1);

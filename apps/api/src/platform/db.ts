import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, Prisma } from '../generated/prisma/client.js';

export type Tx = Prisma.TransactionClient;
export { Prisma };

let client: PrismaClient | undefined;

/** One client per process. DATABASE_URL is the pooled connection of the app role (app_rw), never the owner. */
export function db(): PrismaClient {
  if (!client) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error('DATABASE_URL is not set');
    client = new PrismaClient({ adapter: new PrismaPg({ connectionString: url, max: Number(process.env.DB_POOL_MAX ?? 5), connectionTimeoutMillis: 10_000 }) });
  }
  return client;
}

/**
 * Runs `fn` in one transaction whose first statement binds the tenant for row-level security.
 * Transaction-local (`set_config(..., true)`), so it is safe behind a transaction pooler (spike S1).
 */
export function withTenant<T>(tenantId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db().$transaction(async (tx) => {
    await tx.$queryRaw`SELECT set_config('app.tenant_id', ${tenantId}, true)`;
    return fn(tx);
  });
}

export async function closeDb() { await client?.$disconnect(); client = undefined; }

export const isUniqueViolation = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';

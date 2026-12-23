import { defineConfig } from 'prisma/config';

// Only `prisma generate` uses this file; migrations are plain SQL applied by scripts/migrate.mjs.
export default defineConfig({ schema: 'prisma/schema.prisma' });

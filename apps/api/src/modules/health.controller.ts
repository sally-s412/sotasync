import { Controller, Get, Res } from '@nestjs/common';
import type { Response } from 'express';
import { db } from '../platform/db.js';

/** No data, no auth. `readyz` checks the database; `healthz` only the process. */
@Controller()
export class HealthController {
  @Get('healthz')
  health() { return { status: 'ok' }; }

  @Get('readyz')
  async ready(@Res({ passthrough: true }) res: Response) {
    try { await db().$queryRaw`SELECT 1`; return { status: 'ok' }; }
    catch { res.status(503); return { status: 'unavailable' }; }
  }
}

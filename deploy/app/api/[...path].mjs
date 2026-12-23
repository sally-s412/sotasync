// Vercel Node function: serves /api/* with the NestJS app from apps/api (same domain as the web app, so the
// browser calls /api/v1 without CORS). Built by `npm run build -w @sotasync/api` in the project's build command.
// Migrations are NOT run here; run `npm run db:migrate -w @sotasync/api` with DIRECT_URL before promoting a build.
import { createApp } from '../../../apps/api/dist/app.js';

let ready;
async function handler() {
  ready ??= (async () => {
    const app = await createApp();
    await app.init();
    return app.getHttpAdapter().getInstance();
  })();
  return ready;
}

export default async function (req, res) {
  const express = await handler();
  express(req, res);
}

// Vercel Node function: every /api/* request is rewritten here (vercel.json) and served by the NestJS app from apps/api (same domain as the web app, so the
// browser calls /api/v1 without CORS). Built by `npm run build -w @sotasync/api` in the project's build command.
// Migrations are NOT run here: the build runs deploy/app/migrate-on-build.mjs (or run npm run db:migrate by hand).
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

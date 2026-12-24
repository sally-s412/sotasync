// Smoke test of the function produced by `vercel build` for deploy/app: loads the bundled handler exactly as Vercel
// would and checks health, readiness (DATABASE_URL), Swagger, auth and JSON body parsing.
// Also checks that the build's routing table sends nested /api paths (e.g. /api/v1/readyz) to that function.
// Usage: DATABASE_URL=... node qa/vercel-fn-smoke.mjs <repo>/.vercel/output
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';

const out = process.argv[2];
const dir = `${out}/functions/api/index.func`;
const cfg = JSON.parse(readFileSync(`${dir}/.vc-config.json`, 'utf8'));

// Routing: first rewrite (after the filesystem phase) whose pattern matches must point at the function.
const routes = JSON.parse(readFileSync(`${out}/config.json`, 'utf8')).routes;
const routeOf = (path) => {
  let afterFs = false;
  for (const r of routes) {
    if (r.handle) { if (r.handle === 'filesystem') afterFs = true; else if (afterFs) break; continue; }
    if (!afterFs || !r.dest || r.continue) continue;
    if (new RegExp(r.src).test(path)) return r.dest.split('?')[0];
  }
  return null;
};
let failed = 0;
for (const p of ['/api/v1/readyz', '/api/v1/quotations/quo_1:approve', '/api/v1/docs']) {
  const d = routeOf(p);
  console.log(`${d === '/api' ? 'ok  ' : 'FAIL'} route ${p} -> ${d}`); if (d !== '/api') failed++;
}
const spa = routeOf('/app/crm/leads');
console.log(`${spa === '/' ? 'ok  ' : 'FAIL'} route /app/crm/leads -> ${spa}`); if (spa !== '/') failed++;
process.env.VERCEL = '1';
const mod = await import(pathToFileURL(`${dir}/${cfg.handler}`).href);
const fn = mod.default?.default ?? mod.default;
const srv = createServer((q, s) => fn(q, s));
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const B = `http://127.0.0.1:${srv.address().port}/api/v1`;
const checks = [['/healthz', 200], ['/readyz', 200], ['/docs', 200], ['/openapi.json', 200], ['/customers', 401]];
for (const [p, want] of checks) {
  const got = (await fetch(B + p)).status;
  console.log(`${got === want ? 'ok  ' : 'FAIL'} GET ${p} -> ${got}`); if (got !== want) failed++;
}
const login = await fetch(`${B}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'nobody@qa.sotasync.test', password: 'not-the-password-1' }) });
console.log(`${login.status === 401 ? 'ok  ' : 'FAIL'} POST /auth/login (JSON body parsed) -> ${login.status}`); if (login.status !== 401) failed++;
srv.close();
process.exit(failed ? 1 : 0);

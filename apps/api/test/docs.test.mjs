import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { dropDatabase, setupDatabase, startApi, stopApi } from './helpers.mjs';

let base;
before(async () => { await setupDatabase(); base = await startApi(); });
after(async () => { delete process.env.API_DOCS; await stopApi(); await dropDatabase(); });

test('serves the OpenAPI document and Swagger UI without auth; API_DOCS=off hides both', async () => {
  const spec = await fetch(`${base}/openapi.json`);
  assert.equal(spec.status, 200);
  const doc = await spec.json();
  assert.equal(doc.openapi, '3.1.0');
  assert.deepEqual(doc.servers, [{ url: '/api/v1', description: 'Cùng máy chủ với ứng dụng' }]);
  for (const p of ['/leads', '/quotations/{quotationId}:approve', '/emails', '/ai/runs', '/integrations/webhooks', '/docs']) assert.ok(doc.paths[p], p);
  assert.ok(doc.components.securitySchemes.bearerAuth);

  const ui = await fetch(`${base}/docs`);
  assert.equal(ui.status, 200);
  assert.match(ui.headers.get('content-type'), /text\/html/);
  const html = await ui.text();
  assert.match(html, /SwaggerUIBundle\(\{ url: 'openapi.json'/);
  assert.match(html, /swagger-ui-dist@5\.17\.14/);

  process.env.API_DOCS = 'off';
  assert.equal((await fetch(`${base}/openapi.json`)).status, 404);
  assert.equal((await fetch(`${base}/docs`)).status, 404);
});

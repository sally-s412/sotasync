import { Controller, Get, Header } from '@nestjs/common';
import { problems } from '../platform/problem.js';
import { OPENAPI_SPEC } from '../docs/openapi.js';

const UI_VERSION = '5.17.14';
const CDN = `https://cdn.jsdelivr.net/npm/swagger-ui-dist@${UI_VERSION}`;

/** Off only when API_DOCS=off. The spec is the public contract; it holds no data or secrets. */
const enabled = () => process.env.API_DOCS !== 'off';

const page = `<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>SotaSync API</title>
<link rel="stylesheet" href="${CDN}/swagger-ui.css">
<style>body{margin:0}.swagger-ui .topbar{display:none}</style>
</head>
<body>
<div id="ui">Đang tải tài liệu…</div>
<script src="${CDN}/swagger-ui-bundle.js" crossorigin="anonymous"></script>
<script>
SwaggerUIBundle({ url: 'openapi.json', dom_id: '#ui', docExpansion: 'list', defaultModelsExpandDepth: 0,
  filter: true, persistAuthorization: true, tryItOutEnabled: false });
</script>
</body>
</html>`;

/** Swagger UI at /api/v1/docs and the bundled OpenAPI document at /api/v1/openapi.json. No auth. */
@Controller()
export class DocsController {
  @Get('openapi.json')
  @Header('Cache-Control', 'public, max-age=300')
  spec() {
    if (!enabled()) throw problems.notFound('Tài liệu API');
    return OPENAPI_SPEC;
  }

  @Get('docs')
  @Header('Content-Type', 'text/html; charset=utf-8')
  @Header('Cache-Control', 'public, max-age=300')
  ui() {
    if (!enabled()) throw problems.notFound('Tài liệu API');
    return page;
  }
}

// Generates TypeScript types from the OpenAPI files. `--check` fails if the committed output is stale (used in CI).
import openapiTS, { astToString } from 'openapi-typescript';
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
const root = fileURLToPath(new URL('..', import.meta.url));
const check = process.argv.includes('--check');
mkdirSync(root + 'src/generated', { recursive: true });
let stale = 0;
for (const f of readdirSync(root + 'openapi').filter((n) => n.endsWith('.yaml'))) {
  const ast = await openapiTS(pathToFileURL(root + 'openapi/' + f));
  const out = `// Generated from openapi/${f} by scripts/generate.mjs. Do not edit.\n` + astToString(ast);
  const target = root + 'src/generated/' + f.replace('.yaml', '.ts');
  if (check) { let cur = ''; try { cur = readFileSync(target, 'utf8'); } catch {} if (cur !== out) { stale++; console.error('stale: ' + target); } }
  else writeFileSync(target, out);
}
if (stale) process.exit(1);
console.log(check ? 'contracts up to date' : 'contracts generated');

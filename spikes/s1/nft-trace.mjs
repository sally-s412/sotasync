import { nodeFileTrace } from '@vercel/nft';
import { statSync } from 'node:fs';
import { join } from 'node:path';
const base = process.argv[2];
const { fileList } = await nodeFileTrace([join(base, 'dist/main.js')], { base });
let bytes = 0; const byPkg = {};
for (const f of fileList) { try { const s = statSync(join(base, f)); if (!s.isFile()) continue; bytes += s.size; const m = f.match(/node_modules\/((?:@[^/]+\/)?[^/]+)/); const k = m ? m[1] : '(app)'; byPkg[k] = (byPkg[k] || 0) + s.size; } catch {} }
console.log(`traced files: ${fileList.size}, total ${(bytes / 1048576).toFixed(1)} MB`);
console.log(Object.entries(byPkg).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `${k} ${(v / 1048576).toFixed(1)}MB`).join(' · '));

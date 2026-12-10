// Spike S1a: process start -> first successful /health (cold start proxy) and warm latency under concurrency.
import { spawn, execSync } from 'node:child_process';
const port = 3123, url = `http://127.0.0.1:${port}`;
const pct = (a, p) => a.slice().sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))];
const cold = [];
for (let i = 0; i < 5; i++) {
  const t0 = performance.now();
  const proc = spawn('node', ['--env-file-if-exists=.env', 'dist/main.js'], { env: { ...process.env, PORT: String(port) }, stdio: 'ignore' });
  for (;;) { try { const r = await fetch(url + '/health'); if (r.ok) break; } catch {} await new Promise((r) => setTimeout(r, 10)); }
  cold.push(performance.now() - t0);
  if (i < 4) { proc.kill(); await new Promise((r) => proc.on('exit', r)); }
  else {
    const token = execSync('node --env-file-if-exists=.env scripts/demo-token.mjs demo-a seller').toString().trim().split('\n').pop();
    const hit = async () => { const t = performance.now(); const r = await fetch(url + '/api/v1/me', { headers: { Authorization: 'Bearer ' + token } }); await r.text(); if (!r.ok) throw new Error('me ' + r.status); return performance.now() - t; };
    for (let k = 0; k < 20; k++) await hit();
    const seq = []; for (let k = 0; k < 100; k++) seq.push(await hit());
    const conc = await Promise.all(Array.from({ length: 50 }, hit));
    console.log(`warm GET /me sequential p50 ${pct(seq, .5).toFixed(1)} ms p95 ${pct(seq, .95).toFixed(1)} ms; 50 concurrent p50 ${pct(conc, .5).toFixed(1)} ms p95 ${pct(conc, .95).toFixed(1)} ms max ${Math.max(...conc).toFixed(1)} ms`);
    proc.kill();
  }
}
console.log(`cold start (spawn -> /health 200, incl. DB connect): ${cold.map((v) => v.toFixed(0)).join(', ')} ms; p50 ${pct(cold, .5).toFixed(0)} ms`);

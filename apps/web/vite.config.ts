import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Path-based routing (BrowserRouter); vercel.json rewrites unknown paths to index.html.
// API mode in local development: API_PROXY_TARGET=http://127.0.0.1:3000 proxies /api to a local backend,
// so the browser talks to one origin exactly as it will on the Staging/Production custom domain.
const target = process.env.API_PROXY_TARGET;
const proxy = target ? { '/api': { target, changeOrigin: false } } : undefined;
export default defineConfig({ plugins: [react()], base: '/', server: { proxy }, preview: { proxy } });

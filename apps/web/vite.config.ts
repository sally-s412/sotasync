import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Path-based routing (BrowserRouter); vercel.json rewrites unknown paths to index.html.
// API mode in local development: API_PROXY_TARGET=http://127.0.0.1:3000 proxies /api to a local backend,
// so the browser talks to one origin exactly as it will on the Staging/Production custom domain.
const target = process.env.API_PROXY_TARGET;
const proxy = target ? { '/api': { target, changeOrigin: false } } : undefined;

// `api-mock` (Production UI on in-memory adapters) is a dev/QA build. Refuse it for Vercel Production so mock
// data can never be served to customers (no silent mock in Production).
if (process.env.VITE_DATA_MODE === 'api-mock' && process.env.VERCEL_ENV === 'production') {
  throw new Error('VITE_DATA_MODE=api-mock is not allowed for a Vercel Production build');
}
export default defineConfig({ plugins: [react()], base: '/', server: { proxy }, preview: { proxy } });

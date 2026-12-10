import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Path-based routing (BrowserRouter); vercel.json rewrites unknown paths to index.html.
export default defineConfig({ plugins: [react()], base: '/' });

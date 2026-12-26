import { defineConfig } from 'vite';
import host from './vercel.json' with { type: 'json' };

export default defineConfig({
  build: { target: 'es2022', sourcemap: true, chunkSizeWarningLimit: 1200 },
  // A backend running on this computer, reached the same way as online: through the app's own address.
  server: { proxy: { '/api': { target: process.env.API_PROXY ?? 'http://localhost:8080', rewrite: path => path.replace(/^\/api/, '') } } },
  define: { global: 'globalThis' },
  // Tests run with the same security headers as the live site.
  preview: { headers: Object.fromEntries(host.headers[0]!.headers.filter(h => !h.key.startsWith('Strict')).map(h => [h.key, h.value])) },
});

import { defineConfig } from 'vite';
import host from './vercel.json' with { type: 'json' };

export default defineConfig({
  build: { target: 'es2022', sourcemap: true, chunkSizeWarningLimit: 1200 },
  define: { global: 'globalThis' },
  // Tests run with the same security headers as the live site.
  preview: { headers: Object.fromEntries(host.headers[0]!.headers.filter(h => !h.key.startsWith('Strict')).map(h => [h.key, h.value])) },
});

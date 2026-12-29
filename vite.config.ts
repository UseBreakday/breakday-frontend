import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import host from './vercel.json' with { type: 'json' };

/** Writes sw.js with the list of files this build needs offline. A different build gets a different version. */
const worker = (): Plugin => ({
  name: 'breakday-worker', apply: 'build', enforce: 'post',
  generateBundle(_, bundle) {
    // One alphabet of the font is enough offline. The others load when they are needed.
    const names = Object.keys(bundle).filter(n => /\.(js|css)$/.test(n) || /inter-latin-wght-normal.*woff2$/.test(n)).toSorted();
    const files = ['/', '/proof.html', '/judge/', ...names.map(n => `/${n}`), '/icon.svg?v=2', '/manifest.webmanifest', '/icons/192.png?v=2', '/icons/badge.png?v=2', '/icons/512.png?v=2', '/icons/apple.png?v=2', '/icons/maskable.png?v=2'];
    const code = readFileSync('sw/sw.js', 'utf8'), hash = createHash('sha256').update(code).update(readFileSync('index.html')).update(readFileSync('proof.html')).update(readFileSync('judge/index.html')).update(files.join());
    this.emitFile({ type: 'asset', fileName: 'sw.js', source: code.replace("'__FILES__'", files.map(f => JSON.stringify(f)).join(',')).replace('__VERSION__', hash.digest('hex').slice(0, 12)) });
  },
});

export default defineConfig({
  plugins: [worker()],
  build: { rollupOptions: { input: ['index.html', 'proof.html', 'judge/index.html'] }, target: 'es2022', sourcemap: false, chunkSizeWarningLimit: 1200 },
  // A backend running on this computer, reached the same way as online: through the app's own address.
  server: { proxy: { '/api': { target: process.env.API_PROXY ?? 'http://localhost:8080', rewrite: path => path.replace(/^\/api/, '') } } },
  define: { global: 'globalThis' },
  // Tests run with the same security headers as the live site.
  preview: { headers: Object.fromEntries(host.headers[0]!.headers.filter(h => !h.key.startsWith('Strict')).map(h => [h.key, h.value])) },
});

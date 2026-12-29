/* Keeps a copy of the app itself, so it opens without internet, and shows notifications.
   It never keeps answers from our service or from Stellar. The build fills in the two lines below. */
const VERSION = '__VERSION__', FILES = ['__FILES__'];
const CACHE = `breakday-${VERSION}`;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('breakday-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// An open page keeps its version until the person presses Refresh.
self.addEventListener('message', e => { if (e.data === 'refresh') self.skipWaiting(); });

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  // The newest page when there is internet, and our copy when there isn't, or when it is very slow.
  if (e.request.mode === 'navigate') {
    const slow = new Promise(done => { setTimeout(done, 5000); });
    e.respondWith((async () => {
      const path = url.pathname === '/judge' ? '/judge/' : url.pathname === '/index.html' ? '/' : url.pathname;
      const kept = FILES.includes(path) ? await caches.match(path, { cacheName: CACHE, ignoreVary: true }) : undefined;
      const fresh = fetch(e.request);
      if (!kept) return fresh;
      try { return await Promise.race([fresh, slow]) ?? kept; } catch { return kept; }
    })());
    return;
  }
  // Every other file has its fingerprint in its name, so a copy is never out of date.
  // Hosts say answers can vary, by compression for example. Ours never do.
  e.respondWith(caches.match(e.request, { ignoreVary: true }).then(kept => kept ?? fetch(e.request)));
});

/** Only places inside the app, whatever a notification says. */
const place = to => (typeof to === 'string' && /^#[a-z0-9-]{1,60}$/.test(to) ? to : '#notices');
self.addEventListener('push', e => {
  let n = {};
  try { n = e.data.json(); } catch { /* it still has to show something */ }
  e.waitUntil(self.registration.showNotification(String(n.title || 'Breakday'), { body: String(n.body || 'Something new is waiting for you.'), tag: String(n.tag || 'breakday'), icon: '/icons/192.png?v=2', badge: '/icons/badge.png?v=2', data: place(n.to) }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const to = place(e.notification.data);
  e.waitUntil((async () => {
    const open = (await self.clients.matchAll({ type: 'window' }))[0];
    if (!open) return self.clients.openWindow(`/${to}`);
    open.postMessage({ to });
    return open.focus();
  })());
});

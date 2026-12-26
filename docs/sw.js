// Legt die App-Dateien offline ab. Bei jeder Änderung an der App VERSION erhöhen.
const VERSION = 'v2';
const CACHE = 'zazaki-karten-' + VERSION;
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'core.js', 'io.js', 'db.js', 'audio.js', 'pack.js',
  'manifest.json', 'icon-192.png', 'icon.svg'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
});
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('zazaki-karten-') && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});
self.addEventListener('message', (e) => { if (e.data === 'aktualisieren') self.skipWaiting(); });
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // Audio-Links gehen direkt ins Netz
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(e.request.mode === 'navigate' ? 'index.html' : e.request, { ignoreSearch: true });
    return hit || fetch(e.request);
  })());
});

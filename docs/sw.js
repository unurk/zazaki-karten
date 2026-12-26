// Legt die App-Dateien offline ab. Bei jeder Änderung an der App VERSION erhöhen.
const VERSION = 'v8';
const CACHE = 'zazaki-karten-' + VERSION;
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'core.js', 'io.js', 'db.js', 'audio.js', 'record.js', 'pack.js',
  'audio-woche1-1.js', 'audio-woche1-2.js', 'audio-woche1-3.js', 'audio-woche1-4.js', // Stimmen Woche 1
  'manifest.json', 'icon-192.png', 'icon.svg'];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
});
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (/^zazaki-(karten|audio)-/.test(k) && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});
self.addEventListener('message', (e) => { if (e.data === 'aktualisieren') self.skipWaiting(); });
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // Links gehen direkt ins Netz
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(e.request.mode === 'navigate' ? 'index.html' : e.request, { ignoreSearch: true });
    return hit || fetch(e.request);
  })());
});

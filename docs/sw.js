// Legt die App-Dateien offline ab. Bei jeder Änderung an der App VERSION erhöhen.
const VERSION = 'v7';
const CACHE = 'zazaki-karten-' + VERSION;
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'core.js', 'io.js', 'db.js', 'audio.js', 'record.js', 'pack.js',
  'manifest.json', 'icon-192.png', 'icon.svg'];
// Stimmen liegen getrennt, damit sie Updates überstehen. Werden MP3-Dateien ERSETZT, AUDIO hochzählen.
const AUDIO = 'zazaki-audio-v1';
const VOICES = Array.from({ length: 10 }, (_, i) => `audio/woche1/${String(i + 1).padStart(2, '0')}`).flatMap((b) => [b + '.mp3', b + '-langsam.mp3']);

/** Lädt fehlende Stimmen nach. Fehlt eine Datei (noch), hört es auf; die App läuft trotzdem. */
async function cacheVoices() {
  const cache = await caches.open(AUDIO);
  for (const f of VOICES) {
    if (await cache.match(f)) continue;
    const r = await fetch(f, { cache: 'no-cache' });
    if (!r.ok) return;
    await cache.put(f, r);
  }
}

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))
    .then(() => cacheVoices().catch(() => {})));
});
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (/^zazaki-(karten|audio)-/.test(k) && k !== CACHE && k !== AUDIO) await caches.delete(k);
    await self.clients.claim();
  })());
});
self.addEventListener('message', (e) => {
  if (e.data === 'aktualisieren') self.skipWaiting();
  if (e.data === 'stimmen') e.waitUntil(cacheVoices().catch(() => {}));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // Links gehen direkt ins Netz
  e.respondWith((async () => {
    const voice = url.pathname.includes('/audio/');
    const cache = await caches.open(voice ? AUDIO : CACHE);
    const hit = await cache.match(e.request.mode === 'navigate' ? 'index.html' : e.request, { ignoreSearch: true });
    if (hit) return hit;
    const res = await fetch(e.request);
    if (voice && res.status === 200) await cache.put(e.request, res.clone());
    return res;
  })());
});

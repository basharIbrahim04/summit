// Network first so updates arrive; the saved copy is used offline.
// Releasing: raise CACHE here and ?v= in index.html and app.js together, so a phone never mixes old and new files.
const CACHE = 'summit-v4', FILES = ['./', 'style.css', 'app.js', 'logic.js', 'scene.js', 'manrope.woff2', 'land-winter.webp', 'land-spring.webp', 'land-summer.webp', 'land-autumn.webp', 'manifest.webmanifest', 'icon-180.png', 'icon-512.png'];
const plain = url => url.split('?')[0]; // one saved copy per file, whatever its ?v=
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  // no-cache asks the server whether the page changed instead of trusting a copy up to 10 minutes old
  const req = e.request.mode === 'navigate' ? fetch(e.request.url, { cache: 'no-cache' }) : fetch(e.request);
  e.respondWith(req.then(r => {
    if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(plain(e.request.url), copy))); }
    return r;
  }).catch(() => caches.open(CACHE).then(c => c.match(plain(e.request.url))).then(r => r ?? Response.error())));
});

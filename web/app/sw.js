// Lets the app open without a connection. The newest version is used whenever there is one.
const CACHE = 'cratemate';
const FILES = [
  './', 'style.css', 'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
  'fonts/SofiaSans-Medium.woff2', 'fonts/SofiaSans-Bold.woff2', 'fonts/SofiaSansCondensed-ExtraBold.woff2',
  ...['app', 'backup', 'corner-editor', 'corners', 'cover', 'cover-flow', 'crate', 'editor', 'find-sleeve',
    'flick', 'flick-browser', 'images',
    'record-view', 'records', 'samples', 'store', 'ui',
    'wall', 'wall-layout'].map((name) => `js/${name}.js`),
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE)
    .then((cache) => cache.addAll(FILES.map((file) => new Request(file, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const response = await fetch(request.url, { cache: 'no-cache', signal: AbortSignal.timeout(4000) });
      if (response.ok) event.waitUntil(cache.put(request.url, response.clone()));
      return response;
    } catch (error) {
      const saved = await cache.match(request.url, { ignoreSearch: true });
      if (saved) return saved;
      throw error;
    }
  })());
});

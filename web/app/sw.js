// Lets the app open without a connection. The newest version is used whenever there is one.
const CACHE = 'cratemate';
/** The word reader isn't here, as it's big. It's kept after it's first used. */
const FILES = [
  './', 'style.css', 'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
  'fonts/SofiaSans-Medium.woff2', 'fonts/SofiaSans-Bold.woff2', 'fonts/SofiaSansCondensed-ExtraBold.woff2',
  'vendor/zxing-wasm-3.1.9/share.js', 'vendor/zxing-wasm-3.1.9/reader/index.js', 'vendor/zxing-wasm-3.1.9/reader/zxing_reader.wasm',
  ...['app', 'art-picker', 'artwork', 'backfill', 'background', 'backup', 'barcode', 'camera', 'choose-words', 'circle-editor', 'corner-editor', 'corners', 'cover', 'crate-list', 'crate-screens', 'crate', 'deck-picker', 'decks', 'discogs', 'discogs-add-screen', 'discogs-import', 'discogs-map', 'discogs-panel', 'discogs-screen', 'editor', 'find-disc', 'find-sleeve', 'finder',
    'flick', 'framing', 'genre-picker', 'genres', 'flick-browser', 'images', 'lookup', 'needle', 'now-playing', 'photo-viewer', 'picture-field', 'picture-worker', 'play-log', 'plays', 'pull-out', 'read-words',
    'record-view', 'records', 'releases', 'samples', 'scan-flow', 'scanner', 'settings', 'share-card', 'share-screen', 'sleeve', 'shelf-view', 'slot-screen', 'spin', 'store', 'swipe', 'track-list', 'tracks', 'ui',
    'value', 'versions', 'vinyl', 'wall', 'wall-layout', 'whats-new', 'year', 'year-card', 'year-screen'].map((name) => `js/${name}.js`),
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
    // These never change, as their version is in their address.
    if (request.url.includes('/vendor/')) {
      const saved = await cache.match(request.url);
      if (saved) return saved;
    }
    // Only the wait for an answer is limited, so a slow download can still finish.
    const patience = new AbortController(), timer = setTimeout(() => patience.abort(), 4000);
    try {
      const response = await fetch(request.url, { cache: 'no-cache', signal: patience.signal });
      if (response.ok) event.waitUntil(cache.put(request.url, response.clone()));
      return response;
    } catch (error) {
      const saved = await cache.match(request.url, { ignoreSearch: true });
      if (saved) return saved;
      throw error;
    } finally {
      clearTimeout(timer);
    }
  })());
});

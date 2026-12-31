// Offline support: precache the whole app so it runs without a connection.
// Bump VERSION whenever files change so old caches are cleared.
const VERSION = 'mm-v7';
const FILES = [
  './',
  'index.html',
  'sound-test.html',
  'manifest.webmanifest',
  'css/style.css',
  'js/audio.js',
  'js/background.js',
  'js/effects.js',
  'js/game.js',
  'js/halloffame.js',
  'js/i18n.js',
  'js/maggot.js',
  'js/main.js',
  'js/updater.js',
  'js/practice.js',
  'js/lesson.js',
  'js/history.js',
  'js/progress.js',
  'js/knobel.js',
  'assets/knobel.webp',
  'js/questions.js',
  'js/rewards.js',
  'js/storage.js',
  'assets/fonts/fredoka-latin.woff2',
  'assets/sfx/squish_01_0.mp3',
  'assets/sfx/squish_02.mp3',
  'assets/sfx/squish_03.mp3',
  'assets/sfx/squish_04.mp3',
  'assets/sfx/squishpop.mp3',
  'assets/sfx/squishsplat_impact.mp3',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
];

// Download a complete release before offering it. Keep serving the active
// release until the child is back home and accepts, or all tabs close.
self.addEventListener('install', event => {
  const requests = FILES.map(file => new Request(new URL(file, self.registration.scope), { cache: 'reload' }));
  event.waitUntil(caches.open(VERSION).then(cache => cache.addAll(requests)));
});

self.addEventListener('message', event => {
  if (event.data === 'APPLY_UPDATE') event.waitUntil(self.skipWaiting());
  if (event.data === 'VERSION') event.source?.postMessage({ type: 'MM_VERSION', version: VERSION });
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => /^mm-v[0-9]+$/.test(k) && k !== VERSION).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET' || !req.url.startsWith(self.registration.scope)) return;
  event.respondWith((async () => {
    const cache = await caches.open(VERSION);
    return (await cache.match(req, { ignoreSearch: true })) || fetch(req);
  })());
});

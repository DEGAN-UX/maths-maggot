// Offline support: precache the whole app so it runs without a connection.
// Bump VERSION whenever files change so old caches are cleared.
const VERSION = 'mm-v6';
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

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Network first (so updates arrive immediately), falling back to the cache when
// offline or when the network is too slow.
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    caches.open(VERSION).then(async (cache) => {
      const network = fetch(req).then((res) => {
        if (res.ok) cache.put(req, res.clone());
        return res;
      });
      const timeout = new Promise((resolve) => setTimeout(resolve, 3000));
      try {
        const res = await Promise.race([network, timeout]);
        if (res) return res;
      } catch {}
      const cached = await cache.match(req, { ignoreSearch: true });
      return cached || network;
    })
  );
});

/* Ufuk — Offline-Capable Service Worker (PWA) */
const CACHE_STATIC = 'ufuk-static-v8';
const CACHE_DATA = 'ufuk-data-v1';

const APP_SHELL = [
  './',
  './index.html',
  './manifest.json',
  './assets/icon-180.png',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/reciters/abdulbasit.jpg',
  './assets/reciters/mehmet_cevik.jpg',
  './assets/reciters/husary.jpg',
  './assets/reciters/minshawi.jpg',
  './assets/reciters/maher.jpg',
  './assets/reciters/sudais.jpg',
  './assets/reciters/shuraym.jpg',
  './assets/reciters/dosari.jpg',
  './assets/reciters/badr_alturki.jpg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_STATIC)
      .then((cache) => cache.addAll(APP_SHELL).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((k) => k !== CACHE_STATIC && k !== CACHE_DATA)
          .map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Skip real-time WebSockets / audio streaming ranges / live prayer updates
  if (url.protocol === 'ws:' || url.protocol === 'wss:') return;
  if (req.headers.get('range')) return;
  if (/\.(mp3|m4a|wav|webm|ogg)(\?|$)/i.test(url.pathname)) return;
  if (url.hostname.includes('broker.emqx.io') || url.hostname.includes('broker.hivemq.com')) return;

  // Same-origin HTML/JS/CSS: Network-first with cache fallback for instant updates + offline resilience
  if (url.origin === self.location.origin) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_STATIC).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(req).then((hit) => hit || caches.match('./index.html')))
    );
    return;
  }

  // External Quran text/tafsir JSON & Google Fonts: Cache-first (previously read pages work offline!)
  if (
    url.hostname.includes('api.alquran.cloud') ||
    url.hostname.includes('cdn.jsdelivr.net') ||
    url.hostname.includes('fonts.googleapis.com') ||
    url.hostname.includes('fonts.gstatic.com')
  ) {
    event.respondWith(
      caches.match(req).then((hit) => {
        if (hit) return hit;
        return fetch(req).then((res) => {
          if (res && res.ok && res.type !== 'opaque') {
            const copy = res.clone();
            caches.open(CACHE_DATA).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        }).catch(() => hit);
      })
    );
  }
});

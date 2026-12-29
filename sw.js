// Vite fills both placeholders from the finished production bundle.
const SCOPE = self.registration.scope;
const PREFIX = 'mech-drawing-pwa:' + encodeURIComponent(SCOPE) + ':';
const CACHE_NAME = PREFIX + '2fd7b8111387e13eb92c';
const ASSETS = ["./","index.html","manifest.json","icon-192.svg","icon-512.svg","assets/index-DV6MtoV8.css","assets/index-DXfngPbW.js"];
const urls = new Set(ASSETS.map((name) => new URL(name, SCOPE).href));

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll([...urls].map((url) => new Request(url, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter((key) => key.startsWith(PREFIX) && key !== CACHE_NAME)
      .map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  url.search = '';
  if (!urls.has(url.href)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    return (await cache.match(url.href)) || fetch(event.request);
  })());
});

// Vite fills both placeholders from the finished production bundle.
const SCOPE = self.registration.scope;
const PREFIX = 'mech-drawing-pwa:' + encodeURIComponent(SCOPE) + ':';
const CACHE_NAME = PREFIX + '41d288deeccb24a696bc';
const ASSETS = ["./","index.html","manifest.json","icon-192.svg","icon-512.svg","assets/index-DQG5S8wx.js","assets/index-DV6MtoV8.css","problems/q3-2-answer.png","problems/q3-2-base.png","problems/q4-1-answer.png","problems/q4-1-base.png","problems/q4-2-answer.png","problems/q4-2-base.png","problems/q5-1-answer.png","problems/q5-1-base.png","problems/q5-2-answer.png","problems/q5-2-base.png","problems/q6-1-answer.png","problems/q6-1-base.png","problems/q6-2-answer.png","problems/q6-2-base.png","problems/q6-3-answer.png","problems/q6-3-base.png","problems/q7-1-answer.png","problems/q7-1-base.png","problems/q7-2-answer.png","problems/q7-2-base.png","problems/q8-1-answer.png","problems/q8-1-base.png","problems/q8-2-answer.png","problems/q8-2-base.png"];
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

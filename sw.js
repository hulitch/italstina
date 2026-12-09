// Increment when shipping changed assets. No skipWaiting: never replace an active lesson.
const CACHE = 'italstina-auto-v4';
const PREFIX = 'italstina-auto-';
const ASSETS = ['./', './index.html', './styles.css', './src/app.js', './src/core.js', './src/speech.js', './src/words.js', './manifest.webmanifest', './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png'];
// Scope in the name prevents one GitHub Pages project from evicting another project's cache.
const CACHE_NAME = CACHE + ':' + self.registration.scope;
self.addEventListener('install', event => event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(ASSETS))));
self.addEventListener('activate', event => event.waitUntil((async () => {
  for (const key of await caches.keys()) if (key.startsWith(PREFIX) && key.endsWith(':' + self.registration.scope) && key !== CACHE_NAME) await caches.delete(key);
  await self.clients.claim();
})()));
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || !url.href.startsWith(self.registration.scope)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    // A version's shell is atomic; don't mix a new app module with old dependencies.
    const cached = await cache.match(event.request, { ignoreSearch: true });
    if (cached) return cached;
    try { return await fetch(event.request); }
    catch (error) {
      if (event.request.mode === 'navigate') return await cache.match('./index.html');
      throw error;
    }
  })());
});

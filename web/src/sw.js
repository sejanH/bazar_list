// Service Worker for Bazar List PWA
// Generated into web/static/sw.js by build.mjs; __BUILD_HASH__ becomes the bundle's content hash.
const CACHE_NAME = 'bazarlist-shell-__BUILD_HASH__';
const PRECACHE_ASSETS = [
  '/', // the app shell; '/index.html' is a 301 to '/' from the Go file server, so it is not cached
  '/manifest.json',
  '/dist/app.js',
  '/icons/icon.svg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-192.png',
  '/icons/icon-maskable-512.png',
  '/icons/apple-touch-icon.png'
];

// Install event: Precache core app shell
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      // cache: 'reload' skips the HTTP cache so a new build never precaches a stale bundle.
      return cache.addAll(PRECACHE_ASSETS.map((url) => new Request(url, { cache: 'reload' })));
    }).then(() => {
      return self.skipWaiting();
    })
  );
});

// Activate event: Clean up previous cache versions
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((cacheName) => {
          if (cacheName !== CACHE_NAME) {
            return caches.delete(cacheName);
          }
        })
      );
    }).then(() => {
      return self.clients.claim();
    })
  );
});

// Fetch event: Serve static assets from cache or network
self.addEventListener('fetch', (event) => {
  // Only handle http and https requests (ignore chrome-extension://, etc.)
  if (!event.request.url.startsWith('http://') && !event.request.url.startsWith('https://')) {
    return;
  }

  const url = new URL(event.request.url);

  // 1. Bypass Service Worker cache for API requests (Sync Engine handles data)
  if (url.pathname.startsWith('/api/')) {
    return;
  }

  // 2. Navigation requests: Network-first falling back to cached index.html
  if (event.request.mode === 'navigate') {
    event.respondWith(
      // Offline: serve the cached shell. caches.match() returns a Promise, so a `||`
      // fallback never runs; and a redirected response is rejected for navigations.
      fetch(event.request).catch(() => caches.match('/'))
    );
    return;
  }

  // 3. The app bundle: network-first. index.html is network-first too, so serving a
  //    cached app.js here would pair a new page with an old bundle after a release.
  if (url.pathname.startsWith('/dist/')) {
    event.respondWith(
      fetch(event.request, { cache: 'no-cache' }).then((networkResponse) => {
        if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
          const responseToCache = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, responseToCache));
        }
        return networkResponse;
      }).catch(() => caches.match(event.request))
    );
    return;
  }

  // 4. Other static assets: Stale-While-Revalidate
  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      const fetchPromise = fetch(event.request).then((networkResponse) => {
        if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
          const responseToCache = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, responseToCache);
          });
        }
        return networkResponse;
      }).catch(() => {
        // Network failed, nothing extra needed if cachedResponse was already returned
      });

      return cachedResponse || fetchPromise;
    })
  );
});

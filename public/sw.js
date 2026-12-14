// v2: scripts and styles are now network-first, so a new deploy (or a code change in dev) is never hidden by an old cached copy.
// Bumping CACHE_NAME makes the browser delete the old v1 cache (which could hold stale scripts) when this worker activates.
const CACHE_NAME = 'meditrust-v5';
const OFFLINE_URL = '/offline.html';

// Install: precache the offline fallback page
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.add(OFFLINE_URL))
  );
  self.skipWaiting();
});

// Activate: clean up old caches
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;

  // Only handle GET requests
  if (request.method !== 'GET') return;

  // Skip cross-origin requests (API calls, map tiles, etc.)
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Navigation requests: try network, fall back to offline page
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(() => caches.match(OFFLINE_URL))
    );
    return;
  }

  // Scripts and styles: network-first (always the newest code), cached copy only when offline
  if (request.destination === 'script' || request.destination === 'style') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.status === 200) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
          }
          return response;
        })
        .catch(() => caches.match(request))
    );
    return;
  }

  // Images and fonts rarely change: cache-first
  if (request.destination === 'image' || request.destination === 'font') {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response && response.status === 200) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
          }
          return response;
        });
      })
    );
  }
});

// ── Phone alerts (Web Push) ──
// The server sends {title, body, url, tag}. The text never contains names, medicines or health details.
self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (_) {
    data = { body: event.data ? event.data.text() : '' };
  }
  const title = data.title || 'MediTrust';
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || 'Tap to open MediTrust.',
      icon: '/meditrust-icon-192.png',
      badge: '/meditrust-icon-192.png',
      tag: data.tag || undefined,
      data: { url: data.url || '/Notifications' },
    })
  );
});

// Tapping an alert opens the right screen (the app guards each screen by role, so a wrong link can never open someone else's page).
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const path = (event.notification.data && event.notification.data.url) || '/Notifications';
  const target = new URL(path, self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (windows) => {
      for (const client of windows) {
        if (client.url.startsWith(self.location.origin) && 'focus' in client) {
          try {
            await client.focus();
            if ('navigate' in client) await client.navigate(target);
            return undefined;
          } catch (_) { /* try the next window */ }
        }
      }
      return self.clients.openWindow(target);
    })
  );
});

// MediTrust service worker.
// - The cache name changes with every build (the build step replaces __BUILD_ID__), so old copies are deleted automatically.
// - Screen files in /assets/ have a fingerprint in their name (a new build = new names), so they are saved on the phone and
//   opened from there: repeat opens are fast, even on a weak network.
// - The start page is checked on the network first (so a new version is picked up), but if the network is slow we open the
//   saved copy instead of making the person wait. If there is no network at all, a friendly offline page is shown.
// - Phone alerts (Web Push) are at the bottom.
const CACHE_NAME = 'meditrust-__BUILD_ID__';
const OFFLINE_URL = '/offline.html';
const SHELL_URL = '/'; // the start page (the same for every screen of the app)
const SLOW_NETWORK_MS = 3500;

const OFFLINE_FALLBACK_HTML = '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>MediTrust</title></head>'
  + '<body style="font-family:sans-serif;text-align:center;padding:3rem 1.5rem;color:#1e293b"><h1 style="font-size:1.4rem">You are offline</h1>'
  + '<p style="color:#64748b">MediTrust needs an internet connection. Please check your network and try again.</p>'
  + '<button onclick="location.reload()" style="margin-top:1rem;padding:.7rem 1.6rem;border:0;border-radius:.7rem;background:#2563eb;color:#fff;font-weight:600">Try again</button></body></html>';

const offlineResponse = async () =>
  (await caches.match(OFFLINE_URL))
  || new Response(OFFLINE_FALLBACK_HTML, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } });

// Install: save the offline page. A failure here must never stop the worker from installing.
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.add(OFFLINE_URL)).catch(() => {})
  );
  self.skipWaiting();
});

// Activate: delete the copies saved by older builds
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

  // Opening the app / any screen address
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      const network = fetch(request).then((response) => {
        if (response && response.ok && (response.headers.get('content-type') || '').includes('text/html')) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(SHELL_URL, copy)).catch(() => {});
        }
        return response;
      });
      const slow = new Promise((resolve) => setTimeout(() => resolve(null), SLOW_NETWORK_MS));
      try {
        const first = await Promise.race([network, slow]);
        if (first) return first;
        // Slow network: open the saved copy if we have one, otherwise keep waiting for the network.
        return (await caches.match(SHELL_URL)) || (await network);
      } catch (_) {
        return offlineResponse(); // no network at all
      }
    })());
    return;
  }

  // Fingerprinted screen files and styles: saved on the phone, opened from there
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response && response.status === 200) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone)).catch(() => {});
          }
          return response;
        });
      })
    );
    return;
  }

  // Other scripts and styles: network-first (always the newest), saved copy only when offline
  if (request.destination === 'script' || request.destination === 'style') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.status === 200) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone)).catch(() => {});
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
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone)).catch(() => {});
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

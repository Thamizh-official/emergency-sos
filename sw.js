const CACHE_NAME = 'guardiansos-cache-v2';
const ASSETS_TO_CACHE = [
  './',
  './index.html',
  './dispatcher.html',
  './style.css',
  './app.js',
  './manifest.json',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  'https://fonts.googleapis.com/css2?family=Outfit:wght@300;400;500;600;700;800&family=Space+Grotesk:wght@400;500;700&display=swap',
  'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css',
  'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css',
  'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js'
];

// Install Event
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      console.log('[Service Worker] Caching core app shell');
      return cache.addAll(ASSETS_TO_CACHE).catch(err => {
        console.warn('[Service Worker] Asset cache warning:', err);
      });
    })
  );
  self.skipWaiting();
});

// Activate Event
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((cache) => {
          if (cache !== CACHE_NAME) {
            console.log('[Service Worker] Removing old cache:', cache);
            return caches.delete(cache);
          }
        })
      );
    })
  );
  self.clients.claim();
});

// Fetch Event (Network First with Cache Fallback)
self.addEventListener('fetch', (event) => {
  // Skip non-GET requests or backend API calls (/api/...)
  if (event.request.method !== 'GET' || event.request.url.includes('/api/')) {
    return;
  }

  event.respondWith(
    fetch(event.request)
      .then((networkResponse) => {
        if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
          const responseToCache = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, responseToCache);
          });
        }
        return networkResponse;
      })
      .catch(() => {
        console.log('[Service Worker] Fetch failed; returning offline cached copy:', event.request.url);
        return caches.match(event.request).then(response => {
          if (response) return response;
          if (event.request.headers.get('accept').includes('text/html')) {
            return caches.match('./index.html');
          }
        });
      })
  );
});

// LOCK SCREEN PERSISTENT NOTIFICATION BANNER
self.addEventListener('message', (event) => {
  if (!event.data) return;

  if (event.data.type === 'SHOW_LOCKSCREEN_BANNER') {
    const isSosActive = event.data.isSosActive;
    const title = isSosActive ? '🚨 GUARDIAN SOS — DISTRESS ALERT ACTIVE' : '🛡️ GuardianSOS — Personal Shield Active';
    const body = isSosActive
      ? 'Live emergency broadcast in progress. Tap to open emergency console.'
      : 'Quick SOS active on lock screen. Tap button below to trigger emergency alert.';

    const options = {
      body: body,
      icon: './icons/icon-192.png',
      badge: './icons/icon-192.png',
      tag: 'guardiansos-lockscreen-banner',
      renotify: false,
      requireInteraction: true,
      silent: true,
      actions: [
        { action: 'trigger_sos', title: '🆘 TRIGGER SOS' },
        { action: 'open_app', title: '🛡️ OPEN APP' }
      ],
      data: {
        url: isSosActive ? './?action=sos' : './'
      }
    };

    self.registration.showNotification(title, options);
  } else if (event.data.type === 'HIDE_LOCKSCREEN_BANNER') {
    self.registration.getNotifications({ tag: 'guardiansos-lockscreen-banner' })
      .then(notifications => {
        notifications.forEach(n => n.close());
      });
  }
});

// NOTIFICATION CLICK / ACTION HANDLER
self.addEventListener('notificationclick', (event) => {
  const action = event.action;
  // If not SOS trigger, close or keep
  if (action !== 'trigger_sos') {
    event.notification.close();
  }

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      // If window already open, focus it and trigger SOS
      for (const client of clientList) {
        if (client.url && 'focus' in client) {
          client.postMessage({
            type: action === 'trigger_sos' ? 'NOTIFICATION_TRIGGER_SOS' : 'NOTIFICATION_OPEN'
          });
          return client.focus();
        }
      }
      // If no window open, open new window with action query param
      if (clients.openWindow) {
        const targetUrl = action === 'trigger_sos' ? './?trigger_sos=1' : './';
        return clients.openWindow(targetUrl);
      }
    })
  );
});

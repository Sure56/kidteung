const CACHE_NAME = 'kidteung-static-v850';
const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/privacy.html',
  '/style.css',
  '/audio-engine.js',
  '/i18n.js',
  '/app.js',
  '/v5.js',
  '/v6.js',
  '/v8.js',
  '/manifest.json',
  '/icon.svg',
  '/icon-192.png',
  '/icon-512.png',
  '/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.pathname.startsWith('/api/')) return;
  event.respondWith(
    fetch(event.request)
      .then((res) => {
        if (res.ok) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(event.request).then((hit) => hit || caches.match('/index.html')))
  );
});

// ================= v8.5 MESSENGER-STYLE PHONE PUSH NOTIFICATIONS =================
self.addEventListener('push', (event) => {
  let data = {
    title: 'คิดถึง',
    body: 'มีข้อความใหม่ถึงคุณ',
    url: '/',
    tag: 'kidteung-msg',
    personaId: null,
    type: 'message',
  };
  try {
    if (event.data) {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object') data = { ...data, ...parsed };
    }
  } catch {
    try {
      const text = event.data ? event.data.text() : '';
      if (text) data.body = text;
    } catch {}
  }

  const options = {
    body: data.body,
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    tag: data.tag || `kidteung-msg-${data.personaId || 'general'}`,
    renotify: true,
    vibrate: data.type === 'call' ? [250, 120, 250, 120, 250] : [100, 50, 100],
    requireInteraction: data.type === 'call',
    data: {
      url: data.url || (data.personaId ? `/?persona=${data.personaId}` : '/'),
      personaId: data.personaId || null,
    },
  };

  event.waitUntil(self.registration.showNotification(data.title || 'คิดถึง', options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/';
  const personaId = event.notification.data && event.notification.data.personaId;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.focus();
          if (personaId) {
            client.postMessage({ type: 'OPEN_PERSONA_CHAT', personaId });
          }
          return;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});

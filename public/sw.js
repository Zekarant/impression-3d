const CACHE_PREFIX = 'impression-3d-offline-';
const CACHE_NAME = CACHE_PREFIX + 'v1';
const OFFLINE_PAGE = '/pwa/offline.html';

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME)
    .then(cache => cache.add(OFFLINE_PAGE))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names
      .filter(name => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME)
      .map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET' || request.mode !== 'navigate') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname !== '/') return;

  // Les réponses de l’application et ses données restent sur le réseau.
  event.respondWith(fetch(request).catch(async () =>
    (await caches.match(OFFLINE_PAGE, { cacheName: CACHE_NAME })) ?? Response.error()));
});

const REQUESTS_URL = '/#mes-demandes';

const PUSH_TEXTS = {
  quote_sent: ['Nouveau devis', 'Consulte ton devis dans « Mes demandes ».'],
  printing: ['Impression lancée', 'Ta pièce est en cours d’impression.'],
  ready: ['Ta pièce est prête', 'Ouvre « Mes demandes » pour retrouver ta pièce.'],
  rejected: ['Demande refusée', 'Ouvre « Mes demandes » pour voir le motif.'],
  picked_up: ['Qu’as-tu pensé de ta pièce ?', 'Laisse ta note en une minute dans « Mes demandes ».'],
};

self.addEventListener('push', event => {
  let message;
  try {
    message = event.data?.json();
  } catch {
    return;
  }
  const text = PUSH_TEXTS[message?.event];
  if (!text || !/^[\w-]{1,64}$/.test(message.requestId ?? '')) return;

  event.waitUntil(self.registration.showNotification(text[0], {
    body: text[1],
    icon: '/pwa/icon-192.png',
    tag: `${message.event}-${message.requestId}`,
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const url = new URL(REQUESTS_URL, self.location.origin).href;
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const current = windows.find(client => client.url === url);
    if (current) await current.focus();
    else await self.clients.openWindow(url);
  })());
});

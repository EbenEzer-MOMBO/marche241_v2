// Service Worker Marché241 : notifications push des vendeurs.
// Aucun précache ni interception de requêtes : une URL précachée en erreur (l'ancienne
// entrée '/admin', en 404) fait échouer toute l'installation, donc l'abonnement push.

self.addEventListener('install', () => {
  self.skipWaiting();
});

// Supprime les caches laissés par les versions précédentes
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((noms) =>
        Promise.all(
          noms.filter((nom) => nom.startsWith('marche241-admin-')).map((nom) => caches.delete(nom))
        )
      )
      .then(() => self.clients.claim())
  );
});

// Réception d'une notification push (vendeur)
self.addEventListener('push', (event) => {
  if (!event.data) {
    return;
  }

  let payload;
  try {
    payload = event.data.json();
  } catch (error) {
    payload = { title: 'Marché241', body: event.data.text() };
  }

  const title = payload.title || 'Marché241';
  const options = {
    body: payload.body,
    icon: '/site-logo.png', // PNG : Chrome n'affiche pas les icônes SVG dans les notifications
    data: { url: payload.url || '/' },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

// Clic sur une notification : ouvre/focus l'onglet sur l'URL ciblée
self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const targetUrl = event.notification.data?.url || '/';
  const targetAbsoluteUrl = new URL(targetUrl, self.location.origin).href;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      const exactMatch = clientList.find((client) => client.url === targetAbsoluteUrl);
      if (exactMatch && 'focus' in exactMatch) {
        return exactMatch.focus();
      }

      const navigableClient = clientList.find((client) => 'navigate' in client && 'focus' in client);
      if (navigableClient) {
        return navigableClient.navigate(targetAbsoluteUrl).then((client) => client && client.focus());
      }

      if (self.clients.openWindow) {
        return self.clients.openWindow(targetAbsoluteUrl);
      }
    })
  );
});

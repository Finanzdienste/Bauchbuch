/* Body Check – Meldungen für Tobi. Nur Mitteilungen, kein Vorrat, kein Abfangen. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { text: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.titel || 'Body Check', {
    body: d.text || 'Neue Antwort ist da.', tag: d.tag || 'bodycheck-tobi', icon: '../icon-192.png', data: { url: './' },
  }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const offen = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of offen) if (c.url.includes('/tobi/')) { await c.focus(); c.postMessage('neu'); return; }
    await self.clients.openWindow('./');
  })());
});

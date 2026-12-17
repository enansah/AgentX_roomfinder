// AGENTX service worker: phone alerts only. It keeps no copy of the app (no fetch handling), so a new version
// of AGENTX always shows straight away.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

// an alert from the AGENTX server: { title, body, url, tag, as }
self.addEventListener('push', (e) => {
  let d = {};
  try {
    d = e.data ? e.data.json() : {};
  } catch {
    d = { body: e.data ? e.data.text() : '' };
  }
  e.waitUntil(
    self.registration.showNotification(d.title || 'AGENTX', {
      body: d.body || '',
      icon: '/app-icons/icon-192.png',
      badge: '/app-icons/icon-192.png',
      tag: d.tag || undefined,
      renotify: !!d.tag,
      data: { url: d.url || '/', as: d.as || '' },
    }),
  );
});

// staff and Partners pages live on their own address (staff.…, partners.…) or under /staff and /partners
function pageFor({ url = '/', as = '' }) {
  const host = self.location.hostname;
  if (as === 'staff' && !host.startsWith('staff.') && !url.startsWith('/staff')) return '/staff' + (url === '/' ? '' : url);
  if (as === 'marketer' && !host.startsWith('partners.') && !url.startsWith('/partners')) return '/partners' + (url === '/' ? '' : url);
  return url;
}

// tapping the alert: bring an open AGENTX window to the page, or open one
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const to = new URL(pageFor(e.notification.data || {}), self.location.origin).href;
  e.waitUntil(
    (async () => {
      const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const w of wins) {
        if (new URL(w.url).origin !== self.location.origin) continue;
        await w.focus();
        if (w.url !== to && 'navigate' in w) await w.navigate(to).catch(() => {});
        return;
      }
      await self.clients.openWindow(to);
    })(),
  );
});

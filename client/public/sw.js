// AGENTX service worker: phone alerts only. It keeps no copy of the app (no fetch handling), so a new version
// of AGENTX always shows straight away.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

// a hostel's initials, as on its page when it has no logo
const initials = (n) =>
  String(n || '')
    .trim()
    .split(/\s+/)
    .map((w) => w[0] || '')
    .slice(0, 2)
    .join('')
    .toUpperCase() || 'H';

// a hostel with no logo: a square card with its initials in white on its colour (or gradient), as a picture
async function nameCard({ name, color, color2 }) {
  if (typeof OffscreenCanvas === 'undefined') return null;
  const S = 192;
  const c = new OffscreenCanvas(S, S);
  const g = c.getContext('2d');
  const hex = (x) => (/^#[0-9a-f]{6}$/i.test(x || '') ? x : null);
  const a = hex(color) || '#6b3fa0';
  const b = hex(color2);
  if (b) {
    const lg = g.createLinearGradient(0, 0, S, S);
    lg.addColorStop(0, a);
    lg.addColorStop(1, b);
    g.fillStyle = lg;
  } else g.fillStyle = a;
  g.fillRect(0, 0, S, S);
  const t = initials(name);
  g.fillStyle = '#fff';
  g.font = `800 ${t.length > 1 ? 76 : 90}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(t, S / 2, S / 2 + 4);
  const blob = await c.convertToBlob({ type: 'image/png' });
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return 'data:image/png;base64,' + btoa(s);
}

// the alert's picture: the hostel's logo, else its name card, else the AGENTX icon
async function pictureOf(from) {
  if (!from) return '/app-icons/icon-192.png';
  if (from.logo) return new URL(from.logo, self.location.origin).href;
  try {
    return (await nameCard(from)) || '/app-icons/icon-192.png';
  } catch {
    return '/app-icons/icon-192.png';
  }
}

// an alert from the AGENTX server: { title, body, url, tag, as, from }. from: the hostel it comes from
// ({ name, logo, color, color2 }); the title then already reads "Hostel name · AGENTX".
self.addEventListener('push', (e) => {
  let d = {};
  try {
    d = e.data ? e.data.json() : {};
  } catch {
    d = { body: e.data ? e.data.text() : '' };
  }
  e.waitUntil(show(d));
});
async function show(d) {
  return self.registration.showNotification(d.title || 'AGENTX', {
    body: d.body || '',
    icon: await pictureOf(d.from),
    badge: '/app-icons/icon-192.png',
    tag: d.tag || undefined,
    renotify: !!d.tag,
    data: { url: d.url || '/', as: d.as || '' },
  });
}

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

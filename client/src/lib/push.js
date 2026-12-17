import { api } from './api.js';

// Phone alerts and "Add to Home screen".
// The service worker (public/sw.js) only shows alerts; it keeps no copy of the app, so new versions show at once.

let installAsk = null; // Android/Chrome's "install this app" prompt, kept until the person taps our button
const listeners = new Set();
const tell = () => listeners.forEach((f) => f());
export const onAppChange = (f) => (listeners.add(f), () => listeners.delete(f));

// once, from main.jsx
export function startApp() {
  if ('serviceWorker' in navigator && window.isSecureContext)
    navigator.serviceWorker.register('/sw.js').catch((e) => console.warn('[alerts] The service worker did not start:', e.message));
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // shown from our own button instead
    installAsk = e;
    tell();
  });
  window.addEventListener('appinstalled', () => {
    installAsk = null;
    tell();
  });
}

export const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
// opened from the home screen icon (not in the browser)
export const isInstalled = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
export const canInstall = () => !!installAsk && !isInstalled();
export async function install() {
  if (!installAsk) return false;
  installAsk.prompt();
  const { outcome } = await installAsk.userChoice.catch(() => ({}));
  installAsk = null;
  tell();
  return outcome === 'accepted';
}

export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && window.isSecureContext;

// the server's public key, null when phone alerts aren't set up there
let keyP = null;
const serverKey = () => (keyP ||= api('/push/key').then((d) => d.key || null).catch(() => ((keyP = null), null)));

const sub = async () => (await navigator.serviceWorker.ready).pushManager.getSubscription();

// how alerts stand on this phone for this page ('user', 'student', 'staff' or 'marketer')
// -> { state: 'nosupport' | 'nokey' | 'ios' | 'blocked' | 'off' | 'on' }
export async function alertState(as) {
  if (isIos() && !isInstalled()) return 'ios'; // iPhones: only from the home screen icon
  if (!pushSupported()) return 'nosupport';
  if (!(await serverKey())) return 'nokey';
  if (Notification.permission === 'denied') return 'blocked';
  const s = await sub().catch(() => null);
  if (!s || Notification.permission !== 'granted') return 'off';
  const { on } = await api('/push/state?as=' + as + '&endpoint=' + encodeURIComponent(s.endpoint)).catch(() => ({ on: false }));
  return on ? 'on' : 'off';
}

const keyBytes = (b64) => {
  const s = atob((b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
};

// turn alerts on for this phone: asks the phone's permission first
export async function alertsOn(as) {
  const key = await serverKey();
  if (!key) throw new Error('Phone alerts are not set up on AGENTX yet.');
  const ok = await Notification.requestPermission();
  if (ok !== 'granted') throw new Error(ok === 'denied' ? 'Alerts are blocked. Allow notifications for AGENTX in your phone settings.' : 'Alerts were not allowed.');
  const reg = await navigator.serviceWorker.ready;
  let s = await reg.pushManager.getSubscription();
  if (!s) s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) });
  await api('/push/on', { method: 'POST', body: { as, sub: s.toJSON() } });
}

// turn alerts off for this phone
export async function alertsOff() {
  const s = await sub().catch(() => null);
  if (!s) return;
  await api('/push/off', { method: 'POST', body: { endpoint: s.endpoint } }).catch(() => {});
  await s.unsubscribe().catch(() => {});
}

export const testAlert = (as, url) => api('/push/test', { method: 'POST', body: { as, url } });

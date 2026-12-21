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

// the alerts helper (service worker), or an error after a few seconds: if it could not start (e.g. a local test address
// whose certificate the browser doesn't trust), "ready" never comes, and the switch would wait for ever
const swReady = () =>
  Promise.race([
    navigator.serviceWorker.ready,
    new Promise((_, no) => setTimeout(() => no(new Error("Alerts can't start in this browser here. Try on the live site or from the home screen icon.")), 4000)),
  ]);
const sub = async () => (await swReady()).pushManager.getSubscription();

// how alerts stand on this phone for this page ('user', 'student', 'staff' or 'marketer')
// -> 'nosupport' | 'nokey' | 'ios' | 'blocked' | 'ask' (never asked here) | 'off' | 'on'
export async function alertState(as) {
  if (isIos() && !isInstalled()) return 'ios'; // iPhones: only from the home screen icon
  if (!pushSupported()) return 'nosupport';
  if (!(await serverKey())) return 'nokey';
  if (Notification.permission === 'denied') return 'blocked';
  // never asked on this device: the switch shows off until they allow alerts; a tap asks the browser
  if (Notification.permission === 'default') return turnedOff(as) ? 'off' : 'ask';
  const s = await sub().catch(() => null);
  if (!s) return 'off';
  const { on } = await api('/push/state?as=' + as + '&endpoint=' + encodeURIComponent(s.endpoint)).catch(() => ({ on: false }));
  return on ? 'on' : 'off';
}

const keyBytes = (b64) => {
  const s = atob((b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
};

// turn alerts on for this phone: asks the phone's permission first
export async function alertsOn(as) {
  // ask the phone first, straight from the tap: Chrome quietly blocks a question that comes after a wait
  const ok = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
  const key = await serverKey();
  if (!key) throw new Error('Alerts are not set up on AGENTX yet.');
  if (ok !== 'granted') throw new Error(ok === 'denied' ? 'Alerts are blocked. Allow notifications for AGENTX in your browser or phone settings.' : 'Alerts were not allowed.');
  const reg = await swReady();
  // the phone's own alert service can refuse (no Google services, data saver, a browser that blocks it): say so plainly
  let s = await reg.pushManager.getSubscription().catch(() => null);
  if (!s)
    s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) }).catch((e) => {
      console.warn('[alerts] subscribe failed:', e?.name, e?.message);
      throw new Error("This phone's browser couldn't turn on alerts. Try again in Chrome, or from the AGENTX icon on your home screen.");
    });
  await api('/push/on', { method: 'POST', body: { as, sub: s.toJSON() } }).catch(() => {
    throw new Error("Alerts couldn't be saved just now. Check your internet and try again.");
  });
  tell(); // switches on the page turn on (e.g. after Allow on the "Turn on alerts?" card)
}

// turn alerts off for this phone
export async function alertsOff() {
  const s = await sub().catch(() => null);
  if (!s) return;
  await api('/push/off', { method: 'POST', body: { endpoint: s.endpoint } }).catch(() => {});
  await s.unsubscribe().catch(() => {});
}

export const testAlert = (as, url) => api('/push/test', { method: 'POST', body: { as, url } });

// ---- on by default, as far as browsers allow ----
// A browser only lets a site show alerts after the person taps "Allow" once. So:
// already allowed -> we turn alerts on by ourselves; never asked -> a small "Turn on alerts?" card after sign-in
// (again at most once in 14 days after "Not now"); someone who turns alerts off stays off (remembered on this device).
const OFF = (as) => 'agx-alerts-off-' + as;
const LATER = (as) => 'agx-alerts-later-' + as;
export const turnedOff = (as) => localStorage.getItem(OFF(as)) === '1';
export const markOff = (as, off) => (off ? localStorage.setItem(OFF(as), '1') : localStorage.removeItem(OFF(as)));
export const notNow = (as) => localStorage.setItem(LATER(as), String(Date.now()));
const askedLately = (as) => Date.now() - (Number(localStorage.getItem(LATER(as))) || 0) < 14 * 24 * 3600e3;

// after sign-in: 'on' (already on, or just turned on by itself), 'ask' (show the card), or 'skip'
export async function autoAlerts(as) {
  try {
    if (turnedOff(as) || (isIos() && !isInstalled()) || !pushSupported() || !(await serverKey())) return 'skip';
    if (Notification.permission === 'denied') return 'skip';
    if (Notification.permission === 'default') return askedLately(as) ? 'skip' : 'ask';
    if ((await alertState(as)) === 'on') return 'on';
    await alertsOn(as); // allowed before: no question shows, alerts just come on
    tell();
    return 'on';
  } catch {
    return 'skip';
  }
}

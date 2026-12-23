import { api } from './api.js';

// The devices an account is signed in on. as: 'user', 'student' or 'marketer'
export const getDevices = (as) => api('/devices?as=' + as).then((d) => d.devices);
export const endDevice = (as, id) => api('/devices/' + id + '?as=' + as, { method: 'DELETE' }).then((d) => d.devices);

export const isPhone = (name) => /iPhone|iPad|Android|Opera Mini/.test(name);

// "today at 10:42", "yesterday at 10:42", "3 Dec at 10:42"
export function whenText(at) {
  const d = new Date(at);
  const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / 864e5);
  return (days <= 0 ? 'today' : days === 1 ? 'yesterday' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })) + ' at ' + time;
}

// a device was signed out (from the list or a "New sign-in" note): any list on the page loads again
export const devicesChanged = () => window.dispatchEvent(new Event('agx-devices'));

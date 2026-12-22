import { noteError } from './errorBuzz.js';

const OFFLINE = 'Could not reach AGENTX. Check your internet and try again.';

// the server no longer knows this device (its sign-in ended): pages that keep their own signed-in state listen for this
export const signedOut = (res, path) => res.status === 401 && window.dispatchEvent(new CustomEvent('agx-401', { detail: { path } }));

// Small helper for calling the AGENTX server. Throws an Error with the server's message (and code, if any) when a call fails.
export async function api(path, { method = 'GET', body } = {}) {
  const fail = (msg, code, status) => (noteError(msg), Object.assign(new Error(msg), { code, status }));
  const res = await fetch('/api' + path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    credentials: 'include',
  }).catch(() => null);
  if (!res) throw fail(OFFLINE);
  signedOut(res, path);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw fail(data.error || OFFLINE, data.code, res.status);
  return data;
}

// sign out on every device: a failure is shown, so nobody thinks a lost phone was signed out (already signed out here is fine)
export const endAll = (path) =>
  api(path, { method: 'POST' }).catch((e) => {
    if (e.status !== 401) throw e;
  });

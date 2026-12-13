import { noteError } from './errorBuzz.js';

const OFFLINE = 'Could not reach AGENTX. Check your internet and try again.';

// Small helper for calling the AGENTX server. Throws an Error with the server's message (and code, if any) when a call fails.
export async function api(path, { method = 'GET', body } = {}) {
  const fail = (msg, code) => (noteError(msg), Object.assign(new Error(msg), { code }));
  const res = await fetch('/api' + path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    credentials: 'include',
  }).catch(() => null);
  if (!res) throw fail(OFFLINE);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw fail(data.error || OFFLINE, data.code);
  return data;
}

import crypto from 'node:crypto';

// "Continue with Google": checks the signed answer (ID token) Google's button gives the browser.
// No package needed: the token is checked against Google's public keys with Node's own crypto.
export const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || '';
const isDev = process.env.NODE_ENV !== 'production';
// while developing without a Google client ID, the button asks for an email instead, so every path can be tested
export const GOOGLE_DEV = isDev && !GOOGLE_CLIENT_ID;
const CERTS = 'https://www.googleapis.com/oauth2/v3/certs';
const ISSUERS = ['accounts.google.com', 'https://accounts.google.com'];

// Google's public keys, kept until Google says they change (Cache-Control max-age)
let keys = { at: 0, ttl: 0, list: [] };
async function googleKeys() {
  if (Date.now() - keys.at < keys.ttl) return keys.list;
  const res = await fetch(CERTS, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error('Google keys ' + res.status);
  const age = Number(/max-age=(\d+)/.exec(res.headers.get('cache-control') || '')?.[1]) || 3600;
  keys = { at: Date.now(), ttl: age * 1000, list: (await res.json()).keys || [] };
  return keys.list;
}

const part = (s) => JSON.parse(Buffer.from(s, 'base64url').toString('utf8'));

// returns { id, email, name, photo } for a good token, or null for a bad, old or someone else's one
export async function checkGoogle(credential) {
  const t = String(credential || '');
  if (GOOGLE_DEV) {
    // development only: "dev:ama@gmail.com:Ama Mensah"
    const [, email, name] = t.split(':');
    if (!t.startsWith('dev:') || !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(email || '')) return null;
    return { id: 'dev-' + email.toLowerCase(), email: email.toLowerCase(), name: name || '', photo: null };
  }
  if (!GOOGLE_CLIENT_ID) return null;
  const bits = t.split('.');
  if (bits.length !== 3) return null;
  try {
    const head = part(bits[0]);
    const body = part(bits[1]);
    if (head.alg !== 'RS256') return null;
    const jwk = (await googleKeys()).find((k) => k.kid === head.kid);
    if (!jwk) return null;
    const key = crypto.createPublicKey({ key: jwk, format: 'jwk' });
    const ok = crypto.verify('RSA-SHA256', Buffer.from(bits[0] + '.' + bits[1]), key, Buffer.from(bits[2], 'base64url'));
    const now = Date.now() / 1000;
    if (!ok || !ISSUERS.includes(body.iss) || body.aud !== GOOGLE_CLIENT_ID || !(body.exp > now) || body.email_verified !== true) return null;
    return { id: String(body.sub), email: String(body.email).toLowerCase(), name: body.name || '', photo: body.picture || null };
  } catch (e) {
    console.error('[google] could not check the sign-in:', e.message);
    return null;
  }
}

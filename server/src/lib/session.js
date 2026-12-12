import crypto from 'node:crypto';
import { query } from '../db.js';

const COOKIE = 'agx_sid';
const DAYS = 30;
const isProd = process.env.NODE_ENV === 'production';

// sha256 so the database never holds a usable token or code
export const hash = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');

// read one cookie from the request header (saves adding a cookie library)
function readCookie(req, name) {
  const found = (req.headers.cookie || '').split(';').map((c) => c.trim().split('=')).find(([k]) => k === name);
  return found ? decodeURIComponent(found[1] || '') : null;
}

// sign the user in on this device for one side ('homes' or 'hostels'); returns the sides this device now has.
// Already signed in as the same person: the side is added. Anyone else: a new random token in a cookie, its hash in the database
export async function startSession(res, userId, side = 'homes', req = null) {
  const old = req && readCookie(req, COOKIE);
  if (old) {
    const { rows } = await query(
      'update sessions set sides = array(select distinct unnest(sides || $3::text)) where token_hash = $1 and user_id = $2 and expires_at > now() returning sides',
      [hash(old), userId, side],
    );
    if (rows.length) return rows[0].sides;
  }
  const token = crypto.randomBytes(32).toString('base64url');
  await query('insert into sessions (token_hash, user_id, expires_at, sides) values ($1, $2, now() + make_interval(days => $3), $4)', [
    hash(token),
    userId,
    DAYS,
    [side],
  ]);
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: isProd, maxAge: DAYS * 864e5, path: '/' });
  return [side];
}

// sign out on this device
export async function endSession(req, res) {
  const token = readCookie(req, COOKIE);
  if (token) await query('delete from sessions where token_hash = $1', [hash(token)]);
  res.clearCookie(COOKIE, { path: '/' });
}

// the signed-in user for this request, or null
export async function currentUser(req) {
  const token = readCookie(req, COOKIE);
  if (!token) return null;
  const { rows } = await query(
    `select u.id, u.phone, u.name, u.role, u.photo_url, u.verified, s.sides
       from sessions s join users u on u.id = s.user_id
      where s.token_hash = $1 and s.expires_at > now()`,
    [hash(token)],
  );
  return rows[0] || null;
}

// does this account have the landlord or tenant side? ('both' has the two)
export const hasRole = (user, role) => !role || user.role === role || user.role === 'both';

// route guard: only signed-in users (optionally with a given side) get through
export const requireUser = (role) => async (req, res, next) => {
  try {
    const user = await currentUser(req);
    if (!user) return res.status(401).json({ error: 'Please sign in first.' });
    if (!hasRole(user, role)) return res.status(403).json({ error: 'This page is not for your account.' });
    req.user = user;
    next();
  } catch (e) {
    next(e);
  }
};

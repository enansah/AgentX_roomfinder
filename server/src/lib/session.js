import crypto from 'node:crypto';
import { query } from '../db.js';
import { SEEN, signInDevice, touchDevice } from './devices.js';

const COOKIE = 'agx_sid';
const DAYS = 30; // signed in for 30 days from the last visit
const MAX_DAYS = 90; // and never longer than 90 days from signing in
const SHORT_HOURS = 12; // "Keep me signed in" not ticked: 12 hours, also when the browser is closed and opened again
// how long a sign-in lasts, and the tick box as sent by a sign-in page (undefined when the page has no box)
export const hoursFor = (keep) => (keep === false ? SHORT_HOURS : DAYS * 24);
export const keepOf = (body) => (typeof body?.keep === 'boolean' ? body.keep : undefined);
const isProd = process.env.NODE_ENV === 'production';

// sha256 so the database never holds a usable token or code
export const hash = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');

// read one cookie from the request header (saves adding a cookie library)
export function readCookie(req, name) {
  const found = (req.headers.cookie || '').split(';').map((c) => c.trim().split('=')).find(([k]) => k === name);
  return found ? decodeURIComponent(found[1] || '') : null;
}

// sign the user in on this device for one side ('homes' or 'hostels'); returns the sides this device now has.
// Already signed in as the same person: the side is added. Anyone else: a new random token in a cookie, its hash in the database.
// keep: the "Keep me signed in" box; true lasts 30 days from the last visit, false 12 hours
export async function startSession(res, userId, side = 'homes', req = null, keep = undefined) {
  const hours = hoursFor(keep);
  const cookie = (token) => res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: isProd, maxAge: hours * 36e5, path: '/' });
  const old = req && readCookie(req, COOKIE);
  if (old) {
    const { rows } = await query(
      'update sessions set sides = array(select distinct unnest(sides || $3::text)) where token_hash = $1 and user_id = $2 and expires_at > now() returning sides',
      [hash(old), userId, side],
    );
    if (rows.length) {
      // the box was on the page: this sign-in starts again, for as long as they chose
      if (keep !== undefined) {
        await query('update sessions set created_at = now(), expires_at = now() + make_interval(hours => $2) where token_hash = $1', [hash(old), hours]);
        cookie(old);
      }
      return rows[0].sides;
    }
  }
  // the cookie is about to be replaced, so whoever was signed in here before is out
  if (old) await query('delete from sessions where token_hash = $1', [hash(old)]);
  const dev = await signInDevice('user', userId, req, res);
  const token = crypto.randomBytes(32).toString('base64url');
  await query(
    `insert into sessions (token_hash, user_id, expires_at, sides, device, device_hash, seen_at)
     values ($1, $2, now() + make_interval(hours => $3), $4, $5, $6, now())`,
    [hash(token), userId, hours, [side], dev.name, dev.hash],
  );
  cookie(token);
  return [side];
}

// sign out on every device: all of this person's sign-ins end (a lost or stolen phone)
export async function endAllSessions(userId, res) {
  await query('delete from sessions where user_id = $1', [userId]);
  res.clearCookie(COOKIE, { path: '/' });
}

// sign out on this device
export async function endSession(req, res) {
  const token = readCookie(req, COOKIE);
  if (token) await query('delete from sessions where token_hash = $1', [hash(token)]);
  res.clearCookie(COOKIE, { path: '/' });
}

// the signed-in user for this request, or null.
// Using the app keeps the sign-in going: once a day at most, it is pushed to 30 days from now (and, with res, the
// cookie too), so only someone away for 30 days signs in again; 90 days after signing in, everyone enters a code again.
// A 12-hour sign-in (one made for less than a day) is never pushed.
const ROLL = `least(now() + make_interval(days => ${DAYS}), s.created_at + make_interval(days => ${MAX_DAYS}))`;
// is this phone signed in on that side ('homes' or 'hostels')? (a phone joins Hostels by typing the texted code)
export const onSide = (user, side) => !!user && (!user.sides || user.sides.includes(side));
// hostel staff requests from a phone that hasn't typed the Hostels code yet
export const NEED_HOSTELS = { error: 'Type the code we text you to open your hostel on this phone.', code: 'hostels_side' };

export async function currentUser(req, res = null) {
  const token = readCookie(req, COOKIE);
  if (!token) return null;
  const { rows } = await query(
    `select u.id, u.phone, u.email, u.google_id is not null as google, u.name, u.role, u.photo_url, u.verified, s.sides, ${SEEN},
            (s.expires_at > s.created_at + interval '1 day' and s.expires_at < ${ROLL} - interval '1 day') as stale
       from sessions s join users u on u.id = s.user_id
      where s.token_hash = $1 and s.expires_at > now()`,
    [hash(token)],
  );
  const user = rows[0];
  if (!user) return null;
  if (user.stale) {
    const { rows: up } = await query(`update sessions s set expires_at = ${ROLL} where token_hash = $1 returning expires_at`, [hash(token)]).catch(() => ({
      rows: [],
    }));
    if (res && up[0])
      res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: isProd, maxAge: Math.max(0, new Date(up[0].expires_at) - Date.now()), path: '/' });
  }
  touchDevice('user', user.id, hash(token), user, req, res);
  for (const k of ['stale', 'device_hash', 'seen_old']) delete user[k];
  return user;
}

// does this account have the landlord or tenant side? ('both' has the two)
export const hasRole = (user, role) => !role || user.role === role || user.role === 'both';

// route guard: only signed-in users (optionally with a given side) get through
export const requireUser = (role) => async (req, res, next) => {
  try {
    const user = await currentUser(req, res);
    if (!user) return res.status(401).json({ error: 'Please sign in first.' });
    if (!hasRole(user, role)) return res.status(403).json({ error: 'This page is not for your account.' });
    req.user = user;
    next();
  } catch (e) {
    next(e);
  }
};

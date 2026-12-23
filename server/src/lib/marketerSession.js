import crypto from 'node:crypto';
import { query } from '../db.js';
import { hash, hoursFor } from './session.js';
import { SEEN, signInDevice, touchDevice } from './devices.js';

// marketers have their own cookie and sessions table, apart from app and staff accounts
const COOKIE = 'agx_mk';
const DAYS = 30; // 30 days from the last visit, and never longer than 90 days from signing in
const ROLL = `least(now() + make_interval(days => ${DAYS}), s.created_at + interval '90 days')`;
const isProd = process.env.NODE_ENV === 'production';

const readCookie = (req) => {
  const found = (req.headers.cookie || '')
    .split(';')
    .map((c) => c.trim().split('='))
    .find(([k]) => k === COOKIE);
  return found ? decodeURIComponent(found[1] || '') : null;
};

// sign a marketer in on this device: 30 days from the last visit, or 12 hours when "Keep me signed in" is not ticked
export async function startMarketer(req, res, marketerId, keep) {
  const dev = await signInDevice('marketer', marketerId, req, res);
  const hours = hoursFor(keep);
  const token = crypto.randomBytes(32).toString('base64url');
  await query(
    `insert into marketer_sessions (token_hash, marketer_id, expires_at, device, device_hash, seen_at)
     values ($1, $2, now() + make_interval(hours => $3), $4, $5, now())`,
    [hash(token), marketerId, hours, dev.name, dev.hash],
  );
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: isProd, maxAge: hours * 36e5, path: '/' });
}

// sign out on every device
export async function endAllMarketer(marketerId, res) {
  await query('delete from marketer_sessions where marketer_id = $1', [marketerId]);
  res.clearCookie(COOKIE, { path: '/' });
}

// sign out on this device
export async function endMarketer(req, res) {
  const token = readCookie(req);
  if (token) await query('delete from marketer_sessions where token_hash = $1', [hash(token)]);
  res.clearCookie(COOKIE, { path: '/' });
}

// the signed-in marketer for this request, or null (only looks; requireMarketer also keeps the sign-in going)
export async function currentMarketer(req) {
  const token = readCookie(req);
  if (!token) return null;
  const { rows } = await query(
    'select m.* from marketer_sessions s join marketers m on m.id = s.marketer_id where s.token_hash = $1 and s.expires_at > now()',
    [hash(token)],
  );
  return rows[0] || null;
}

// route guard: a signed-in marketer
export const requireMarketer = async (req, res, next) => {
  try {
    const token = readCookie(req);
    const { rows } = token
      ? await query(
          `select m.*, ${SEEN}, (s.expires_at > s.created_at + interval '1 day' and s.expires_at < ${ROLL} - interval '1 day') as stale
             from marketer_sessions s join marketers m on m.id = s.marketer_id where s.token_hash = $1 and s.expires_at > now()`,
          [hash(token)],
        )
      : { rows: [] };
    if (!rows[0]) return res.status(401).json({ error: 'Please sign in first.' });
    // using the page keeps the sign-in going: once a day at most, 30 days from now again
    if (rows[0].stale) {
      const { rows: up } = await query(`update marketer_sessions s set expires_at = ${ROLL} where token_hash = $1 returning expires_at`, [hash(token)]).catch(
        () => ({ rows: [] }),
      );
      if (up[0]) res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: isProd, maxAge: Math.max(0, new Date(up[0].expires_at) - Date.now()), path: '/' });
    }
    touchDevice('marketer', rows[0].id, hash(token), rows[0], req, res);
    for (const k of ['stale', 'device_hash', 'seen_old']) delete rows[0][k];
    req.marketer = rows[0];
    next();
  } catch (e) {
    next(e);
  }
};

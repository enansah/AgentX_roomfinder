import crypto from 'node:crypto';
import { query } from '../db.js';
import { hash } from './session.js';

// marketers have their own cookie and sessions table, apart from app and staff accounts
const COOKIE = 'agx_mk';
const DAYS = 30;
const isProd = process.env.NODE_ENV === 'production';

const readCookie = (req) => {
  const found = (req.headers.cookie || '')
    .split(';')
    .map((c) => c.trim().split('='))
    .find(([k]) => k === COOKIE);
  return found ? decodeURIComponent(found[1] || '') : null;
};

// sign a marketer in on this device
export async function startMarketer(res, marketerId) {
  const token = crypto.randomBytes(32).toString('base64url');
  await query('insert into marketer_sessions (token_hash, marketer_id, expires_at) values ($1, $2, now() + make_interval(days => $3))', [
    hash(token),
    marketerId,
    DAYS,
  ]);
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: isProd, maxAge: DAYS * 864e5, path: '/' });
}

// sign out on this device
export async function endMarketer(req, res) {
  const token = readCookie(req);
  if (token) await query('delete from marketer_sessions where token_hash = $1', [hash(token)]);
  res.clearCookie(COOKIE, { path: '/' });
}

// route guard: a signed-in marketer
export const requireMarketer = async (req, res, next) => {
  try {
    const token = readCookie(req);
    const { rows } = token
      ? await query(`select m.* from marketer_sessions s join marketers m on m.id = s.marketer_id where s.token_hash = $1 and s.expires_at > now()`, [
          hash(token),
        ])
      : { rows: [] };
    if (!rows[0]) return res.status(401).json({ error: 'Please sign in first.' });
    req.marketer = rows[0];
    next();
  } catch (e) {
    next(e);
  }
};

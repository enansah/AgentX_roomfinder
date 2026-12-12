import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { query } from '../db.js';
import { hash } from './session.js';

// staff have their own cookie and sessions table, apart from tenant, landlord and hostel accounts
const COOKIE = 'agx_staff';
const DAYS = 7;
const isProd = process.env.NODE_ENV === 'production';
const scrypt = promisify(crypto.scrypt);

// passwords are stored as scrypt$salt$hash
export async function hashPw(pw) {
  const salt = crypto.randomBytes(16).toString('base64url');
  const key = await scrypt(String(pw), salt, 64);
  return 'scrypt$' + salt + '$' + key.toString('base64url');
}
export async function checkPw(pw, stored) {
  const [kind, salt, want] = String(stored || '').split('$');
  if (kind !== 'scrypt' || !salt || !want) return false;
  const key = await scrypt(String(pw), salt, 64);
  const a = Buffer.from(key.toString('base64url'));
  const b = Buffer.from(want);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
// 8 or more characters (the meter on screen nudges for more)
export const pwProblem = (pw, pw2) =>
  String(pw || '').length < 8 ? 'The password needs at least 8 characters' : pw2 !== undefined && pw !== pw2 ? 'The two passwords are not the same' : '';

const readCookie = (req) => {
  const found = (req.headers.cookie || '')
    .split(';')
    .map((c) => c.trim().split('='))
    .find(([k]) => k === COOKIE);
  return found ? decodeURIComponent(found[1] || '') : null;
};

// sign a staff member in on this device
export async function startStaff(res, staffId) {
  const token = crypto.randomBytes(32).toString('base64url');
  await query('insert into staff_sessions (token_hash, staff_id, expires_at) values ($1, $2, now() + make_interval(days => $3))', [hash(token), staffId, DAYS]);
  await query('update staff set last_seen = now() where id = $1', [staffId]);
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: isProd, maxAge: DAYS * 864e5, path: '/' });
}

// sign out on this device
export async function endStaff(req, res) {
  const token = readCookie(req);
  if (token) await query('delete from staff_sessions where token_hash = $1', [hash(token)]);
  res.clearCookie(COOKIE, { path: '/' });
}

// the signed-in staff member for this request, or null (removed people are signed out)
export async function currentStaff(req) {
  const token = readCookie(req);
  if (!token) return null;
  const { rows } = await query(
    `select s.id, s.email, s.name, s.phone, s.role, s.photo_url, s.away, s.chat_access, s.team_read_at, s.created_at
       from staff_sessions ss join staff s on s.id = ss.staff_id
      where ss.token_hash = $1 and ss.expires_at > now() and s.active`,
    [hash(token)],
  );
  return rows[0] || null;
}

// add a line to the activity log
export const logStaff = (staffId, what) => query('insert into staff_log (staff_id, what) values ($1, $2)', [staffId, what]);

// route guard: signed-in staff (managers only when asked); also notes when they were last seen
export const requireStaff = (managerOnly) => async (req, res, next) => {
  try {
    const s = await currentStaff(req);
    if (!s) return res.status(401).json({ error: 'Please sign in first.' });
    if (managerOnly && s.role !== 'manager') return res.status(403).json({ error: 'Only the manager can do this.' });
    req.staff = s;
    query("update staff set last_seen = now() where id = $1 and (last_seen is null or last_seen < now() - interval '1 minute')", [s.id]).catch(() => {});
    next();
  } catch (e) {
    next(e);
  }
};

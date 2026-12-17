import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { query } from '../db.js';
import { hash } from './session.js';

// staff have their own cookie and sessions table, apart from tenant, landlord and hostel accounts
const COOKIE = 'agx_staff';
const DAYS = 7; // never longer than 7 days from signing in
const IDLE_MIN = 60; // and signed out after an hour with nothing done on the staff site
const ROLL = `least(now() + make_interval(mins => ${IDLE_MIN}), ss.created_at + make_interval(days => ${DAYS}))`;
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
  await query('insert into staff_sessions (token_hash, staff_id, expires_at) values ($1, $2, now() + make_interval(mins => $3))', [hash(token), staffId, IDLE_MIN]);
  await query('update staff set last_seen = now() where id = $1', [staffId]);
  // the cookie may live 7 days; the server ends the sign-in after an hour with no activity
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: isProd, maxAge: DAYS * 864e5, path: '/' });
}

// sign out on this device
export async function endStaff(req, res) {
  const token = readCookie(req);
  if (token) await query('delete from staff_sessions where token_hash = $1', [hash(token)]);
  res.clearCookie(COOKIE, { path: '/' });
}

// Manager areas the main manager can switch off for the other manager (migration 037). The main manager is the
// earliest active manager; they always have everything. Before migration 037 there is no switch, so all stay on.
export const AREAS = ['team', 'money', 'marketers', 'chats', 'log', 'ids'];
export const MAIN_SQL = "(select m.id from staff m where m.role = 'manager' and m.active order by m.created_at, m.id limit 1)";
const STAFF_COLS = `s.id, s.email, s.name, s.phone, s.role, s.photo_url, s.away, s.chat_access, s.team_read_at, s.created_at,
                    to_jsonb(s) -> 'perms' as perms, s.id = ${MAIN_SQL} as main, coalesce((to_jsonb(s) ->> 'id_checks')::boolean, false) as id_checks`;
// may this person use a manager area? (no area: any manager)
export const canDo = (s, area) => !!s && s.role === 'manager' && (!!s.main || !area || s.perms?.[area] !== false);
// may this person review landlords' Ghana Card checks? Managers (the second one through their "ids" switch),
// and Support members the manager switched on (migration 040)
export const canCheckIds = (s) => !!s && (s.role === 'manager' ? canDo(s, 'ids') : !!s.id_checks);
// what the staff site may show this person
export const canList = (s) => ({ ...Object.fromEntries(AREAS.map((a) => [a, canDo(s, a)])), ids: canCheckIds(s) });

// the signed-in staff member for this request, or null (removed people are signed out).
// Each request counts as activity: the sign-in is pushed to an hour from now (once a minute at most), up to 7 days.
// touch false: only look (the live chat socket reconnecting is not activity).
export async function currentStaff(req, touch = true) {
  const token = readCookie(req);
  if (!token) return null;
  const { rows } = await query(
    `select ${STAFF_COLS}, ss.expires_at not between ${ROLL} - interval '1 minute' and ${ROLL} as roll_now
       from staff_sessions ss join staff s on s.id = ss.staff_id
      where ss.token_hash = $1 and ss.expires_at > now() and s.active`,
    [hash(token)],
  );
  const s = rows[0];
  if (!s) return null;
  if (touch && s.roll_now) await query(`update staff_sessions ss set expires_at = ${ROLL} where token_hash = $1`, [hash(token)]).catch(() => {});
  delete s.roll_now;
  return s;
}
// the same, by id (for the live chat socket, so switches count straight away)
export async function staffById(id) {
  const { rows } = await query(`select ${STAFF_COLS} from staff s where s.id = $1 and s.active`, [id]);
  return rows[0] || null;
}

// add a line to the activity log
export const logStaff = (staffId, what) => query('insert into staff_log (staff_id, what) values ($1, $2)', [staffId, what]);

// route guard: signed-in staff; `need` true = any manager, or an area name = a manager with that area on.
// Also notes when they were last seen.
export const requireStaff = (need) => async (req, res, next) => {
  try {
    const s = await currentStaff(req);
    if (!s) return res.status(401).json({ error: 'Please sign in first.' });
    if (need && !canDo(s, need === true ? null : need))
      return res.status(403).json({ error: s.role === 'manager' ? 'The main manager has turned this off for you.' : 'Only the manager can do this.' });
    req.staff = s;
    query("update staff set last_seen = now() where id = $1 and (last_seen is null or last_seen < now() - interval '1 minute')", [s.id]).catch(() => {});
    next();
  } catch (e) {
    next(e);
  }
};

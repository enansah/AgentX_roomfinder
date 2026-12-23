import crypto from 'node:crypto';
import { query } from '../db.js';
import { hash, hoursFor } from './session.js';
import { signInDevice, touchDevice } from './devices.js';

// students have no AGENTX account, so they get their own cookie and sessions table
const COOKIE = 'agx_stu';
const KEEP_DAYS = 30; // "keep me signed in": 30 days from the last visit
const MAX_DAYS = 90; // and never longer than 90 days from signing in
const ROLL = `least(now() + make_interval(days => ${KEEP_DAYS}), ss.created_at + make_interval(days => ${MAX_DAYS}))`;
const isProd = process.env.NODE_ENV === 'production';

const readCookie = (req) => {
  const found = (req.headers.cookie || '')
    .split(';')
    .map((c) => c.trim().split('='))
    .find(([k]) => k === COOKIE);
  return found ? decodeURIComponent(found[1] || '') : null;
};

// sign a student in on this device; "keep me signed in" lasts 30 days from the last visit (90 at most),
// otherwise 12 hours, also when the browser is closed and opened again
export async function startStudent(req, res, studentId, keep) {
  const dev = await signInDevice('student', studentId, req, res);
  const token = crypto.randomBytes(32).toString('base64url');
  await query(
    `insert into hostel_student_sessions (token_hash, student_id, expires_at, device, device_hash, seen_at)
     values ($1, $2, now() + make_interval(hours => $3), $4, $5, now())`,
    [hash(token), studentId, hoursFor(keep), dev.name, dev.hash],
  );
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: isProd, path: '/', maxAge: hoursFor(keep) * 36e5 });
}

// sign out on every device: all sign-ins of this student's number, in any hostel
export async function endAllStudent(phone, res) {
  await query('delete from hostel_student_sessions where student_id in (select id from hostel_students where phone = $1)', [phone]);
  res.clearCookie(COOKIE, { path: '/' });
}

// sign the student out on this device
export async function endStudent(req, res) {
  const token = readCookie(req);
  if (token) await query('delete from hostel_student_sessions where token_hash = $1', [hash(token)]);
  res.clearCookie(COOKIE, { path: '/' });
}

// the signed-in student's row for this request, or null.
// A "keep me signed in" sign-in (one made for more than a day) is pushed to 30 days from now, once a day at most.
export async function currentStudent(req, res = null) {
  const token = readCookie(req);
  if (!token) return null;
  const { rows } = await query(
    `select st.*, ss.device_hash, (ss.seen_at is null or ss.seen_at < now() - interval '10 minutes') as seen_old,
            (ss.expires_at > ss.created_at + interval '1 day' and ss.expires_at < ${ROLL} - interval '1 day') as roll_now
       from hostel_student_sessions ss join hostel_students st on st.id = ss.student_id
      where ss.token_hash = $1 and ss.expires_at > now()`,
    [hash(token)],
  );
  const s = rows[0];
  if (!s) return null;
  if (s.roll_now) {
    const { rows: up } = await query(`update hostel_student_sessions ss set expires_at = ${ROLL} where token_hash = $1 returning expires_at`, [hash(token)]).catch(
      () => ({ rows: [] }),
    );
    if (res && up[0])
      res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: isProd, path: '/', maxAge: Math.max(0, new Date(up[0].expires_at) - Date.now()) });
  }
  touchDevice('student', s.id, hash(token), s, req, res);
  for (const k of ['roll_now', 'device_hash', 'seen_old']) delete s[k];
  return s;
}

// route guard: a signed-in student (still in the hostel unless left is allowed)
export const requireStudent =
  (allowLeft = false) =>
  async (req, res, next) => {
    try {
      const s = await currentStudent(req, res);
      if (!s) return res.status(401).json({ error: 'Please sign in first.' });
      if (s.left_at && !allowLeft) return res.status(403).json({ error: 'You left this hostel.' });
      req.student = s;
      next();
    } catch (e) {
      next(e);
    }
  };

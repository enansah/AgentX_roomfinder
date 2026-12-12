import crypto from 'node:crypto';
import { query } from '../db.js';
import { hash } from './session.js';

// students have no AGENTX account, so they get their own cookie and sessions table
const COOKIE = 'agx_stu';
const KEEP_DAYS = 180;
const isProd = process.env.NODE_ENV === 'production';

const readCookie = (req) => {
  const found = (req.headers.cookie || '')
    .split(';')
    .map((c) => c.trim().split('='))
    .find(([k]) => k === COOKIE);
  return found ? decodeURIComponent(found[1] || '') : null;
};

// sign a student in on this device; "keep me signed in" lasts 180 days, otherwise until the browser closes (12 hours at most)
export async function startStudent(res, studentId, keep) {
  const token = crypto.randomBytes(32).toString('base64url');
  await query(
    `insert into hostel_student_sessions (token_hash, student_id, expires_at)
     values ($1, $2, now() + ${keep ? 'make_interval(days => ' + KEEP_DAYS + ')' : "interval '12 hours'"})`,
    [hash(token), studentId],
  );
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: isProd, path: '/', ...(keep ? { maxAge: KEEP_DAYS * 864e5 } : {}) });
}

// sign the student out on this device
export async function endStudent(req, res) {
  const token = readCookie(req);
  if (token) await query('delete from hostel_student_sessions where token_hash = $1', [hash(token)]);
  res.clearCookie(COOKIE, { path: '/' });
}

// the signed-in student's row for this request, or null
export async function currentStudent(req) {
  const token = readCookie(req);
  if (!token) return null;
  const { rows } = await query(
    `select st.* from hostel_student_sessions ss join hostel_students st on st.id = ss.student_id
      where ss.token_hash = $1 and ss.expires_at > now()`,
    [hash(token)],
  );
  return rows[0] || null;
}

// route guard: a signed-in student (still in the hostel unless left is allowed)
export const requireStudent =
  (allowLeft = false) =>
  async (req, res, next) => {
    try {
      const s = await currentStudent(req);
      if (!s) return res.status(401).json({ error: 'Please sign in first.' });
      if (s.left_at && !allowLeft) return res.status(403).json({ error: 'You left this hostel.' });
      req.student = s;
      next();
    } catch (e) {
      next(e);
    }
  };

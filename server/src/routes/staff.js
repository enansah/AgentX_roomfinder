import { Router } from 'express';
import { checkIds } from '../lib/ids.js';
import crypto from 'node:crypto';
import { query, pool } from '../db.js';
import { cleanPhone } from '../lib/phone.js';
import { sendCode, checkCode } from '../lib/codes.js';
import { hash } from '../lib/session.js';
import { sendEmail } from '../lib/email.js';
import { sendSms } from '../lib/sms.js';
import { onlineSql, releaseChats, sayTeam, staffPages } from '../lib/helpLive.js';
import { shareOf } from '../lib/staffPay.js';
import { scanDupes } from '../lib/photoDupes.js';
import { dropPushOf } from '../lib/push.js';
import { AREAS, MAIN_SQL, canDo, canList, hashPw, checkPw, pwProblem, startStaff, endStaff, logStaff, requireStaff } from '../lib/staffSession.js';

const router = checkIds(Router());
const isDev = process.env.NODE_ENV !== 'production';
// the staff site: its own address when STAFF_URL is set (e.g. https://staff.myagentxrent.com), else /staff on the main one
const SITE = (process.env.STAFF_URL || (process.env.CLIENT_URL || 'http://localhost:5173') + '/staff').replace(/\/$/, '');
const MAX_FAILS = 5;
const LOCK_MIN = 15;
const INVITE_DAYS = 7;

const cleanEmail = (e) =>
  String(e || '')
    .trim()
    .toLowerCase();
const emailOk = (e) => /^\S+@\S+\.\S+$/.test(e);
const roleName = (r) => (r === 'manager' ? 'Manager' : 'Support team');
// AGENTX can have up to two managers at once (the database holds this too, migration 036)
const MAX_MGRS = 2;
const TOO_MANY = 'AGENTX can have at most two managers.';
const mgrCount = async (db = { query }) => (await db.query("select count(*)::int as n from staff where role = 'manager' and active")).rows[0].n;
const phoneEnd = (p) => String(p).slice(-2);
// average reply this week: "Under 1 min", "4 min", "2 h 10 min", or '' with no chats yet
const replyText = (m) => (m == null ? '' : m < 1 ? 'Under 1 min' : m < 60 ? m + ' min' : Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + (m % 60) + ' min' : ''));
// a deleted member is never found, so they can't sign in, reset a password or be invited by their old row
const byEmail = async (email) => (await query('select * from staff where lower(email) = $1 and deleted_at is null', [email])).rows[0];

// what the staff site needs about the signed-in person
// `main`: the main manager; `can`: which manager areas the staff site shows them
const meOf = (s) => ({
  id: s.id,
  name: s.name,
  email: s.email,
  phone: s.phone,
  role: s.role,
  photo: s.photo_url,
  away: s.away,
  main: !!s.main,
  can: canList(s),
});

// online: the staff site is open on one of their devices now (see onlineSql) and not set to Away

// an invite code like AGX-7K2Q (no 0/O or 1/I, so it reads clearly)
const newInviteCode = () => {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return 'AGX-' + Array.from({ length: 4 }, () => A[crypto.randomInt(A.length)]).join('');
};

// email the invite (printed in the server terminal while developing)
const mailInvite = (inv, from) =>
  sendEmail(
    inv.email,
    'Your AGENTX staff invite',
    `${from} invited you to the AGENTX staff site as ${roleName(inv.role)}.\nYour invite code is ${inv.code}. It works once, only with this email, for ${INVITE_DAYS} days.\nSet up your account at ${SITE} (tap "Set up your staff account").`,
  );

// ---------- sign in ----------
// check email and password; too many wrong tries locks sign-in for a while. Returns the staff row or sends the error.
async function passOk(email, pw, role, res) {
  const { rows: f } = await query('select count(*)::int as n from staff_fails where lower(email) = $1 and at > now() - make_interval(mins => $2)', [
    email,
    LOCK_MIN,
  ]);
  if (f[0].n >= MAX_FAILS) return void res.status(429).json({ error: `Too many wrong tries. Try again in ${LOCK_MIN} minutes.` });
  const s = await byEmail(email);
  if (!s || !(await checkPw(pw, s.pw_hash))) {
    await query('insert into staff_fails (email) values ($1)', [email]);
    return void res.status(400).json({ error: 'The email or password is not right.' });
  }
  if (!s.active) return void res.status(403).json({ error: 'Your access was removed. Ask your manager.' });
  if (role && role !== s.role)
    return void res.status(400).json({ error: `This is a ${roleName(s.role)} account. Choose ${s.role === 'manager' ? 'Manager' : 'Staff'} above.` });
  return s;
}

// POST /api/staff/sign-in: email and password, then a code goes to the staff phone
router.post('/sign-in', async (req, res) => {
  const email = cleanEmail(req.body.email);
  const pw = String(req.body.pw || '');
  if (!emailOk(email)) return res.status(400).json({ error: 'Enter your staff email' });
  if (!pw) return res.status(400).json({ error: 'Enter your password' });
  const s = await passOk(email, pw, req.body.role, res);
  if (!s) return;
  const out = await sendCode(s.phone, 'staff');
  if (out.error) return res.status(out.status).json({ error: out.error });
  res.json({ phoneEnd: phoneEnd(s.phone), devCode: out.devCode });
});

// POST /api/staff/sign-in/verify: the phone code, then signed in
router.post('/sign-in/verify', async (req, res) => {
  const s = await passOk(cleanEmail(req.body.email), String(req.body.pw || ''), req.body.role, res);
  if (!s) return;
  const bad = await checkCode(s.phone, 'staff', String(req.body.code || '').trim());
  if (bad) return res.status(400).json({ error: bad });
  await query('delete from staff_fails where lower(email) = $1', [s.email.toLowerCase()]);
  await startStaff(res, s.id);
  await logStaff(s.id, 'Signed in' + (s.role === 'manager' ? ' as manager' : ''));
  res.json({ me: meOf(s) });
});

// ---------- forgot password ----------
// POST /api/staff/reset/code: a code to the phone on the staff account
router.post('/reset/code', async (req, res) => {
  const email = cleanEmail(req.body.email);
  if (!emailOk(email)) return res.status(400).json({ error: 'Enter your staff email' });
  const s = await byEmail(email);
  if (!s || !s.active) return res.status(404).json({ error: 'No staff account uses this email.' });
  const out = await sendCode(s.phone, 'staff');
  if (out.error) return res.status(out.status).json({ error: out.error });
  res.json({ phoneEnd: phoneEnd(s.phone), devCode: out.devCode });
});

// make a one-time link to set a new password
async function newReset(staffId, minutes) {
  const token = crypto.randomBytes(24).toString('base64url');
  await query('insert into staff_resets (token_hash, staff_id, expires_at) values ($1, $2, now() + make_interval(mins => $3))', [
    hash(token),
    staffId,
    minutes,
  ]);
  return token;
}

// POST /api/staff/reset/check: the right code gives a short-lived link to set the new password
router.post('/reset/check', async (req, res) => {
  const s = await byEmail(cleanEmail(req.body.email));
  if (!s || !s.active) return res.status(404).json({ error: 'No staff account uses this email.' });
  const bad = await checkCode(s.phone, 'staff', String(req.body.code || '').trim());
  if (bad) return res.status(400).json({ error: bad });
  res.json({ token: await newReset(s.id, 15) });
});

// POST /api/staff/reset/save: the new password; signs them out on every device
router.post('/reset/save', async (req, res) => {
  const bad = pwProblem(req.body.pw, req.body.pw2);
  if (bad) return res.status(400).json({ error: bad });
  const { rows } = await query('update staff_resets set used_at = now() where token_hash = $1 and used_at is null and expires_at > now() returning staff_id', [
    hash(String(req.body.token || '')),
  ]);
  if (!rows.length) return res.status(400).json({ error: 'This reset link has expired. Start again with Forgot password.' });
  const id = rows[0].staff_id;
  await query('update staff set pw_hash = $2 where id = $1', [id, await hashPw(req.body.pw)]);
  await query('delete from staff_sessions where staff_id = $1', [id]);
  await query('delete from staff_fails where lower(email) = (select lower(email) from staff where id = $1)', [id]);
  await logStaff(id, 'Reset their password and was signed out on other devices');
  res.json({ ok: true });
});

// ---------- joining with an invite ----------
// find a usable invite for this code and email, or say what is wrong with it
async function inviteFor(codeIn, emailIn) {
  const code = String(codeIn || '')
    .trim()
    .toUpperCase();
  const email = cleanEmail(emailIn);
  if (!/^AGX-[A-Z0-9]{4}$/.test(code)) return { error: 'Enter the invite code from your email, like AGX-7K2Q' };
  if (!emailOk(email)) return { error: 'Enter your work email' };
  const { rows } = await query(
    `select i.*, i.expires_at < now() as expired, coalesce(s.name, 'the manager') as by_name
       from staff_invites i left join staff s on s.id = i.invited_by where i.code = $1`,
    [code],
  );
  const inv = rows[0];
  if (!inv) return { error: 'This invite code is not right. Check the email again.' };
  if (inv.status === 'joined') return { error: 'This invite was already used. Sign in instead.' };
  if (inv.status === 'cancelled') return { error: 'This invite was cancelled. Ask your manager.' };
  if (inv.expired) return { error: 'This invite has expired. Ask your manager to send a new one.' };
  if (inv.email.toLowerCase() !== email) return { error: 'This code was sent to a different email.' };
  return { inv, email };
}

// check the name, phone and password typed on step 2
async function detailsProblem(b) {
  const name = String(b.name || '')
    .trim()
    .replace(/\s+/g, ' ');
  if (name.split(' ').length < 2) return { error: 'Enter your first name and surname' };
  const phone = cleanPhone(b.phone);
  if (!phone) return { error: 'Enter a 10-digit phone number starting with 0' };
  const bad = pwProblem(b.pw, b.pw2);
  if (bad) return { error: bad };
  const { rows } = await query('select 1 from staff where phone = $1', [phone]);
  if (rows.length) return { error: 'Another staff account uses this phone number.' };
  return { name, phone };
}

// POST /api/staff/join/check: step 1, the invite code and work email
router.post('/join/check', async (req, res) => {
  const r = await inviteFor(req.body.code, req.body.email);
  if (r.error) return res.status(400).json({ error: r.error });
  if (await byEmail(r.email)) return res.status(409).json({ error: 'This email already has a staff account. Sign in instead.' });
  res.json({ role: r.inv.role, name: r.inv.name || '' });
});

// POST /api/staff/join/code: step 2, their details; a code goes to their phone
router.post('/join/code', async (req, res) => {
  const r = await inviteFor(req.body.code, req.body.email);
  if (r.error) return res.status(400).json({ error: r.error });
  const d = await detailsProblem(req.body);
  if (d.error) return res.status(400).json({ error: d.error });
  const out = await sendCode(d.phone, 'staff');
  if (out.error) return res.status(out.status).json({ error: out.error });
  res.json({ devCode: out.devCode });
});

// POST /api/staff/join: step 3, the phone code; the account is made with the invite's role
router.post('/join', async (req, res) => {
  const r = await inviteFor(req.body.code, req.body.email);
  if (r.error) return res.status(400).json({ error: r.error });
  const d = await detailsProblem(req.body);
  if (d.error) return res.status(400).json({ error: d.error });
  const bad = await checkCode(d.phone, 'staff', String(req.body.smsCode || '').trim());
  if (bad) return res.status(400).json({ error: bad });
  if (r.inv.role === 'manager' && (await mgrCount()) >= MAX_MGRS)
    return res.status(409).json({ error: 'AGENTX already has two managers. Ask for a Support team invite.' });
  const { rows } = await query(
    'insert into staff (email, name, phone, role, pw_hash, invited_by) values ($1, $2, $3, $4, $5, $6) on conflict do nothing returning *',
    [r.email, d.name, d.phone, r.inv.role, await hashPw(req.body.pw), r.inv.invited_by],
  ).catch((e) => {
    // two managers joined at the same moment: the database lets only one through
    if (e.code === '23505' && /managers/.test(e.message)) return { rows: null };
    throw e;
  });
  if (rows === null) return res.status(409).json({ error: 'AGENTX already has two managers. Ask for a Support team invite.' });
  if (!rows.length) return res.status(409).json({ error: 'This email already has a staff account. Sign in instead.' });
  const s = rows[0];
  await query("update staff_invites set status = 'joined', joined_at = now(), staff_id = $2 where id = $1", [r.inv.id, s.id]);
  await logStaff(s.id, `Joined the team as ${roleName(s.role)} (invited by ${r.inv.by_name})`);
  await startStaff(res, s.id);
  res.status(201).json({ me: meOf(s) });
});

// ---------- signed in ----------
// GET /api/staff/me: who is signed in to the staff site on this device
router.get('/me', requireStaff(), (req, res) => res.json({ me: meOf(req.staff) }));

// POST /api/staff/sign-out
router.post('/sign-out', requireStaff(), async (req, res) => {
  // chats they were handling go back to the queue, unless the staff site is still open on another of their devices
  // (this page's own connection is one; if it was the last, the two-minute rule returns them anyway)
  const back = staffPages(req.staff.id) > 1 ? 0 : await releaseChats(req.staff.id);
  await logStaff(req.staff.id, 'Signed out' + (back ? `. ${back} open ${back === 1 ? 'chat' : 'chats'} went back to Waiting` : ''));
  await endStaff(req, res);
  res.json({ ok: true });
});

// POST /api/staff/away: Online or Away. Only managers can set themselves to Away (Support can only come back Online)
router.post('/away', requireStaff(), async (req, res) => {
  const away = req.body.away === true;
  if (away && req.staff.role !== 'manager') return res.status(403).json({ error: 'Only managers can set themselves to Away.' });
  await query('update staff set away = $2 where id = $1', [req.staff.id, away]);
  await logStaff(req.staff.id, away ? 'Set to Away' : 'Set to Online');
  sayTeam().catch(() => {});
  res.json({ away });
});

// POST /api/staff/photo: their profile photo (uploaded first with /api/uploads)
router.post('/photo', requireStaff(), async (req, res) => {
  const { rows } = await query("select url from uploads where id = $1 and staff_id = $2 and kind = 'photo'", [req.body.uploadId, req.staff.id]);
  if (!rows.length) return res.status(400).json({ error: 'Upload the photo again.' });
  await query('update staff set photo_url = $2 where id = $1', [req.staff.id, rows[0].url]);
  res.json({ photo: rows[0].url });
});

// POST /api/staff/password: change it while signed in; other devices are signed out
router.post('/password', requireStaff(), async (req, res) => {
  const { rows } = await query('select pw_hash from staff where id = $1', [req.staff.id]);
  if (!(await checkPw(String(req.body.current || ''), rows[0].pw_hash))) return res.status(400).json({ error: 'Your current password is not right.' });
  const bad = pwProblem(req.body.pw, req.body.pw2);
  if (bad) return res.status(400).json({ error: bad });
  await query('update staff set pw_hash = $2 where id = $1', [req.staff.id, await hashPw(req.body.pw)]);
  const mine = (req.headers.cookie || '').match(/(?:^|;\s*)agx_staff=([^;]+)/);
  await query('delete from staff_sessions where staff_id = $1 and token_hash <> $2', [req.staff.id, hash(decodeURIComponent(mine ? mine[1] : ''))]);
  await logStaff(req.staff.id, 'Changed their password and signed out other devices');
  res.json({ ok: true });
});

// check a new work email and the current password; wrong passwords count toward the sign-in lock. Returns the new email or sends the error.
async function emailChangeOk(req, res) {
  const email = cleanEmail(req.body.email);
  const old = req.staff.email.toLowerCase();
  if (!emailOk(email)) return void res.status(400).json({ error: 'Enter your new work email' });
  if (email === old) return void res.status(400).json({ error: 'This is already your work email.' });
  const have = await byEmail(email);
  if (have && have.id !== req.staff.id) return void res.status(409).json({ error: 'Another staff account uses this email.' });
  const { rows: f } = await query('select count(*)::int as n from staff_fails where lower(email) = $1 and at > now() - make_interval(mins => $2)', [
    old,
    LOCK_MIN,
  ]);
  if (f[0].n >= MAX_FAILS) return void res.status(429).json({ error: `Too many wrong tries. Try again in ${LOCK_MIN} minutes.` });
  const { rows } = await query('select pw_hash from staff where id = $1', [req.staff.id]);
  if (!(await checkPw(String(req.body.pw || ''), rows[0].pw_hash))) {
    await query('insert into staff_fails (email) values ($1)', [old]);
    return void res.status(400).json({ error: 'Your current password is not right.' });
  }
  return email;
}

// POST /api/staff/email/code: new work email and current password; a code goes to their phone
router.post('/email/code', requireStaff(), async (req, res) => {
  const email = await emailChangeOk(req, res);
  if (!email) return;
  const out = await sendCode(req.staff.phone, 'staff');
  if (out.error) return res.status(out.status).json({ error: out.error });
  res.json({ phoneEnd: phoneEnd(req.staff.phone), devCode: out.devCode });
});

// POST /api/staff/email: the phone code, then the work email changes; both addresses get a notice
router.post('/email', requireStaff(), async (req, res) => {
  const email = await emailChangeOk(req, res);
  if (!email) return;
  const bad = await checkCode(req.staff.phone, 'staff', String(req.body.smsCode || '').trim());
  if (bad) return res.status(400).json({ error: bad });
  const old = req.staff.email;
  const { rows } = await query('update staff set email = $2 where id = $1 returning *', [req.staff.id, email]).catch((e) => {
    if (e.code === '23505') return { rows: null };
    throw e;
  });
  if (rows === null) return res.status(409).json({ error: 'Another staff account uses this email.' });
  await query('delete from staff_fails where lower(email) = $1', [old.toLowerCase()]);
  await logStaff(req.staff.id, `Changed their work email from ${old} to ${email}`);
  await sendEmail(old, 'Your AGENTX work email was changed', `Your AGENTX staff work email was changed to ${email}.\nIf this was not you, tell your manager now.`);
  await sendEmail(email, 'Your new AGENTX work email', `This is now your AGENTX staff work email. Use it to sign in at ${SITE}.`);
  res.json({ me: meOf(rows[0]) });
});

// check a new phone number and the current password; wrong passwords count toward the sign-in lock. Returns the new number or sends the error.
async function phoneChangeOk(req, res) {
  const phone = cleanPhone(req.body.phone);
  const email = req.staff.email.toLowerCase();
  if (!phone) return void res.status(400).json({ error: 'Enter a 10-digit phone number starting with 0' });
  if (phone === req.staff.phone) return void res.status(400).json({ error: 'This is already your phone number.' });
  const { rows: have } = await query('select 1 from staff where phone = $1 and id <> $2', [phone, req.staff.id]);
  if (have.length) return void res.status(409).json({ error: 'Another staff account uses this phone number.' });
  const { rows: f } = await query('select count(*)::int as n from staff_fails where lower(email) = $1 and at > now() - make_interval(mins => $2)', [
    email,
    LOCK_MIN,
  ]);
  if (f[0].n >= MAX_FAILS) return void res.status(429).json({ error: `Too many wrong tries. Try again in ${LOCK_MIN} minutes.` });
  const { rows } = await query('select pw_hash from staff where id = $1', [req.staff.id]);
  if (!(await checkPw(String(req.body.pw || ''), rows[0].pw_hash))) {
    await query('insert into staff_fails (email) values ($1)', [email]);
    return void res.status(400).json({ error: 'Your current password is not right.' });
  }
  return phone;
}

// POST /api/staff/phone/code: new phone number and current password; a code goes to the NEW number to prove it is theirs
router.post('/phone/code', requireStaff(), async (req, res) => {
  const phone = await phoneChangeOk(req, res);
  if (!phone) return;
  const out = await sendCode(phone, 'staff');
  if (out.error) return res.status(out.status).json({ error: out.error });
  res.json({ phoneEnd: phoneEnd(phone), devCode: out.devCode });
});

// POST /api/staff/phone: the code from the new number, then the phone changes; the old number and the work email get a notice
router.post('/phone', requireStaff(), async (req, res) => {
  const phone = await phoneChangeOk(req, res);
  if (!phone) return;
  const bad = await checkCode(phone, 'staff', String(req.body.smsCode || '').trim());
  if (bad) return res.status(400).json({ error: bad });
  const old = req.staff.phone;
  const { rows } = await query('update staff set phone = $2 where id = $1 returning *', [req.staff.id, phone]).catch((e) => {
    if (e.code === '23505') return { rows: null };
    throw e;
  });
  if (rows === null) return res.status(409).json({ error: 'Another staff account uses this phone number.' });
  await logStaff(req.staff.id, `Changed their phone from ending ${phoneEnd(old)} to ending ${phoneEnd(phone)}`);
  const note = `Your AGENTX staff phone was changed to the number ending ${phoneEnd(phone)}. If this was not you, tell your manager now.`;
  if (old) await sendSms(old, note).catch(() => {});
  await sendEmail(req.staff.email, 'Your AGENTX staff phone was changed', note + '\nSign-in codes now go to the new number.');
  res.json({ me: meOf(rows[0]) });
});

// How full the database is, for the managers' Overview, so they know when to move to a bigger one.
// The limit is DB_SIZE_LIMIT_MB (default 1024: Neon's free plan is 1 GB a project; set it to your plan's size). Worked out at most every 5 minutes.
let dbSpace = { at: 0, v: null };
async function databaseSpace() {
  if (Date.now() - dbSpace.at < 5 * 60 * 1000) return dbSpace.v;
  const limitMb = Number(process.env.DB_SIZE_LIMIT_MB) > 0 ? Number(process.env.DB_SIZE_LIMIT_MB) : 1024;
  const { rows } = await query('select pg_database_size(current_database())::bigint as used');
  const { rows: big } = await query(
    `select c.relname as name, pg_total_relation_size(c.oid)::bigint as bytes
       from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where c.relkind = 'r' and n.nspname = 'public' order by bytes desc limit 5`,
  );
  dbSpace = { at: Date.now(), v: { used: Number(rows[0].used), limit: limitMb * 1024 * 1024, tables: big.map((t) => ({ name: t.name, bytes: Number(t.bytes) })) } };
  return dbSpace.v;
}

// GET /api/staff/overview: number tiles, the team this week (manager) and what needs attention
router.get('/overview', requireStaff(), async (req, res) => {
  const { rows: k } = await query(
    `select count(*) filter (where status in ('open', 'checking'))::int as n, count(*) filter (where status = 'open')::int as fresh,
            (select count(*)::int from rooms where hidden_at is not null and removed_at is null) as hidden,
            (select count(*)::int from support_chats where status = 'waiting') as waiting,
            (select count(*)::int from marketer_asks where status = 'pending') as porters,
            (select round(extract(epoch from avg(first_reply_at - created_at)) / 60)::int from support_chats
              where first_reply_at is not null and created_at > now() - interval '7 days') as reply_min
       from reports`,
  );
  // matching photos waiting for the staff (0 until migration 048 has run)
  await scanDupes();
  k[0].photos = await query("select count(*)::int as n from photo_dupes where status = 'open'")
    .then((r) => r.rows[0].n)
    .catch(() => 0);
  // reported reviews waiting for the staff (0 until migration 047 has run)
  k[0].reviews = await query('select count(*)::int as n from reviews where reported_at is not null and report_done_at is null')
    .then((r) => r.rows[0].n)
    .catch(() => 0);
  const { rows: reps } = await query(
    `select r.id, r.reason, r.created_at, rm.type, rm.area, u.name
       from reports r left join rooms rm on rm.id = r.room_id left join users u on u.id = r.user_id
      where r.status in ('open', 'checking') order by r.created_at desc limit 20`,
  );
  // chats waiting for the team, with the person's last message (only for people who may answer chats)
  const mayChat = req.staff.role === 'manager' || req.staff.chat_access;
  const { rows: waits } = mayChat
    ? await query(
        `select c.id, c.last_at, coalesce(u.name, hs.name) as name,
                (select m.body from support_messages m where m.chat_id = c.id and m.kind = 'user' order by m.created_at desc limit 1) as body
           from support_chats c left join users u on u.id = c.user_id left join hostel_students hs on hs.id = c.student_id
          where c.status = 'waiting' order by c.last_at desc limit 20`,
      )
    : { rows: [] };
  // porters asking to become marketers
  const { rows: asks } = await query(
    `select a.id, a.created_at, u.name, h.name as hostel
       from marketer_asks a join users u on u.id = a.user_id join hostels h on h.id = a.hostel_id
      where a.status = 'pending' order by a.created_at desc limit 20`,
  );
  // what needs attention: reports, waiting chats and porter asks in one list, newest first
  const attention = [
    ...reps.map((r) => ({
      id: 'r' + r.id,
      kind: 'report',
      title: r.reason,
      sub: (r.type ? r.type + ' in ' + r.area : 'A room') + ' · from ' + (r.name || 'someone without an account'),
      at: r.created_at,
    })),
    ...waits.map((c) => ({ id: 'c' + c.id, kind: 'chat', title: (c.name || 'Someone') + ' sent a message', sub: c.body || 'Waiting for the team', at: c.last_at })),
    ...asks.map((a) => ({ id: 'a' + a.id, kind: 'porter', title: a.name + ' wants to be a marketer', sub: 'Porter at ' + a.hostel, at: a.created_at })),
  ].sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, 20);
  const out = {
    // fresh = reports nobody has opened yet (the Reports button count); chats = chats waiting for the team
    kpis: { reports: k[0].n, fresh: k[0].fresh, reviews: k[0].reviews, photos: k[0].photos, chats: k[0].waiting, hidden: k[0].hidden, reply: replyText(k[0].reply_min) },
    porters: k[0].porters, // porters asking to become marketers
    attention,
  };
  if (canDo(req.staff, 'team')) {
    // "done" counts their work in the activity log this week (not signing in or out); reply = their average first reply this week
    const { rows: team } = await query(
      `select s.id, s.name, s.photo_url as photo, ${onlineSql()} as online,
              (select count(*)::int from staff_log l where l.staff_id = s.id and l.at > now() - interval '7 days'
                 and l.what !~ '^(Signed|Set to|Joined|Reset their|Changed their)') as done,
              (select round(extract(epoch from avg(c.first_reply_at - c.created_at)) / 60)::int from support_chats c
                where c.assignee = s.id and c.first_reply_at is not null and c.created_at > now() - interval '7 days') as reply_min
         from staff s where s.active order by s.role = 'manager' desc, s.name`,
    );
    const { rows: inv } = await query("select count(*)::int as n from staff_invites where status = 'sent' and expires_at > now()");
    out.team = team.map(({ reply_min, ...m }) => ({ ...m, reply: replyText(reply_min) }));
    out.pending = inv[0].n;
    out.db = await databaseSpace().catch(() => null); // how full the database is
  }
  res.json(out);
});

// ---------- the team (manager only) ----------
// GET /api/staff/team: members, invites and the three numbers
router.get('/team', requireStaff('team'), async (req, res) => {
  const { rows: members } = await query(
    `select s.id, s.name, s.email, s.role, s.photo_url as photo, s.active, s.chat_access, ${onlineSql()} as online,
            to_jsonb(s) -> 'perms' as perms, s.id = ${MAIN_SQL} as main, s.created_at as since,
            coalesce((to_jsonb(s) ->> 'id_checks')::boolean, false) as id_checks,
            (select count(*)::int from staff_log l where l.staff_id = s.id and l.at > now() - interval '7 days'
               and l.what !~ '^(Signed|Set to|Joined|Reset their|Changed their)') as done
       from staff s where s.deleted_at is null order by s.active desc, s.role = 'manager' desc, s.name`,
  );
  const { rows: invites } = await query(
    `select id, code, email, name, role, sent_at, expires_at, joined_at,
            case when status = 'sent' and expires_at < now() then 'expired' else status end as status
       from staff_invites order by sent_at desc limit 100`,
  );
  res.json({ members, invites });
});

// POST /api/staff/invites: invite a teammate by email (a manager only while there are fewer than two)
router.post('/invites', requireStaff('team'), async (req, res) => {
  const email = cleanEmail(req.body.email);
  const role = req.body.role === 'manager' ? 'manager' : 'support';
  const name = String(req.body.name || '').trim() || null;
  if (!emailOk(email)) return res.status(400).json({ error: 'Enter their work email' });
  const have = await byEmail(email);
  if (have && have.active) return res.status(409).json({ error: 'This person is already on the team' });
  if (have) return res.status(409).json({ error: 'This email had access before. Give it back from Team members.' });
  if (role === 'manager' && (await mgrCount()) >= MAX_MGRS) return res.status(409).json({ error: TOO_MANY });
  const { rows: w } = await query("select 1 from staff_invites where lower(email) = $1 and status = 'sent' and expires_at > now()", [email]);
  if (w.length) return res.status(409).json({ error: 'An invite is already waiting for this email. Resend it below.' });
  let inv;
  for (let i = 0; !inv && i < 5; i++) {
    const { rows } = await query(
      `insert into staff_invites (code, email, name, role, invited_by, expires_at) values ($1, $2, $3, $4, $5, now() + make_interval(days => $6))
       on conflict (code) do nothing returning *`,
      [newInviteCode(), email, name, role, req.staff.id, INVITE_DAYS],
    );
    inv = rows[0];
  }
  await mailInvite(inv, req.staff.name);
  await logStaff(req.staff.id, `Invited ${email} as ${roleName(role)}`);
  res.status(201).json({ email, code: inv.code, dev: isDev });
});

// POST /api/staff/invites/:id/resend: email it again; it now lasts another 7 days
router.post('/invites/:id/resend', requireStaff('team'), async (req, res) => {
  const { rows } = await query(
    `update staff_invites set status = 'sent', sent_at = now(), expires_at = now() + make_interval(days => $2)
      where id = $1 and status = 'sent' returning *`,
    [req.params.id, INVITE_DAYS],
  );
  if (!rows.length) return res.status(404).json({ error: 'This invite can no longer be sent.' });
  await mailInvite(rows[0], req.staff.name);
  await logStaff(req.staff.id, 'Resent the invite to ' + rows[0].email);
  res.json({ ok: true });
});

// POST /api/staff/invites/:id/cancel: the code stops working
router.post('/invites/:id/cancel', requireStaff('team'), async (req, res) => {
  const { rows } = await query("update staff_invites set status = 'cancelled' where id = $1 and status = 'sent' returning email", [req.params.id]);
  if (!rows.length) return res.status(404).json({ error: 'This invite was already used or cancelled.' });
  await logStaff(req.staff.id, 'Cancelled the invite for ' + rows[0].email);
  res.json({ ok: true });
});

// POST /api/staff/members/:id/access: remove someone's access, or give it back
router.post('/members/:id/access', requireStaff('team'), async (req, res) => {
  const id = Number(req.params.id);
  if (String(id) === String(req.staff.id)) return res.status(400).json({ error: 'You cannot change your own access.' });
  const active = req.body.active === true;
  // the other manager can't be removed; only they can step down
  const { rows: who } = await query('select role from staff where id = $1', [id]);
  if (!active && who[0]?.role === 'manager') return res.status(403).json({ error: "You can't remove the other manager. Only they can step down." });
  const { rows } = await query('update staff set active = $2, away = false where id = $1 and deleted_at is null returning name', [id, active]).catch((e) => {
    if (e.code === '23505') return { rows: null };
    throw e;
  });
  if (rows === null) return res.status(409).json({ error: TOO_MANY });
  if (!rows.length) return res.status(404).json({ error: 'This is no longer here. Go back and try again.' });
  if (!active) {
    await query('delete from staff_sessions where staff_id = $1', [id]);
    await releaseChats(id);
  }
  await logStaff(req.staff.id, (active ? 'Gave access back to ' : 'Removed access for ') + rows[0].name);
  res.json({ ok: true });
});

// POST /api/staff/members/:id/delete: delete a removed member for good. Their details are wiped and the row stays,
// so the activity log, chats and payments still point at "Removed member". Not while money is still open for them.
router.post('/members/:id/delete', requireStaff('team'), async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id === Number(req.staff.id)) return res.status(400).json({ error: 'You cannot delete yourself.' });
  const { rows: found } = await query('select id, name, email, active from staff where id = $1 and deleted_at is null', [id]);
  const s = found[0];
  if (!s) return res.status(404).json({ error: 'This is no longer here. Go back and try again.' });
  if (s.active) return res.status(400).json({ error: 'Remove their access first, then you can delete them.' });
  // the typed name must match, so nobody is deleted by a slip
  const typed = String(req.body.name || '').trim();
  if (typed.toLowerCase() !== s.name.trim().toLowerCase()) return res.status(400).json({ error: 'Type their name exactly as shown to delete them.' });
  const sh = await shareOf(id);
  if (sh.owed > 0)
    return res.status(409).json({ error: `${s.name} is still owed GH₵${sh.owed.toFixed(2)} from marketer and porter shares. Pay it first, then delete them.` });
  const db = await pool.connect();
  try {
    await db.query('begin');
    const { rows: lock } = await db.query('select id from staff where id = $1 and not active and deleted_at is null for update', [id]);
    const { rows: wait } = lock.length ? await db.query("select 1 from staff_payouts where staff_id = $1 and status = 'pending' limit 1", [id]) : { rows: [] };
    if (!lock.length || wait.length) {
      await db.query('rollback');
      if (!lock.length) return res.status(404).json({ error: 'This is no longer here. Go back and try again.' });
      return res.status(409).json({ error: `A payment to ${s.name} is still being sent. Wait until it goes through or fails, then delete them.` });
    }
    // wipe the details: the password can never match, and the old email is free for a new invite
    await db.query(
      `update staff set name = 'Removed member', email = 'deleted-' || id || '@removed.invalid', phone = '', photo_url = null,
              pw_hash = 'deleted', away = false, chat_access = false, deleted_at = now() where id = $1`,
      [id],
    );
    await db.query('delete from staff_sessions where staff_id = $1', [id]);
    await db.query('delete from staff_resets where staff_id = $1', [id]);
    await db.query("update staff_invites set status = 'cancelled' where lower(email) = lower($1) and status = 'sent'", [s.email]);
    await db.query('insert into staff_log (staff_id, what) values ($1, $2)', [req.staff.id, 'Deleted a removed member for good']);
    await db.query('commit');
  } catch (e) {
    await db.query('rollback');
    throw e;
  } finally {
    db.release();
  }
  await dropPushOf('staff', id); // their phones stop getting alerts
  res.json({ ok: true });
});

// POST /api/staff/members/:id/reset: email them a link to set a new password (30 minutes); signs them out everywhere
router.post('/members/:id/reset', requireStaff('team'), async (req, res) => {
  const id = Number(req.params.id);
  const { rows } = await query('select id, name, email, role from staff where id = $1 and active and id <> $2', [id, req.staff.id]);
  if (!rows.length) return res.status(404).json({ error: 'This is no longer here. Go back and try again.' });
  // signing the other manager out with a reset is not allowed; they use "Forgot password?" themselves
  if (rows[0].role === 'manager') return res.status(403).json({ error: "You can't reset the other manager's password. They can use Forgot password." });
  const token = await newReset(id, 30);
  await query('delete from staff_sessions where staff_id = $1', [id]);
  const link = SITE + (process.env.STAFF_URL ? '/' : '') + '?reset=' + token;
  await sendEmail(rows[0].email, 'Set a new AGENTX staff password', `Your manager sent you a link to set a new password. It works for 30 minutes:\n${link}`);
  await logStaff(req.staff.id, 'Sent a password reset link to ' + rows[0].name);
  res.json({ email: rows[0].email, ...(isDev ? { devLink: link } : {}) });
});

// POST /api/staff/members/:id/promote: make an active Support member a manager, while there are fewer than two.
// The lock makes two at once wait in turn, so both can't pass the count.
router.post('/members/:id/promote', requireStaff('team'), async (req, res) => {
  const id = Number(req.params.id);
  const db = await pool.connect();
  let name;
  try {
    await db.query('begin');
    await db.query("select pg_advisory_xact_lock(hashtext('staff_managers'))");
    const { rows } = await db.query("select name from staff where id = $1 and role = 'support' and active and deleted_at is null for update", [id]);
    if (!rows.length) throw Object.assign(new Error('Only an active Support member can be made a manager.'), { status: 400 });
    if ((await mgrCount(db)) >= MAX_MGRS) throw Object.assign(new Error(TOO_MANY), { status: 409 });
    await db.query("update staff set role = 'manager' where id = $1", [id]);
    await db.query('commit');
    name = rows[0].name;
  } catch (e) {
    await db.query('rollback');
    const full = e.code === '23505'; // the database's own limit (before migration 036: one manager only)
    if (e.status || full) return res.status(e.status || 409).json({ error: full ? TOO_MANY : e.message });
    throw e;
  } finally {
    db.release();
  }
  await logStaff(req.staff.id, 'Made ' + name + ' a manager');
  res.json({ ok: true, name });
});

// POST /api/staff/members/:id/perms { perms }: the main manager picks which manager areas the other manager sees.
// They count on the other manager's next request (and straight away in live chat).
const AREA_NAMES = { team: 'Team', money: 'Money and pay', marketers: 'All marketers', chats: 'All live chats', log: "Everyone's log", ids: 'Landlord checks' };
router.post('/members/:id/perms', requireStaff(true), async (req, res) => {
  if (!req.staff.main) return res.status(403).json({ error: 'Only the main manager can change this.' });
  const perms = Object.fromEntries(AREAS.map((a) => [a, req.body?.perms?.[a] !== false]));
  const { rows } = await query("update staff set perms = $2 where id = $1 and role = 'manager' and active and id <> $3 returning name", [
    req.params.id,
    perms,
    req.staff.id,
  ]).catch((e) => {
    if (e.code === '42703') return { rows: null }; // no perms column yet
    throw e;
  });
  if (rows === null) return res.status(503).json({ error: 'Run the database update first (npm run migrate -w server).' });
  if (!rows.length) return res.status(404).json({ error: 'Only the other manager has these switches.' });
  const off = AREAS.filter((a) => !perms[a]).map((a) => AREA_NAMES[a]);
  await logStaff(req.staff.id, `Changed what ${rows[0].name} sees as manager: ` + (off.length ? off.join(', ') + ' off' : 'everything on'));
  res.json({ perms });
});

// POST /api/staff/step-down: the second manager becomes Support team. Not the main manager: AGENTX always keeps one.
router.post('/step-down', requireStaff(true), async (req, res) => {
  const db = await pool.connect();
  try {
    await db.query('begin');
    await db.query("select pg_advisory_xact_lock(hashtext('staff_managers'))");
    if ((await mgrCount(db)) < 2)
      throw Object.assign(new Error("You're the only manager, so you can't step down. Make someone else a manager first."), { status: 400 });
    // the main manager stays: there is always one
    const { rows: main } = await db.query(`select ${MAIN_SQL} as id`);
    if (String(main[0]?.id) === String(req.staff.id)) throw Object.assign(new Error("The main manager can't step down."), { status: 400 });
    await db.query("update staff set role = 'support' where id = $1", [req.staff.id]);
    await db.query('commit');
  } catch (e) {
    await db.query('rollback');
    if (e.status) return res.status(e.status).json({ error: e.message });
    throw e;
  } finally {
    db.release();
  }
  await logStaff(req.staff.id, 'Stepped down from manager to Support team');
  res.json({ ok: true });
});

// GET /api/staff/log?who=ID: the last month of the activity log, newest first. The manager sees everyone's; support staff only
// their own. Older entries are kept in the database, just not shown.
router.get('/log', requireStaff(), async (req, res) => {
  const mgr = canDo(req.staff, 'log');
  const who = mgr ? Number(req.query.who) || null : req.staff.id;
  const { rows: log } = await query(
    `select l.id, l.what, l.at, s.id as staff_id, s.name, s.role, s.photo_url as photo
       from staff_log l left join staff s on s.id = l.staff_id
      where ($1::bigint is null or l.staff_id = $1) and l.at > now() - interval '30 days' order by l.at desc, l.id desc limit 300`,
    [who],
  );
  const { rows: people } = mgr ? await query('select id, name from staff order by name') : { rows: [] };
  res.json({ log, people, all: mgr });
});

export default router;

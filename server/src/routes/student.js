import { Router } from 'express';
import { query } from '../db.js';
import { cleanAnyPhone, cleanEmail, isGhana, maskTo } from '../lib/phone.js';
import { sendCode, checkCode } from '../lib/codes.js';
import { loginOf, codeTarget, codeReply } from '../lib/login.js';
import { checkGoogle } from '../lib/google.js';
import { sendSms } from '../lib/sms.js';
import { forgetOthers } from '../lib/devices.js';
import { dropPushOf } from '../lib/push.js';
import { currentStudent, endAllStudent, endStudent, requireStudent, startStudent } from '../lib/studentSession.js';
import { moveStudentLogin } from '../lib/studentLogins.js';
import { hostelSubaccount, momoOf, otpLeft, refresh, startPayment, submitOtp } from '../lib/payments.js';

// The student side of a hostel: join with the hostel code, sign in with a number, and the student's own dashboard.
const router = Router();
const num = (v) => Number(v) || 0;
const clean = (s, max) =>
  String(s || '')
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, max);
// hostel codes match with capital or small letters, with or without dashes
const codeKey = (c) =>
  String(c || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
const firstName = (n) => String(n || '').split(' ')[0];
// 0244111099 → 024 411 1099 (a number from abroad as it was saved)
const typed = (p) => (isGhana(p) ? p.slice(0, 3) + ' ' + p.slice(3, 6) + ' ' + p.slice(6) : p);
const BAD_NUM = 'Enter your phone number. A Ghana number has 10 digits starting with 0.';

// a student's other ways in (email, Google), kept by their phone number
const loginsOf = async (phone) => (await query('select email, google_id from student_logins where phone = $1', [phone])).rows[0] || {};

// the student a join or sign-in is for: { s, h } with s.left_at set for a student who left, or { error, status }
// Joining is by number; signing in takes a number or an email the student added.
async function findStudent(b) {
  let phone = cleanAnyPhone(b.phone);
  if (b.mode !== 'join' && !phone) {
    const l = loginOf(b);
    if (l?.email) {
      phone = (await query('select phone from student_logins where lower(email) = $1', [l.email])).rows[0]?.phone;
      if (!phone) return { status: 404, error: 'No student account uses this email. Sign in with your number.' };
    }
  }
  if (b.mode === 'join') {
    const key = codeKey(b.code);
    const { rows: hs } = key ? await query("select id, name from hostels where regexp_replace(upper(code), '[^A-Z0-9]', '', 'g') = $1", [key]) : { rows: [] };
    if (!hs.length) return { status: 404, error: "Hostel not found. Check the code on your hostel's notice or QR." };
    if (!phone) return { status: 400, error: BAD_NUM };
    const { rows } = await query(
      'select * from hostel_students where hostel_id = $1 and phone = $2 order by left_at is not null, left_at desc nulls first limit 1',
      [hs[0].id, phone],
    );
    if (!rows.length)
      return { status: 404, error: 'This number is not on ' + hs[0].name + "'s list yet. Ask the manager to add you, or request a bed from Find a hostel." };
    return { s: rows[0], h: hs[0], phone };
  }
  if (!phone) return { status: 400, error: 'Enter your phone number or email.' };
  // signing in: the hostel they are in now, else the one they left last
  const { rows } = await query(
    `select s.*, h.name as hostel_name from hostel_students s join hostels h on h.id = s.hostel_id
      where s.phone = $1 order by s.left_at is not null, s.left_at desc, s.created_at desc limit 1`,
    [phone],
  );
  if (!rows.length) return { status: 404, error: 'No student account uses this number yet. If your hostel gave you a code, join with it instead.' };
  return { s: rows[0], h: { id: rows[0].hostel_id, name: rows[0].hostel_name }, phone };
}
// a student who never agreed to the AGENTX terms ticks the box once
const needTerms = (s) => !s.left_at && !s.terms_at;
// what the phone keeps to show "Continue as" next time
const known = (s, h) => ({ sid: String(s.id), name: s.name, hostel: h.name, phone: s.phone });

// where a student's code goes: joining, to the number; signing in, the email first when they added one
// (via 'phone' is "Try a different way")
const studentTarget = async (f, b) =>
  b.mode === 'join' ? { to: f.phone, way: 'phone', other: null } : codeTarget({ phone: f.phone, email: (await loginsOf(f.phone)).email }, {}, b.via);

// POST /api/student/code { mode: join|signin, code, phone|login, via }: check the student is on a hostel's list, then send a 6-digit code
router.post('/code', async (req, res) => {
  const b = req.body || {};
  const f = await findStudent(b);
  if (f.error) return res.status(f.status).json({ error: f.error });
  const t = await studentTarget(f, b);
  const out = await sendCode(t.to, 'student');
  if (out.error) return res.status(out.status).json({ error: out.error });
  res.json({ ...codeReply(out, t), terms: needTerms(f.s), left: !!f.s.left_at, hostel: f.h.name });
});

// POST /api/student/verify { mode, code, phone, otp, keep, terms }: check the code and sign in.
// Joining with the code for the first time asks for the house rules next (step 3); the student counts as joined after that.
router.post('/verify', async (req, res) => {
  const b = req.body || {};
  const f = await findStudent(b);
  if (f.error) return res.status(f.status).json({ error: f.error });
  const otp = String(b.otp || '').trim();
  if (!/^\d{6}$/.test(otp)) return res.status(400).json({ error: 'Enter the 6-digit code.' });
  if (needTerms(f.s) && b.terms !== true) return res.status(400).json({ error: 'Tick the box to agree to the AGENTX terms' });
  const bad = await checkCode((await studentTarget(f, b)).to, 'student', otp);
  if (bad) return res.status(400).json({ error: bad, wrong: true });
  await signedIn(res, f, b);
});

// after the code or Google: start the session; joining with the code for the first time shows the house rules next,
// with "Other ways to sign in" before them when the student has not added an email or Google yet
async function signedIn(res, f, b) {
  const s = f.s;
  const keep = b.keep === true;
  await startStudent(res.req, res, s.id, keep);
  if (s.left_at) return res.json({ left: true, me: known(s, f.h) });
  const isFirst = b.mode === 'join' && !s.terms_at && !s.joined;
  if (b.terms === true) await query('update hostel_students set terms_at = coalesce(terms_at, now()) where id = $1', [s.id]);
  // the house rules come only when joining with the code
  if (b.mode === 'join' && !s.rules_at) {
    const { rows: rules } = await query('select text from hostel_rules where hostel_id = $1 order by position, id', [s.hostel_id]);
    const lg = await loginsOf(s.phone);
    return res.json({ rules: rules.map((r) => r.text), first: isFirst, me: known(s, f.h), linked: !!(lg.email || lg.google_id) });
  }
  await query('update hostel_students set joined = true where id = $1', [s.id]);
  res.json({ done: true, first: isFirst, me: known(s, f.h) });
}

// POST /api/student/google { credential, keep }: "Continue with Google" for a student who linked it (or added its email)
router.post('/google', async (req, res) => {
  const g = await checkGoogle(req.body?.credential);
  if (!g) return res.status(401).json({ error: 'Google sign-in did not work. Try again.' });
  const { rows } = await query('select phone, google_id from student_logins where google_id = $1 or lower(email) = $2 order by google_id = $1 desc limit 1', [g.id, g.email]);
  if (!rows.length) return res.status(404).json({ error: 'No student account is linked to this Google account. Sign in with your number, then link Google in your profile.' });
  if (!rows[0].google_id) await query('update student_logins set google_id = $1 where phone = $2', [g.id, rows[0].phone]);
  const f = await findStudent({ mode: 'signin', phone: rows[0].phone });
  if (f.error) return res.status(f.status).json({ error: f.error });
  await signedIn(res, f, { keep: req.body?.keep === true });
});

// POST /api/student/rules { agree }: accept the house rules; now the student is in the hostel
router.post('/rules', requireStudent(), async (req, res) => {
  if (req.body?.agree !== true) return res.status(400).json({ error: 'Tick the box to say you have read the rules' });
  await query('update hostel_students set rules_at = now(), joined = true where id = $1', [req.student.id]);
  res.json({ ok: true });
});

// a student who left: what they still owe from their last semester and their receipts
async function leftView(s) {
  const { rows: hr } = await query('select name, created_by from hostels where id = $1', [s.hostel_id]);
  // the semester they left at the end of ended in the same moment they left
  const { rows: sem } = await query(
    `select id, label, snap from hostel_semesters
      where hostel_id = $1 and ended_at <= (select left_at from hostel_students where id = $2) order by ended_at desc limit 1`,
    [s.hostel_id, s.id],
  );
  const L = sem[0];
  const mine = L?.snap?.students?.find((x) => String(x.id) === String(s.id));
  const room = mine?.room_id ? (await query('select name from hostel_rooms where id = $1', [mine.room_id])).rows[0]?.name : '';
  const { rows: pays } = L
    ? await query('select amount, how, created_at from hostel_payments where student_id = $1 and sem_id = $2 order by created_at desc, id desc', [s.id, L.id])
    : { rows: [] };
  const { rows: mgr } = await query(
    "select u.phone from hostel_staff t join users u on u.id = t.user_id where t.hostel_id = $1 and t.role = 'manager' limit 1",
    [s.hostel_id],
  );
  const due = num(s.fee) + num(mine?.debt ?? s.debt);
  const paid = pays.reduce((a, p) => a + num(p.amount), 0);
  return {
    hostel: hr[0]?.name || 'your hostel',
    sem: L?.label || 'the semester',
    roomText: room ? 'Room ' + room + ', bed ' + mine.bed : 'your bed',
    due,
    paid,
    owed: Math.max(0, due - paid),
    pays: pays.map((p) => ({ amount: num(p.amount), how: p.how, created_at: p.created_at })),
    managerPhone: mgr[0]?.phone || '',
  };
}

// GET /api/student/me: everything on the student's dashboard (or the rules to accept, or the left page)
router.get('/me', requireStudent(true), async (req, res) => {
  const s = req.student;
  if (s.left_at) return res.json({ left: await leftView(s) });
  const { rows: hr } = await query(
    `select id, name, campus, color, grad, logo_url, semester, pay_parts, cur_sem, code, payout_kind, payout_network, payout_bank, payout_number
       from hostels where id = $1`,
    [s.hostel_id],
  );
  const h = hr[0];
  const { rows: rules } = await query('select text from hostel_rules where hostel_id = $1 order by position, id', [h.id]);
  if (!s.joined) return res.json({ needRules: true, hostel: { name: h.name }, rules: rules.map((r) => r.text), me: known(s, h) });
  const { rows: room } = s.room_id ? await query('select name, block from hostel_rooms where id = $1', [s.room_id]) : { rows: [] };
  const block = room[0]?.block || '';
  const [{ rows: pays }, { rows: notices }, { rows: claims }, { rows: issues }] = await Promise.all([
    query('select id, amount, how, by_name, created_at from hostel_payments where student_id = $1 and sem_id = $2 order by created_at desc, id desc', [
      s.id,
      h.cur_sem,
    ]),
    // notices to everyone or to the student's block
    query(
      `select n.id, n.text, n.to_block, n.created_at, exists (select 1 from hostel_notice_seen x where x.notice_id = n.id and x.student_id = $3) as seen
         from hostel_notices n where n.hostel_id = $1 and (n.to_block = 'all' or $2 = any(string_to_array(n.to_block, ','))) order by n.created_at desc, n.id desc limit 50`,
      [h.id, block, s.id],
    ),
    // bank payments they told the hostel about, and the problems they reported
    query('select id, amount, ref, via, status, created_at from hostel_bank_claims where student_id = $1 order by created_at desc, id desc limit 30', [s.id]),
    query('select id, kind, text, status, created_at, fixed_at from hostel_issues where student_id = $1 order by created_at desc, id desc limit 50', [s.id]),
  ]);
  res.json({
    hostel: {
      id: h.id,
      name: h.name,
      campus: h.campus,
      color: h.color,
      grad: h.grad,
      logo_url: h.logo_url,
      semester: h.semester,
      pay_parts: h.pay_parts,
      // where fees paid in the app go (the full number, so students can send from a bank app)
      payout: h.payout_kind ? { kind: h.payout_kind, network: h.payout_network, bank: h.payout_bank, number: h.payout_number } : null,
    },
    me: {
      id: s.id,
      name: s.name,
      phone: s.phone,
      ...(await (async (lg) => ({ email: lg.email || '', google: !!lg.google_id }))(await loginsOf(s.phone))),
      photo_url: s.photo_url,
      name_req: s.name_req,
      room: room[0]?.name || '',
      block,
      bed: s.bed,
      fee: num(s.fee),
      debt: num(s.debt),
      paid: pays.reduce((a, p) => a + num(p.amount), 0),
      pays: pays.map((p) => ({ ...p, amount: num(p.amount) })),
      rules_at: s.rules_at,
      coming_back: s.coming_back,
      alerts: s.alerts,
      claims: claims.map((c) => ({ ...c, amount: num(c.amount) })),
      issues,
    },
    rules: rules.map((r) => r.text),
    notices,
  });
});

// POST /api/student/seen: the student opened Notices, so their notices count as seen
router.post('/seen', requireStudent(), async (req, res) => {
  const s = req.student;
  await query(
    `insert into hostel_notice_seen (notice_id, student_id)
     select n.id, $2 from hostel_notices n left join hostel_rooms r on r.id = $3
      where n.hostel_id = $1 and (n.to_block = 'all' or r.block = any(string_to_array(n.to_block, ','))) on conflict do nothing`,
    [s.hostel_id, s.id, s.room_id],
  );
  res.json({ ok: true });
});

// PUT /api/student/coming-back { answer: yes|no }: coming back next academic year, or leaving
router.put('/coming-back', requireStudent(), async (req, res) => {
  const a = req.body?.answer;
  if (!['yes', 'no'].includes(a)) return res.status(400).json({ error: 'Pick Coming back or Leaving' });
  await query('update hostel_students set coming_back = $2 where id = $1', [req.student.id, a]);
  res.json({ ok: true });
});

// a line in the hostel's Recent changes
const logChange = (id, text) => query('insert into hostel_changes (hostel_id, text) values ($1, $2)', [id, text]);
const nameOk = (n) => n.split(' ').length >= 2 && n.length >= 4;

// PUT /api/student/me { name?, photo? }: a new name waits for the manager; a photo is an upload id, or null to remove it
router.put('/me', requireStudent(), async (req, res) => {
  const s = req.student;
  const b = req.body || {};
  let nameReq = false;
  if (b.name !== undefined) {
    const n = clean(b.name, 60);
    if (!nameOk(n)) return res.status(400).json({ error: 'Type your first and last name' });
    nameReq = n !== s.name;
    await query('update hostel_students set name_req = $2 where id = $1', [s.id, nameReq ? n : null]);
    if (nameReq) await logChange(s.hostel_id, s.name + ' (student) asked to change their name to ' + n);
  }
  if (b.photo !== undefined) {
    let url = null;
    if (b.photo !== null) {
      const { rows } = await query("select url from uploads where id::text = $1 and student_id = $2 and kind = 'photo'", [String(b.photo), s.id]);
      if (!rows.length) return res.status(400).json({ error: 'Upload the photo again.' });
      url = rows[0].url;
    }
    await query('update hostel_students set photo_url = $2 where id = $1', [s.id, url]);
  }
  res.json({ ok: true, nameReq });
});

// the student's ways in, as the profile shows them
const waysOf = async (phone) => {
  const lg = await loginsOf(phone);
  return { email: lg.email || '', google: !!lg.google_id };
};
// another student's account uses this email
const emailTaken = async (phone, email) => (await query('select 1 from student_logins where phone <> $1 and lower(email) = $2', [phone, email])).rows.length > 0;

// someone at this hostel (staff or another student) already uses this number
const phoneTaken = async (s, phone) => {
  const { rows } = await query(
    `select 1 from hostel_students where hostel_id = $1 and phone = $2 and id <> $3 and left_at is null
     union all select 1 from hostel_staff t join users u on u.id = t.user_id where t.hostel_id = $1 and u.phone = $2 limit 1`,
    [s.hostel_id, phone, s.id],
  );
  return rows.length > 0;
};

// POST /api/student/me/phone/code { phone }: a code to the new number before it is saved
router.post('/me/phone/code', requireStudent(), async (req, res) => {
  const phone = cleanAnyPhone(req.body?.phone);
  if (!phone) return res.status(400).json({ error: BAD_NUM });
  if (await phoneTaken(req.student, phone)) return res.status(409).json({ error: 'Someone at this hostel already uses that number' });
  const out = await sendCode(phone, 'phone');
  if (out.error) return res.status(out.status).json({ error: out.error });
  res.json(out);
});

// POST /api/student/me/phone { phone, code, name }: save the new number (and ask for the new name, if it changed)
router.post('/me/phone', requireStudent(), async (req, res) => {
  const s = req.student;
  const phone = cleanAnyPhone(req.body?.phone);
  if (!phone) return res.status(400).json({ error: BAD_NUM });
  if (await phoneTaken(s, phone)) return res.status(409).json({ error: 'Someone at this hostel already uses that number' });
  const bad = await checkCode(phone, 'phone', String(req.body?.code || '').trim());
  if (bad) return res.status(400).json({ error: bad });
  const n = clean(req.body?.name, 60);
  const nameReq = nameOk(n) && n !== s.name;
  await query('update hostel_students set phone = $2, sent_to = case when sent_to = $3 then $2 else sent_to end, name_req = $4 where id = $1', [
    s.id,
    phone,
    s.phone,
    nameReq ? n : s.name_req,
  ]);
  await moveStudentLogin(s.phone, phone);
  await logChange(
    s.hostel_id,
    s.name +
      ' (student) ' +
      [nameReq ? 'asked to change their name to ' + n : '', 'changed their phone number to ' + typed(phone)].filter(Boolean).join(' and '),
  );
  res.json({ ok: true, nameReq });
});

// POST /api/student/me/email/code { email }: a code to the email before it is added (or changed)
router.post('/me/email/code', requireStudent(true), async (req, res) => {
  const email = cleanEmail(req.body?.email);
  if (!email) return res.status(400).json({ error: 'Enter a valid email address' });
  if (await emailTaken(req.student.phone, email)) return res.status(409).json({ error: 'Another student account uses this email.' });
  const out = await sendCode(email, 'email');
  if (out.error) return res.status(out.status).json({ error: out.error });
  res.json({ ...out, to: maskTo(email) });
});

// POST /api/student/me/email { email, code }: add or change the email
router.post('/me/email', requireStudent(true), async (req, res) => {
  const s = req.student;
  const email = cleanEmail(req.body?.email);
  if (!email) return res.status(400).json({ error: 'Enter a valid email address' });
  if (await emailTaken(s.phone, email)) return res.status(409).json({ error: 'Another student account uses this email.' });
  const bad = await checkCode(email, 'email', String(req.body?.code || '').trim());
  if (bad) return res.status(400).json({ error: bad });
  await query(
    'insert into student_logins (phone, email) values ($1, $2) on conflict (phone) do update set email = $2, google_id = case when lower(student_logins.email) = $2 then student_logins.google_id else null end',
    [s.phone, email],
  );
  await sendSms(s.phone, 'An email was added to your AGENTX student account. If this was not you, tell your hostel manager.');
  res.json(await waysOf(s.phone));
});

// DELETE /api/student/me/email: remove the email (and the Google account linked with it); the number stays
router.delete('/me/email', requireStudent(true), async (req, res) => {
  await query('update student_logins set email = null, google_id = null where phone = $1', [req.student.phone]);
  res.json(await waysOf(req.student.phone));
});

// POST /api/student/me/google { credential }: link Google; its email becomes the student's email when they have none
router.post('/me/google', requireStudent(true), async (req, res) => {
  const s = req.student;
  const g = await checkGoogle(req.body?.credential);
  if (!g) return res.status(401).json({ error: 'Google sign-in did not work. Try again.' });
  const { rows: taken } = await query('select 1 from student_logins where phone <> $1 and (google_id = $2 or lower(email) = $3)', [s.phone, g.id, g.email]);
  if (taken.length) return res.status(409).json({ error: 'Another student account uses this Google account.' });
  await query(
    'insert into student_logins (phone, email, google_id) values ($1, $2, $3) on conflict (phone) do update set google_id = $3, email = coalesce(student_logins.email, $2)',
    [s.phone, g.email, g.id],
  );
  await sendSms(s.phone, 'Google was linked to your AGENTX student account. If this was not you, tell your hostel manager.');
  res.json(await waysOf(s.phone));
});

// DELETE /api/student/me/google: unlink Google; the email stays for codes
router.delete('/me/google', requireStudent(true), async (req, res) => {
  await query('update student_logins set google_id = null where phone = $1', [req.student.phone]);
  res.json(await waysOf(req.student.phone));
});

// PUT /api/student/alerts { notices, fees, issues }: which phone alerts the student wants
router.put('/alerts', requireStudent(), async (req, res) => {
  const b = req.body || {};
  const al = { notices: b.notices !== false, fees: b.fees !== false, issues: b.issues !== false };
  await query('update hostel_students set alerts = $2 where id = $1', [req.student.id, JSON.stringify(al)]);
  res.json({ alerts: al });
});

// POST /api/student/feedback { stars, tags, note }: Rate AGENTX from a student
const FB_TAGS = ['Paying fees', 'My room', 'Notices', 'Complaints', 'Chat with us', 'Speed', 'Other'];
router.post('/feedback', requireStudent(), async (req, res) => {
  const stars = Number(req.body?.stars);
  if (!(stars >= 1 && stars <= 5)) return res.status(400).json({ error: 'Tap a star to rate first' });
  const tags = (Array.isArray(req.body?.tags) ? req.body.tags : []).filter((t) => FB_TAGS.includes(t));
  const note = clean(req.body?.note, 500) || null;
  await query('insert into feedback (student_id, stars, tags, note) values ($1, $2, $3, $4)', [req.student.id, stars, tags, note]);
  res.status(201).json({ ok: true });
});

// ---------- fees: pay in the app, and bank payments to confirm ----------

// what the student pays next: one part (or the rest, if less), and how much is left this semester
async function feeNow(s) {
  const { rows } = await query(
    `select h.pay_parts, (select coalesce(sum(amount), 0) from hostel_payments p where p.student_id = $1 and p.sem_id is not distinct from h.cur_sem) as paid
       from hostels h where h.id = $2`,
    [s.id, s.hostel_id],
  );
  const left = Math.max(0, num(s.fee) + num(s.debt) - num(rows[0].paid));
  const part = Math.ceil(num(s.fee) / (rows[0].pay_parts || 1));
  return { left, next: Math.min(left, part) };
}

// POST /api/student/pay: send a MoMo prompt for the next part of the fee; the money goes to the hostel's account
router.post('/pay', requireStudent(), async (req, res) => {
  const s = req.student;
  const { next } = await feeNow(s);
  if (!(next > 0)) return res.status(400).json({ error: 'You have paid this semester in full.' });
  // MoMo fees come with Pro, and pause while the hostel's plan is unpaid
  const { rows: hp } = await query('select plan, bill from hostels where id = $1', [s.hostel_id]);
  if (hp[0]?.plan !== 'pro' || hp[0]?.bill != null)
    return res
      .status(409)
      .json({ error: "Your hostel doesn't take fees in the app right now. Pay at the hostel office or into their bank account.", code: 'no_payout' });
  const momo = momoOf(req.body || {}, res);
  if (!momo) return;
  const sub = await hostelSubaccount(s.hostel_id);
  if (sub === null)
    return res.status(409).json({ error: "Your hostel hasn't set up MoMo fees yet. Pay at the hostel office or into their bank account.", code: 'no_payout' });
  const p = await startPayment({
    purpose: 'fee',
    qty: 1,
    amount: next,
    ...momo,
    sim: req.body.sim,
    subaccount: sub || null,
    hostelId: s.hostel_id,
    studentId: s.id,
  });
  res.status(201).json({ payment: { ref: p.ref, status: p.status, total: Number(p.total) } });
});

// the student's own fee payment
const myPay = async (req) =>
  (await query("select * from payments where ref = $1 and student_id = $2 and purpose = 'fee'", [req.params.ref, req.student.id])).rows[0];

// GET /api/student/pay/:ref: how the payment is going
router.get('/pay/:ref', requireStudent(), async (req, res) => {
  let p = await myPay(req);
  if (!p) return res.status(404).json({ error: 'Payment not found.' });
  p = await refresh(p);
  // still waiting long after the prompt: say we are checking with the network
  // waiting for the student's one-time code comes first ('otp')
  const late = p.sim === 'check' || Date.now() - new Date(p.created_at).getTime() > 3 * 60 * 1000;
  const status = p.status !== 'pending' ? p.status : otpLeft(p.ref) ? 'otp' : late ? 'checking' : 'pending';
  res.json({ payment: { ref: p.ref, total: Number(p.total), status, reason: p.fail_reason, paid_at: p.paid_at } });
});

// POST /api/student/pay/:ref/otp { otp }: the one-time code some networks text before the MoMo prompt
router.post('/pay/:ref/otp', requireStudent(), async (req, res) => {
  const p = await myPay(req);
  if (!p) return res.status(404).json({ error: 'Payment not found.' });
  const code = String(req.body?.otp || '').trim();
  if (!/^\d{4,8}$/.test(code)) return res.status(400).json({ error: 'Enter the code from the text message.' });
  const out = await submitOtp(p, code);
  if (out.error) return res.status(out.status).json({ error: out.error, done: !!out.done });
  res.json({ ok: true });
});

// POST /api/student/pay/:ref/cancel: the student stopped waiting; if they approve later the payment still counts
router.post('/pay/:ref/cancel', requireStudent(), async (req, res) => {
  const p = await myPay(req);
  if (!p) return res.status(404).json({ error: 'Payment not found.' });
  await query("update payments set status = 'failed', fail_reason = 'cancelled' where id = $1 and status = 'pending'", [p.id]);
  res.json({ ok: true });
});

// POST /api/student/claims: "I paid at the bank" (deposit) or "I've sent the money" (transfer from a bank app)
router.post('/claims', requireStudent(), async (req, res) => {
  const s = req.student;
  const b = req.body || {};
  const via = b.via === 'transfer' ? 'transfer' : 'deposit';
  const amount = Math.round(Number(b.amount) * 100) / 100;
  if (!(amount > 0) || amount > 1000000) return res.status(400).json({ error: 'Enter the amount you paid' });
  const ref = clean(b.ref, 30);
  if (!ref) return res.status(400).json({ error: via === 'transfer' ? 'Enter the transaction ID from your bank app' : 'Enter the reference or slip number' });
  let slip = null;
  if (b.slip) {
    const { rows } = await query("select url from uploads where id::text = $1 and student_id = $2 and kind in ('slip', 'photo')", [String(b.slip), s.id]);
    if (!rows.length) return res.status(400).json({ error: 'Add the slip photo again.' });
    slip = rows[0].url;
  }
  const { rows: h } = await query('select cur_sem from hostels where id = $1', [s.hostel_id]);
  await query('insert into hostel_bank_claims (hostel_id, student_id, amount, ref, slip_url, via, sem_id) values ($1, $2, $3, $4, $5, $6, $7)', [
    s.hostel_id,
    s.id,
    amount,
    ref,
    slip,
    via,
    h[0].cur_sem,
  ]);
  res.status(201).json({ ok: true });
});

// ---------- complaints ----------
const KINDS = ['Water', 'Light', 'Plumbing', 'Furniture', 'Security', 'Other'];

// POST /api/student/issues: report a problem; the manager and porters see it on their Complaints tab
router.post('/issues', requireStudent(), async (req, res) => {
  const s = req.student;
  const kind = KINDS.includes(req.body?.kind) ? req.body.kind : 'Other';
  const text = String(req.body?.text || '')
    .trim()
    .slice(0, 1000);
  if (!text) return res.status(400).json({ error: 'Say what the problem is' });
  const { rows: h } = await query('select cur_sem from hostels where id = $1', [s.hostel_id]);
  await query('insert into hostel_issues (hostel_id, student_id, kind, text, sem_id) values ($1, $2, $3, $4, $5)', [
    s.hostel_id,
    s.id,
    kind,
    text,
    h[0].cur_sem,
  ]);
  res.status(201).json({ ok: true });
});

// POST /api/student/logout: sign out on this device
router.post('/logout', async (req, res) => {
  await endStudent(req, res);
  res.json({ ok: true });
});

// POST /api/student/logout-all: sign out on every device; a lost phone gets no more alerts either
router.post('/logout-all', requireStudent(true), async (req, res) => {
  await endAllStudent(req.student.phone, res);
  const { rows } = await query('select id from hostel_students where phone = $1', [req.student.phone]);
  for (const s of rows) await dropPushOf('student', s.id);
  await forgetOthers('student', req.student.id, req);
  res.json({ ok: true });
});

// GET /api/student/who: is a student signed in here (for the welcome page); never an error
router.get('/who', async (req, res) => {
  const s = await currentStudent(req, res); // (also keeps "keep me signed in" going)
  res.json({ signedIn: !!s, left: !!s?.left_at, first: s ? firstName(s.name) : '' });
});

export default router;

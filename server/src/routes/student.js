import { Router } from 'express';
import { query } from '../db.js';
import { cleanPhone } from '../lib/phone.js';
import { sendCode, checkCode } from '../lib/codes.js';
import { currentStudent, endStudent, requireStudent, startStudent } from '../lib/studentSession.js';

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
// 0244111099 → 024 411 1099
const typed = (p) => p.slice(0, 3) + ' ' + p.slice(3, 6) + ' ' + p.slice(6);

// the student a join or sign-in is for: { s, h } with s.left_at set for a student who left, or { error, status }
async function findStudent(b) {
  const phone = cleanPhone(b.phone);
  if (b.mode === 'join') {
    const key = codeKey(b.code);
    const { rows: hs } = key ? await query("select id, name from hostels where regexp_replace(upper(code), '[^A-Z0-9]', '', 'g') = $1", [key]) : { rows: [] };
    if (!hs.length) return { status: 404, error: "Hostel not found. Check the code on your hostel's notice or QR." };
    if (!phone) return { status: 400, error: 'Enter a 10-digit phone number starting with 0' };
    const { rows } = await query(
      'select * from hostel_students where hostel_id = $1 and phone = $2 order by left_at is not null, left_at desc nulls first limit 1',
      [hs[0].id, phone],
    );
    if (!rows.length)
      return { status: 404, error: 'This number is not on ' + hs[0].name + "'s list yet. Ask the manager to add you, or request a bed from Find a hostel." };
    return { s: rows[0], h: hs[0], phone };
  }
  if (!phone) return { status: 400, error: 'Enter a 10-digit phone number starting with 0' };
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

// POST /api/student/code { mode: join|signin, code, phone }: check the number is on a hostel's list, then send a 6-digit code
router.post('/code', async (req, res) => {
  const f = await findStudent(req.body || {});
  if (f.error) return res.status(f.status).json({ error: f.error });
  const out = await sendCode(f.phone, 'student');
  if (out.error) return res.status(out.status).json({ error: out.error });
  res.json({ ...out, terms: needTerms(f.s), left: !!f.s.left_at, hostel: f.h.name });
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
  const bad = await checkCode(f.phone, 'student', otp);
  if (bad) return res.status(400).json({ error: bad, wrong: true });

  const s = f.s;
  const keep = b.keep === true;
  await startStudent(res, s.id, keep);
  if (s.left_at) return res.json({ left: true, me: known(s, f.h) });
  const isFirst = b.mode === 'join' && !s.terms_at && !s.joined;
  if (b.terms === true) await query('update hostel_students set terms_at = coalesce(terms_at, now()) where id = $1', [s.id]);
  // the house rules come only when joining with the code
  if (b.mode === 'join' && !s.rules_at) {
    const { rows: rules } = await query('select text from hostel_rules where hostel_id = $1 order by position, id', [s.hostel_id]);
    return res.json({ rules: rules.map((r) => r.text), first: isFirst, me: known(s, f.h) });
  }
  await query('update hostel_students set joined = true where id = $1', [s.id]);
  res.json({ done: true, first: isFirst, me: known(s, f.h) });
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
  const { rows: hr } = await query('select id, name, campus, color, grad, logo_url, semester, pay_parts, cur_sem, code from hostels where id = $1', [
    s.hostel_id,
  ]);
  const h = hr[0];
  const { rows: rules } = await query('select text from hostel_rules where hostel_id = $1 order by position, id', [h.id]);
  if (!s.joined) return res.json({ needRules: true, hostel: { name: h.name }, rules: rules.map((r) => r.text), me: known(s, h) });
  const { rows: room } = s.room_id ? await query('select name, block from hostel_rooms where id = $1', [s.room_id]) : { rows: [] };
  const block = room[0]?.block || '';
  const [{ rows: pays }, { rows: notices }] = await Promise.all([
    query('select id, amount, how, by_name, created_at from hostel_payments where student_id = $1 and sem_id = $2 order by created_at desc, id desc', [
      s.id,
      h.cur_sem,
    ]),
    // notices to everyone or to the student's block
    query(
      `select n.id, n.text, n.to_block, n.created_at, exists (select 1 from hostel_notice_seen x where x.notice_id = n.id and x.student_id = $3) as seen
         from hostel_notices n where n.hostel_id = $1 and (n.to_block = 'all' or n.to_block = $2) order by n.created_at desc, n.id desc limit 50`,
      [h.id, block, s.id],
    ),
  ]);
  res.json({
    hostel: { id: h.id, name: h.name, campus: h.campus, color: h.color, grad: h.grad, logo_url: h.logo_url, semester: h.semester, pay_parts: h.pay_parts },
    me: {
      id: s.id,
      name: s.name,
      phone: s.phone,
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
      where n.hostel_id = $1 and (n.to_block = 'all' or n.to_block = r.block) on conflict do nothing`,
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
  const phone = cleanPhone(req.body?.phone);
  if (!phone) return res.status(400).json({ error: 'Type a 10-digit phone number, like 024 123 4567' });
  if (await phoneTaken(req.student, phone)) return res.status(409).json({ error: 'Someone at this hostel already uses that number' });
  const out = await sendCode(phone, 'phone');
  if (out.error) return res.status(out.status).json({ error: out.error });
  res.json(out);
});

// POST /api/student/me/phone { phone, code, name }: save the new number (and ask for the new name, if it changed)
router.post('/me/phone', requireStudent(), async (req, res) => {
  const s = req.student;
  const phone = cleanPhone(req.body?.phone);
  if (!phone) return res.status(400).json({ error: 'Type a 10-digit phone number, like 024 123 4567' });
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
  await logChange(
    s.hostel_id,
    s.name +
      ' (student) ' +
      [nameReq ? 'asked to change their name to ' + n : '', 'changed their phone number to ' + typed(phone)].filter(Boolean).join(' and '),
  );
  res.json({ ok: true, nameReq });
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

// POST /api/student/logout: sign out on this device
router.post('/logout', async (req, res) => {
  await endStudent(req, res);
  res.json({ ok: true });
});

// GET /api/student/who: is a student signed in here (for the welcome page); never an error
router.get('/who', async (req, res) => {
  const s = await currentStudent(req);
  res.json({ signedIn: !!s, left: !!s?.left_at, first: s ? firstName(s.name) : '' });
});

export default router;

import { Router } from 'express';
import { pool, query } from '../db.js';
import { cleanPhone } from '../lib/phone.js';
import { sendCode, checkCode } from '../lib/codes.js';
import { currentUser, requireUser, startSession } from '../lib/session.js';
import { sendSms } from '../lib/sms.js';
import { readPayout } from '../lib/payout.js';

const router = Router();

// room names use the floor's letter: Ground G1, First F1 ...; with more than one block the block letter goes first (AG1, BF2)
const FLOOR_CODE = ['G', 'F', 'S', 'T', 'FO', 'FI', 'SI', 'SE', 'E', 'N'];
const SEMESTER = '2026/27 · Semester 1';
const COLOR = /^#[0-9a-f]{6}$/i;
const GRAD = /^linear-gradient\(135deg, #[0-9a-f]{6}, #[0-9a-f]{6}\)$/i;
const GPS = /^[A-Z]{2}-\d{3,4}-\d{4}$/;
const clean = (s, max) =>
  String(s || '')
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, max);

// is this number already an AGENTX account? Picks the kind of code to send.
const purposeFor = async (phone) => ((await query('select 1 from users where phone = $1', [phone])).rows.length ? 'signin' : 'signup');

// POST /api/hostels/code: send a code. for 'signin' the number must run a hostel; for 'list' any number works
router.post('/code', async (req, res) => {
  req.body = req.body || {};
  const phone = cleanPhone(req.body.phone);
  if (!phone) return res.status(400).json({ error: 'Enter a 10-digit phone number starting with 0' });
  if (req.body.for === 'signin') {
    const { rows } = await query('select 1 from hostel_staff s join users u on u.id = s.user_id where u.phone = $1 limit 1', [phone]);
    if (!rows.length) return res.status(404).json({ error: 'Hostel not found' });
  }
  const out = await sendCode(phone, req.body.for === 'signin' ? 'signin' : await purposeFor(phone));
  if (out.error) return res.status(out.status).json({ error: out.error });
  res.json(out);
});

// the rooms of a layout: blocks -> floors -> room sizes ({ rooms, beds }); returns null when it doesn't add up
function buildRooms(layout, fees) {
  if (!Array.isArray(layout) || !layout.length || layout.length > 8) return null;
  const many = layout.length > 1;
  const out = [];
  for (const [b, block] of layout.entries()) {
    const bl = String.fromCharCode(65 + b);
    if (!Array.isArray(block?.floors) || !block.floors.length || block.floors.length > 10) return null;
    for (const [f, floor] of block.floors.entries()) {
      if (!Array.isArray(floor?.types) || !floor.types.length || floor.types.length > 5) return null;
      let r = 0;
      for (const g of floor.types) {
        const rooms = Number(g.rooms),
          beds = Number(g.beds);
        if (!Number.isInteger(rooms) || rooms < 0 || rooms > 60 || !Number.isInteger(beds) || beds < 1 || beds > 8) return null;
        for (let j = 0; j < rooms; j++) {
          r++;
          out.push({ block: bl, floor: f, name: (many ? bl : '') + FLOOR_CODE[f] + r, beds, fee: Number(fees?.[beds]) || 0 });
        }
      }
    }
  }
  return out;
}

// what's wrong with a new hostel, in the order the steps ask for it ('' when it's fine)
function problem(b, rooms) {
  if (!clean(b.name, 60)) return 'Enter the hostel name';
  if (!clean(b.campus, 120)) return 'Pick the school your hostel is near';
  if (!Number.isFinite(Number(b.lat)) || !Number.isFinite(Number(b.lng)) || b.lat === null || b.lng === null)
    return 'Stand at the hostel and tap Use my current location';
  if (!GPS.test(String(b.gps || ''))) return 'Enter the GPS address like AK-039-5028';
  if (clean(b.mgr, 60).length < 3) return "Enter the manager's name";
  if (!cleanPhone(b.phone)) return 'Enter a 10-digit phone number starting with 0';
  if (!COLOR.test(String(b.color || '')) || (b.grad && !GRAD.test(String(b.grad)))) return 'Pick a hostel colour';
  if (!rooms || !rooms.length) return 'Add at least one room';
  const noFee = rooms.find((r) => !(r.fee > 0) || r.fee > 100000);
  if (noFee) return 'Enter the fee for ' + (noFee.beds === 1 ? '1 in a room' : noFee.beds + ' in a room');
  if (!Array.isArray(b.rules) || !b.rules.some((t) => clean(t, 200))) return 'Keep at least one house rule';
  if (![1, 2, 3].includes(Number(b.parts))) return 'Pick how students pay';
  if (!['basic', 'pro'].includes(b.plan)) return 'Pick a plan';
  if (b.agreed !== true) return 'Tick the box to agree to the AGENTX terms';
  return '';
}

// a code students join with: the name's first 10 letters, a dash and 4 digits
const makeCode = (name) =>
  (name
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 10)
    .replace(/-$/, '') || 'HOSTEL') +
  '-' +
  String(1000 + Math.floor(Math.random() * 9000));

// POST /api/hostels: create the hostel. A number not signed in on this phone needs its code; a new number gets an account.
router.post('/', async (req, res) => {
  const b = req.body || {};
  const rooms = buildRooms(b.layout, b.fees);
  const bad = problem(b, rooms);
  if (bad) return res.status(400).json({ error: bad });
  if (rooms.length > 1000) return res.status(400).json({ error: 'That is more than 1,000 rooms. Check the numbers of rooms.' });
  const phone = cleanPhone(b.phone);

  // the account: the one signed in here if it's the same number, otherwise check the code
  const me = await currentUser(req);
  let userId = me && me.phone === phone ? me.id : null;
  if (!userId) {
    const purpose = await purposeFor(phone);
    const wrong = await checkCode(phone, purpose, String(b.code || '').trim());
    if (wrong) return res.status(400).json({ error: wrong, needCode: true });
    const { rows: found } = await query('select id from users where phone = $1', [phone]);
    userId = found[0]?.id;
    if (!userId) {
      const { rows } = await query("insert into users (phone, name, role, marketer_code) values ($1, $2, 'hostel', $3) returning id", [
        phone,
        clean(b.mgr, 60),
        clean(b.mk, 12).toUpperCase() || null,
      ]);
      userId = rows[0].id;
    }
    await startSession(res, userId);
  }

  // hostel, manager, rooms and rules in one go
  const db = await pool.connect();
  try {
    await db.query('begin');
    let hostel;
    for (let i = 0; !hostel && i < 5; i++) {
      const { rows } = await db.query(
        `insert into hostels (code, name, campus, lat, lng, gps, color, grad, plan, pay_parts, semester, marketer_code, created_by)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) on conflict (code) do nothing returning id, name, code`,
        [
          makeCode(clean(b.name, 60)),
          clean(b.name, 60),
          clean(b.campus, 120),
          Number(b.lat),
          Number(b.lng),
          b.gps,
          b.color,
          b.grad || '',
          b.plan,
          Number(b.parts),
          SEMESTER,
          clean(b.mk, 12).toUpperCase() || null,
          userId,
        ],
      );
      hostel = rows[0];
    }
    await db.query("insert into hostel_staff (hostel_id, user_id, role) values ($1, $2, 'manager')", [hostel.id, userId]);
    for (const [i, r] of rooms.entries())
      await db.query('insert into hostel_rooms (hostel_id, block, floor, name, beds, fee, position) values ($1, $2, $3, $4, $5, $6, $7)', [
        hostel.id,
        r.block,
        r.floor,
        r.name,
        r.beds,
        r.fee,
        i,
      ]);
    const rules = b.rules
      .map((t) => clean(t, 200))
      .filter(Boolean)
      .slice(0, 30);
    for (const [i, t] of rules.entries()) await db.query('insert into hostel_rules (hostel_id, text, position) values ($1, $2, $3)', [hostel.id, t, i]);
    await db.query('commit');
    res.status(201).json({ hostel });
  } catch (e) {
    await db.query('rollback');
    throw e;
  } finally {
    db.release();
  }
});

// the hostels this account runs, with its role in each
const mine = (userId) =>
  query(
    `select h.id, h.name, h.campus, h.color, h.grad, h.logo_url, h.semester, s.role
       from hostel_staff s join hostels h on h.id = s.hostel_id
      where s.user_id = $1 order by h.created_at`,
    [userId],
  ).then((r) => r.rows);

// GET /api/hostels/mine
router.get('/mine', requireUser(), async (req, res) => {
  res.json({ hostels: await mine(req.user.id) });
});

// only people who run the hostel get past this; puts their role on req.staff and what they may do on req.can
const staffOnly = async (req, res, next) => {
  const { rows } = await query(
    'select role, joined_at, can_fees, can_totals, can_notices, can_add, can_rooms from hostel_staff where hostel_id = $1 and user_id = $2',
    [req.params.id, req.user.id],
  );
  if (!rows.length) return res.status(404).json({ error: 'Hostel not found' });
  const r = rows[0];
  req.staff = r.role;
  req.joined = !!r.joined_at;
  const all = r.role === 'manager';
  req.can = {
    fees: all || r.can_fees,
    totals: all || r.can_totals,
    notices: all || r.can_notices,
    add: all || r.can_add,
    rooms: all || r.can_rooms,
  };
  next();
};
// the manager can always; a porter only when the manager left that duty on
const DUTY_OFF = { fees: 'recording payments', notices: 'posting notices', add: 'adding students', rooms: 'editing room names' };
const allow = (k) => (req, res, next) => (req.can[k] ? next() : res.status(403).json({ error: 'Your manager has turned off ' + DUTY_OFF[k] + ' for you' }));
const idOk = (req, res, next) => (/^\d+$/.test(req.params.id) ? next() : res.status(404).json({ error: 'Hostel not found' }));

// SMS: the plan gives 2 (Basic) or 6 (Pro) per bed each semester, used first; bought SMS carry over
const SMS_PER_BED = { basic: 2, pro: 6 };
const smsOf = (h, beds) => {
  const incl = (SMS_PER_BED[h.plan] || 2) * beds;
  const used = Math.min(h.sms_used, incl);
  return { incl, used, extra: h.sms_extra, left: incl - used + h.sms_extra };
};
// takes n SMS: the plan's first, then bought ones
const takeSms = (db, id, s, n) => {
  const a = Math.min(n, s.incl - s.used);
  return db.query('update hostels set sms_used = $2, sms_extra = greatest(0, sms_extra - $3) where id = $1', [id, s.used + a, n - a]);
};
const num = (v) => Number(v) || 0;

// everything the dashboard shows: hostel, rooms, rules, photos, students with payments, notices, SMS left
async function load(id, req) {
  const role = req.staff;
  const isMgr = role === 'manager';
  const [
    { rows: h },
    { rows: rooms },
    { rows: rules },
    { rows: photos },
    { rows: students },
    { rows: pays },
    { rows: notices },
    { rows: staff },
    { rows: visitors },
    { rows: changes },
  ] = await Promise.all([
    query(
      `select id, code, name, campus, lat, lng, gps, color, grad, logo_url, plan, pay_parts, semester, trial, sms_used, sms_extra, join_bulk_at, join_bulk_n,
              payout_kind, payout_network, payout_bank, payout_number from hostels where id = $1`,
      [id],
    ),
    query('select id, block, floor, name, beds, fee from hostel_rooms where hostel_id = $1 order by position, id', [id]),
    query('select id, text from hostel_rules where hostel_id = $1 order by position, id', [id]),
    query('select id, beds, slot, use, url from hostel_photos where hostel_id = $1 order by position, id', [id]),
    query(
      `select id, room_id, bed, name, phone, fee, sent_to, joined, rules_at, coming_back, created_at from hostel_students where hostel_id = $1 order by name, id`,
      [id],
    ),
    query('select id, student_id, amount, how, by_name, created_at from hostel_payments where hostel_id = $1 order by created_at desc, id desc', [id]),
    query(
      `select n.id, n.text, n.to_block, n.sms, n.created_at, (select count(*)::int from hostel_notice_seen s where s.notice_id = n.id) as seen
         from hostel_notices n where n.hostel_id = $1 order by n.created_at desc, n.id desc`,
      [id],
    ),
    // everyone who runs the hostel; the manager sees the porters, everyone sees themself
    query(
      `select u.id, u.name, u.phone, u.photo_url, s.role, s.joined_at, s.can_fees, s.can_totals, s.can_notices, s.can_add, s.can_rooms
         from hostel_staff s join users u on u.id = s.user_id where s.hostel_id = $1 order by s.created_at, u.id`,
      [id],
    ),
    // visitors still inside, and the last 50 who left
    query(
      `(select id, name, visiting, in_at, out_at from hostel_visitors where hostel_id = $1 and out_at is null)
       union all (select id, name, visiting, in_at, out_at from hostel_visitors where hostel_id = $1 and out_at is not null order by out_at desc limit 50)
       order by in_at desc`,
      [id],
    ),
    isMgr ? query('select id, text, created_at from hostel_changes where hostel_id = $1 order by created_at desc limit 5', [id]) : { rows: [] },
  ]);
  const x = h[0];
  const beds = rooms.reduce((a, r) => a + r.beds, 0);
  const list = students.map((s) => {
    const mine = pays.filter((p) => p.student_id === s.id);
    return { ...s, fee: num(s.fee), paid: mine.reduce((a, p) => a + num(p.amount), 0), pays: mine.slice(0, 5).map((p) => ({ ...p, amount: num(p.amount) })) };
  });
  const payout = x.payout_kind ? { kind: x.payout_kind, network: x.payout_network, bank: x.payout_bank, number: x.payout_number } : null;
  return {
    id: x.id,
    code: x.code,
    name: x.name,
    campus: x.campus,
    lat: x.lat,
    lng: x.lng,
    gps: x.gps,
    color: x.color,
    grad: x.grad,
    logo_url: x.logo_url,
    plan: x.plan,
    pay_parts: x.pay_parts,
    semester: x.semester,
    trial: x.trial,
    join_bulk_at: x.join_bulk_at,
    join_bulk_n: x.join_bulk_n,
    role,
    can: req.can,
    me: staffRow(staff.find((u) => String(u.id) === String(req.user.id))),
    manager: (staff.find((u) => u.role === 'manager') || {}).name || '',
    staff: isMgr ? staff.filter((u) => u.role === 'porter').map(staffRow) : [],
    staff_n: staff.filter((u) => u.role === 'porter').length,
    visitors,
    changes,
    rooms: rooms.map((r) => ({ ...r, fee: num(r.fee) })),
    rules,
    photos,
    students: list,
    notices,
    payout,
    sms: smsOf(x, beds),
  };
}

// one staff member as the dashboard shows them, with their duties
const staffRow = (u) =>
  u && {
    id: u.id,
    name: u.name,
    phone: u.phone,
    photo_url: u.photo_url,
    role: u.role,
    joined: !!u.joined_at,
    duties: { fees: u.can_fees, totals: u.can_totals, notices: u.can_notices, add: u.can_add, rooms: u.can_rooms },
  };

// GET /api/hostels/:id: everything the dashboard shows; a porter's first visit marks their invite as accepted
router.get('/:id', requireUser(), idOk, staffOnly, async (req, res) => {
  if (!req.joined) await query('update hostel_staff set joined_at = now() where hostel_id = $1 and user_id = $2', [req.params.id, req.user.id]);
  res.json({ hostel: await load(req.params.id, req) });
});

// the hostel row and its bed count, for SMS sums
const hostelRow = async (id) => {
  const { rows } = await query(
    'select h.*, (select coalesce(sum(beds), 0)::int from hostel_rooms r where r.hostel_id = h.id) as beds from hostels h where h.id = $1',
    [id],
  );
  return rows[0];
};
const managerOnly = (what) => (req, res, next) => (req.staff === 'manager' ? next() : res.status(403).json({ error: 'Only the manager can ' + what + '.' }));
const who = (req) => req.user.name + ' (' + req.staff + ')';
const nameOk = (n) => n.split(' ').length >= 2 && n.length >= 5;
// someone at this hostel (staff or student) already uses this number
const phoneTaken = async (id, phone, exceptStudent = 0) => {
  const { rows } = await query(
    `select 1 from hostel_students where hostel_id = $1 and phone = $2 and id <> $3
     union all select 1 from hostel_staff s join users u on u.id = s.user_id where s.hostel_id = $1 and u.phone = $2 limit 1`,
    [id, phone, exceptStudent],
  );
  return rows.length > 0;
};
const joinText = (h, s, roomName) =>
  `AGENTX: ${s.name.split(' ')[0]}, you have bed ${s.bed} in room ${roomName} at ${h.name}. Join with the hostel code ${h.code} on agentx.app.`;
const roomName = async (roomId) => (await query('select name from hostel_rooms where id = $1', [roomId])).rows[0]?.name || '';

// POST /api/hostels/:id/students: add a student to a free bed, and send the join SMS if asked
router.post('/:id/students', requireUser(), idOk, staffOnly, allow('add'), async (req, res) => {
  const id = req.params.id;
  const name = clean(req.body.name, 60);
  const phone = cleanPhone(req.body.phone);
  if (!name) return res.status(400).json({ error: "Enter the student's full name" });
  if (!phone) return res.status(400).json({ error: 'Enter a 10-digit phone number starting with 0' });
  if (await phoneTaken(id, phone)) return res.status(409).json({ error: 'This number is already in the hostel' });
  const { rows: room } = await query('select id, name, beds, fee from hostel_rooms where hostel_id = $1 and id::text = $2', [id, String(req.body.roomId)]);
  const bed = Number(req.body.bed);
  if (!room.length || !Number.isInteger(bed) || bed < 1 || bed > room[0].beds) return res.status(400).json({ error: 'Pick a free bed' });
  const invite = req.body.invite !== false;
  try {
    await query('insert into hostel_students (hostel_id, room_id, bed, name, phone, fee, sent_to) values ($1, $2, $3, $4, $5, $6, $7)', [
      id,
      room[0].id,
      bed,
      name,
      phone,
      room[0].fee,
      invite ? phone : '',
    ]);
  } catch (e) {
    if (e.code === '23505') return res.status(409).json({ error: 'That bed was just taken. Pick another free bed.' });
    throw e;
  }
  if (invite) await sendSms(phone, joinText(await hostelRow(id), { name, bed }, room[0].name));
  res.status(201).json({ hostel: await load(id, req) });
});

// the student this request is about, or a 404
const studentOf = async (req, res) => {
  const { rows } = await query('select * from hostel_students where hostel_id = $1 and id::text = $2', [req.params.id, req.params.sid]);
  if (!rows.length) res.status(404).json({ error: 'Student not found' });
  return rows[0];
};

// PATCH /api/hostels/:id/students/:sid: change the name or number
router.patch('/:id/students/:sid', requireUser(), idOk, staffOnly, async (req, res) => {
  const s = await studentOf(req, res);
  if (!s) return;
  const name = clean(req.body.name, 60);
  const phone = cleanPhone(req.body.phone);
  if (!nameOk(name)) return res.status(400).json({ error: 'Type their first and last name' });
  if (!phone) return res.status(400).json({ error: 'Enter a 10-digit phone number starting with 0' });
  if (await phoneTaken(req.params.id, phone, s.id)) return res.status(409).json({ error: 'Someone else at this hostel uses this number' });
  // a join SMS already sent still works with the new number
  const sentTo = phone !== s.phone && s.sent_to !== '' ? phone : s.sent_to;
  await query('update hostel_students set name = $2, phone = $3, sent_to = $4 where id = $1', [s.id, name, phone, sentTo]);
  res.json({ hostel: await load(req.params.id, req) });
});

// DELETE /api/hostels/:id/students/:sid: remove from the hostel; the bed is free again
router.delete('/:id/students/:sid', requireUser(), idOk, staffOnly, managerOnly('remove students'), async (req, res) => {
  const s = await studentOf(req, res);
  if (!s) return;
  await query('delete from hostel_students where id = $1', [s.id]);
  res.json({ hostel: await load(req.params.id, req) });
});

// POST /api/hostels/:id/students/:sid/join-sms: send one student the join SMS (once per number)
router.post('/:id/students/:sid/join-sms', requireUser(), idOk, staffOnly, async (req, res) => {
  const s = await studentOf(req, res);
  if (!s) return;
  if (s.joined || s.sent_to === s.phone) return res.status(409).json({ error: 'They already have the join SMS.' });
  await query('update hostel_students set sent_to = phone where id = $1', [s.id]);
  await sendSms(s.phone, joinText(await hostelRow(req.params.id), s, await roomName(s.room_id)));
  res.json({ hostel: await load(req.params.id, req) });
});

// POST /api/hostels/:id/join-sms: the join SMS to every student who hasn't had it; goes once
router.post('/:id/join-sms', requireUser(), idOk, staffOnly, async (req, res) => {
  const h = await hostelRow(req.params.id);
  if (h.join_bulk_at) return res.status(409).json({ error: "The join SMS to everyone was already sent. Send it from a student's card." });
  const { rows } = await query(
    `update hostel_students s set sent_to = phone from hostel_rooms r
      where s.hostel_id = $1 and r.id = s.room_id and not s.joined and s.sent_to = '' returning s.name, s.phone, s.bed, r.name as room`,
    [h.id],
  );
  if (!rows.length) return res.status(400).json({ error: 'Everyone has had the join SMS.' });
  await query('update hostels set join_bulk_at = now(), join_bulk_n = $2 where id = $1', [h.id, rows.length]);
  for (const s of rows) await sendSms(s.phone, joinText(h, s, s.room));
  res.json({ hostel: await load(h.id, req), sent: rows.length });
});

const HOW = { cash: 'cash', bank: 'bank deposit', momo: 'MoMo to the hostel' };

// POST /api/hostels/:id/students/:sid/payments: record a payment made outside the app; the student gets a receipt
router.post('/:id/students/:sid/payments', requireUser(), idOk, staffOnly, allow('fees'), async (req, res) => {
  const s = await studentOf(req, res);
  if (!s) return;
  const amount = Math.round(Number(req.body.amount) * 100) / 100;
  if (!(amount > 0) || amount > 1000000) return res.status(400).json({ error: 'Enter the amount paid' });
  const how = HOW[req.body.how] ? req.body.how : 'cash';
  await query('insert into hostel_payments (hostel_id, student_id, amount, how, by_name) values ($1, $2, $3, $4, $5)', [
    req.params.id,
    s.id,
    amount,
    how,
    who(req),
  ]);
  const h = await hostelRow(req.params.id);
  const { rows: t } = await query('select coalesce(sum(amount), 0) as paid from hostel_payments where student_id = $1', [s.id]);
  await sendSms(
    s.phone,
    `AGENTX: ${h.name} received GH₵${amount.toLocaleString('en-GB')} (${HOW[how]}). You have paid GH₵${num(t[0].paid).toLocaleString('en-GB')} of GH₵${num(s.fee).toLocaleString('en-GB')}.`,
  );
  res.status(201).json({ hostel: await load(req.params.id, req) });
});

// POST /api/hostels/:id/remind: fee reminder to one student (sid) or everyone who owes; by SMS while there are enough
router.post('/:id/remind', requireUser(), idOk, staffOnly, allow('fees'), async (req, res) => {
  const h = await hostelRow(req.params.id);
  const { rows } = await query(
    `select s.id, s.name, s.phone, s.fee - coalesce((select sum(amount) from hostel_payments p where p.student_id = s.id), 0) as owed
       from hostel_students s where s.hostel_id = $1 ${req.body.sid ? 'and s.id::text = $2' : ''}`,
    req.body.sid ? [h.id, String(req.body.sid)] : [h.id],
  );
  const owing = rows.filter((s) => num(s.owed) > 0);
  if (!owing.length) return res.status(400).json({ error: 'Nobody owes fees.' });
  const sms = smsOf(h, h.beds);
  const bySms = sms.left >= owing.length;
  if (bySms) {
    await takeSms(pool, h.id, sms, owing.length);
    for (const s of owing)
      await sendSms(s.phone, `AGENTX: ${s.name.split(' ')[0]}, you still owe GH₵${num(s.owed).toLocaleString('en-GB')} for your bed at ${h.name}.`);
  }
  // in the app only: students see it once they have the app
  res.json({ hostel: await load(h.id, req), sms: bySms, n: owing.length, left: bySms ? sms.left - owing.length : sms.left });
});

// POST /api/hostels/:id/notices: a notice to everyone or one block, in the app or also by SMS
router.post('/:id/notices', requireUser(), idOk, staffOnly, allow('notices'), async (req, res) => {
  const h = await hostelRow(req.params.id);
  const text = String(req.body.text || '')
    .trim()
    .slice(0, 1000);
  if (!text) return res.status(400).json({ error: 'Write the notice first' });
  const to = req.body.to === 'all' || !req.body.to ? 'all' : String(req.body.to).slice(0, 2);
  const { rows: list } = await query(
    `select s.phone from hostel_students s join hostel_rooms r on r.id = s.room_id where s.hostel_id = $1 ${to === 'all' ? '' : 'and r.block = $2'}`,
    to === 'all' ? [h.id] : [h.id, to],
  );
  const bySms = req.body.sms === true;
  const sms = smsOf(h, h.beds);
  if (bySms && sms.left < list.length)
    return res.status(400).json({ error: 'Not enough SMS. You need ' + list.length + ' and have ' + sms.left + '. Buy more SMS or send in the app.' });
  await query('insert into hostel_notices (hostel_id, text, to_block, sms) values ($1, $2, $3, $4)', [h.id, text, to, bySms]);
  if (bySms) {
    await takeSms(pool, h.id, sms, list.length);
    for (const s of list) await sendSms(s.phone, `${h.name}: ${text}`);
  }
  res.status(201).json({ hostel: await load(h.id, req), n: list.length, left: bySms ? sms.left - list.length : sms.left });
});

// PUT /api/hostels/:id/parts: pay in full, 2 or 3 parts
router.put('/:id/parts', requireUser(), idOk, staffOnly, managerOnly('change how students pay'), async (req, res) => {
  const parts = Number(req.body.parts);
  if (![1, 2, 3].includes(parts)) return res.status(400).json({ error: 'Pick how students pay' });
  await query('update hostels set pay_parts = $2 where id = $1', [req.params.id, parts]);
  res.json({ hostel: await load(req.params.id, req) });
});

// PUT /api/hostels/:id/payout: the MoMo number or bank account fees paid in the app go to
router.put('/:id/payout', requireUser(), idOk, staffOnly, managerOnly('change where fees are paid to'), async (req, res) => {
  const p = readPayout(req.body);
  if (p.error) return res.status(400).json({ error: p.error });
  await query('update hostels set payout_kind = $2, payout_network = $3, payout_bank = $4, payout_number = $5 where id = $1', [
    req.params.id,
    p.kind,
    p.network,
    p.bank,
    p.number,
  ]);
  res.json({ hostel: await load(req.params.id, req) });
});

// POST /api/hostels/:id/rules: add a rule; every student must accept the rules again
router.post('/:id/rules', requireUser(), idOk, staffOnly, managerOnly('change the house rules'), async (req, res) => {
  const text = clean(req.body.text, 200);
  if (!text) return res.status(400).json({ error: 'Type the rule first' });
  const { rows } = await query('select count(*)::int as n, coalesce(max(position), -1) as top from hostel_rules where hostel_id = $1', [req.params.id]);
  if (rows[0].n >= 30) return res.status(400).json({ error: 'You can have up to 30 rules.' });
  await query('insert into hostel_rules (hostel_id, text, position) values ($1, $2, $3)', [req.params.id, text, rows[0].top + 1]);
  await query('update hostel_students set rules_at = null where hostel_id = $1', [req.params.id]);
  res.status(201).json({ hostel: await load(req.params.id, req) });
});

// DELETE /api/hostels/:id/rules/:rid: remove a rule (at least one stays)
router.delete('/:id/rules/:rid', requireUser(), idOk, staffOnly, managerOnly('change the house rules'), async (req, res) => {
  const { rows } = await query('select count(*)::int as n from hostel_rules where hostel_id = $1', [req.params.id]);
  if (rows[0].n <= 1) return res.status(400).json({ error: 'Keep at least one house rule' });
  await query('delete from hostel_rules where hostel_id = $1 and id::text = $2', [req.params.id, req.params.rid]);
  res.json({ hostel: await load(req.params.id, req) });
});

// POST /api/hostels/:id/rules/remind: remind students who haven't accepted the rules
router.post('/:id/rules/remind', requireUser(), idOk, staffOnly, async (req, res) => {
  const h = await hostelRow(req.params.id);
  const { rows } = await query('select phone, name from hostel_students where hostel_id = $1 and rules_at is null', [h.id]);
  if (!rows.length) return res.status(400).json({ error: 'Everyone has accepted the rules.' });
  for (const s of rows) await sendSms(s.phone, `AGENTX: ${s.name.split(' ')[0]}, please read and accept the house rules for ${h.name} in the app.`);
  res.json({ n: rows.length });
});

// PUT /api/hostels/:id/media: the logo and pictures (set-up steps, or the Photos tab; porters can change pictures too)
router.put('/:id/media', requireUser(), idOk, staffOnly, async (req, res) => {
  if ('logo' in req.body && req.staff !== 'manager') return res.status(403).json({ error: 'Only the manager can change the logo.' });
  const url = (u) => (typeof u === 'string' && /^\/uploads\/[\w.-]+$/.test(u) ? u : null);
  const list = (Array.isArray(req.body.photos) ? req.body.photos : []).slice(0, 60).filter((p) => ['hostel', 'bed', 'kitchen', 'bath'].includes(p?.slot));
  const db = await pool.connect();
  try {
    await db.query('begin');
    if ('logo' in req.body) await db.query('update hostels set logo_url = $2 where id = $1', [req.params.id, url(req.body.logo)]);
    await db.query('delete from hostel_photos where hostel_id = $1', [req.params.id]);
    for (const [i, p] of list.entries()) {
      const beds = p.slot === 'hostel' ? null : Number(p.beds) >= 1 && Number(p.beds) <= 8 ? Number(p.beds) : null;
      if (p.slot !== 'hostel' && !beds) continue;
      const use = ['kitchen', 'bath'].includes(p.slot) && ['own', 'shared', 'none'].includes(p.use) ? p.use : null;
      if (!url(p.url) && !use) continue;
      await db.query('insert into hostel_photos (hostel_id, beds, slot, use, url, position) values ($1, $2, $3, $4, $5, $6)', [
        req.params.id,
        beds,
        p.slot,
        use,
        url(p.url),
        i,
      ]);
    }
    await db.query('commit');
    res.json({ ok: true, hostel: await load(req.params.id, req) });
  } catch (e) {
    await db.query('rollback');
    throw e;
  } finally {
    db.release();
  }
});

// PATCH /api/hostels/:id/rooms/:roomId: rename a room (A101 to A-101)
router.patch('/:id/rooms/:roomId', requireUser(), idOk, staffOnly, allow('rooms'), async (req, res) => {
  const name = clean(req.body.name, 12).toUpperCase();
  if (!name) return res.status(400).json({ error: 'Enter the room name' });
  const { rows: same } = await query(
    `select 1 from hostel_rooms where hostel_id = $1 and regexp_replace(upper(name), '[[:space:]-]', '', 'g') = regexp_replace($2, '[[:space:]-]', '', 'g') and id::text <> $3`,
    [req.params.id, name, req.params.roomId],
  );
  if (same.length) return res.status(409).json({ error: 'Another room is already called ' + name });
  const { rows } = await query('update hostel_rooms set name = $3 where hostel_id = $1 and id::text = $2 returning id, name', [
    req.params.id,
    req.params.roomId,
    name,
  ]);
  if (!rows.length) return res.status(404).json({ error: 'Room not found' });
  res.json({ room: rows[0] });
});

// ---------- staff and visitors ----------

const first = (n) => String(n || '').split(' ')[0];
const DUTY_COL = { fees: 'can_fees', totals: 'can_totals', notices: 'can_notices', add: 'can_add', rooms: 'can_rooms' };
// the porter this request is about, or a 404
const porterOf = async (req, res) => {
  const { rows } = await query(
    `select u.id, u.name, u.phone, u.role as account, s.joined_at from hostel_staff s join users u on u.id = s.user_id
      where s.hostel_id = $1 and s.role = 'porter' and u.id::text = $2`,
    [req.params.id, req.params.uid],
  );
  if (!rows.length) res.status(404).json({ error: 'Porter not found' });
  return rows[0];
};

// POST /api/hostels/:id/staff: invite a porter by SMS; they sign in with Manage my hostel
router.post('/:id/staff', requireUser(), idOk, staffOnly, managerOnly('invite staff'), async (req, res) => {
  const name = clean(req.body.name, 60);
  const phone = cleanPhone(req.body.phone);
  if (!name) return res.status(400).json({ error: 'Enter their full name' });
  if (!phone) return res.status(400).json({ error: 'Enter a 10-digit phone number starting with 0' });
  if (await phoneTaken(req.params.id, phone)) return res.status(409).json({ error: 'This number is already in the hostel' });
  // their AGENTX account: the one they have, or a new one they sign in to with this number
  let { rows } = await query('select id from users where phone = $1', [phone]);
  if (!rows.length) ({ rows } = await query("insert into users (phone, name, role) values ($1, $2, 'hostel') returning id", [phone, name]));
  await query("insert into hostel_staff (hostel_id, user_id, role) values ($1, $2, 'porter') on conflict do nothing", [req.params.id, rows[0].id]);
  const h = await hostelRow(req.params.id);
  await sendSms(
    phone,
    `AGENTX: ${first(req.user.name)} added you as a porter at ${h.name}. Open agentx.app, tap Hostels, then Manage my hostel and sign in with this number.`,
  );
  res.status(201).json({ hostel: await load(req.params.id, req) });
});

// PATCH /api/hostels/:id/staff/:uid: turn one of a porter's duties on or off
router.patch('/:id/staff/:uid', requireUser(), idOk, staffOnly, managerOnly("change a porter's duties"), async (req, res) => {
  const p = await porterOf(req, res);
  if (!p) return;
  const col = DUTY_COL[req.body.duty];
  if (!col) return res.status(400).json({ error: 'Pick a duty' });
  await query(`update hostel_staff set ${col} = $3 where hostel_id = $1 and user_id = $2`, [req.params.id, p.id, req.body.on === true]);
  res.json({ hostel: await load(req.params.id, req) });
});

// DELETE /api/hostels/:id/staff/:uid: take a porter's access away; an account made only for this invite and never used goes too
router.delete('/:id/staff/:uid', requireUser(), idOk, staffOnly, managerOnly('remove staff'), async (req, res) => {
  const p = await porterOf(req, res);
  if (!p) return;
  await query('delete from hostel_staff where hostel_id = $1 and user_id = $2', [req.params.id, p.id]);
  if (!p.joined_at && p.account === 'hostel')
    await query(
      `delete from users u where u.id = $1 and not exists (select 1 from hostel_staff s where s.user_id = u.id)
          and not exists (select 1 from sessions x where x.user_id = u.id)`,
      [p.id],
    );
  res.json({ hostel: await load(req.params.id, req) });
});

// POST /api/hostels/:id/visitors: sign a visitor in at the gate
router.post('/:id/visitors', requireUser(), idOk, staffOnly, async (req, res) => {
  const name = clean(req.body.name, 60);
  const visiting = clean(req.body.visiting, 60);
  if (!name || !visiting) return res.status(400).json({ error: 'Enter the visitor and who they are visiting' });
  await query('insert into hostel_visitors (hostel_id, name, visiting, by_user) values ($1, $2, $3, $4)', [req.params.id, name, visiting, req.user.id]);
  res.status(201).json({ hostel: await load(req.params.id, req) });
});

// POST /api/hostels/:id/visitors/:vid/out: the visitor left
router.post('/:id/visitors/:vid/out', requireUser(), idOk, staffOnly, async (req, res) => {
  const { rowCount } = await query('update hostel_visitors set out_at = now() where hostel_id = $1 and id::text = $2 and out_at is null', [
    req.params.id,
    req.params.vid,
  ]);
  if (!rowCount) return res.status(404).json({ error: 'That visitor has already left' });
  res.json({ hostel: await load(req.params.id, req) });
});

// ---------- my profile ----------

// "Grace Test (manager) changed their name to ..." for the manager's list
const logChange = (id, text) => query('insert into hostel_changes (hostel_id, text) values ($1, $2)', [id, text]);
const roleWord = (req) => (req.staff === 'manager' ? 'manager' : 'porter');

// PUT /api/hostels/:id/me: my name, and my photo (an uploaded photo's id, or null to remove it)
router.put('/:id/me', requireUser(), idOk, staffOnly, async (req, res) => {
  const sets = {};
  if (req.body.name !== undefined) {
    const name = clean(req.body.name, 60);
    if (!nameOk(name)) return res.status(400).json({ error: 'Type your first and last name' });
    if (name !== req.user.name) sets.name = name;
  }
  if (req.body.photo === null) sets.photo_url = null;
  else if (req.body.photo !== undefined) {
    const { rows } = await query("select url from uploads where id::text = $1 and user_id = $2 and kind = 'photo'", [String(req.body.photo), req.user.id]);
    if (!rows.length) return res.status(400).json({ error: 'The photo did not upload. Add it again.' });
    sets.photo_url = rows[0].url;
  }
  const keys = Object.keys(sets);
  if (keys.length)
    await query(`update users set ${keys.map((k, i) => k + ' = $' + (i + 2)).join(', ')} where id = $1`, [req.user.id, ...keys.map((k) => sets[k])]);
  if (sets.name) await logChange(req.params.id, `${req.user.name} (${roleWord(req)}) changed their name to ${sets.name}`);
  req.user = { ...req.user, ...sets };
  res.json({ hostel: await load(req.params.id, req) });
});

// is this new number free, at this hostel and on AGENTX?
const newPhoneProblem = async (req, phone) => {
  if (!phone) return 'Type a 10-digit phone number, like 024 123 4567';
  if (phone === req.user.phone) return 'That is already your number';
  if (await phoneTaken(req.params.id, phone)) return 'Someone at this hostel already uses that number';
  if ((await query('select 1 from users where phone = $1', [phone])).rows.length) return 'Another AGENTX account uses this number';
  return '';
};

// POST /api/hostels/:id/me/phone/code: send a code to my new number
router.post('/:id/me/phone/code', requireUser(), idOk, staffOnly, async (req, res) => {
  const phone = cleanPhone(req.body.phone);
  const bad = await newPhoneProblem(req, phone);
  if (bad) return res.status(400).json({ error: bad });
  const out = await sendCode(phone, 'phone');
  if (out.error) return res.status(out.status).json({ error: out.error });
  res.json(out);
});

// POST /api/hostels/:id/me/phone: check the code, then sign in with the new number from now on (name can change in the same go)
router.post('/:id/me/phone', requireUser(), idOk, staffOnly, async (req, res) => {
  const phone = cleanPhone(req.body.phone);
  const name = req.body.name === undefined ? req.user.name : clean(req.body.name, 60);
  if (!nameOk(name)) return res.status(400).json({ error: 'Type your first and last name' });
  const bad = await newPhoneProblem(req, phone);
  if (bad) return res.status(400).json({ error: bad });
  const wrong = await checkCode(phone, 'phone', String(req.body.code || '').trim());
  if (wrong) return res.status(400).json({ error: wrong });
  const { rowCount } = await query('update users set phone = $2, name = $3 where id = $1 and not exists (select 1 from users where phone = $2)', [
    req.user.id,
    phone,
    name,
  ]);
  if (!rowCount) return res.status(409).json({ error: 'Another AGENTX account uses this number' });
  const what = [name !== req.user.name ? 'name to ' + name : '', 'phone number to ' + phone.replace(/^(\d{3})(\d{3})(\d{4})$/, '$1 $2 $3')]
    .filter(Boolean)
    .join(' and ');
  await logChange(req.params.id, `${req.user.name} (${roleWord(req)}) changed their ${what}`);
  req.user = { ...req.user, phone, name };
  res.json({ hostel: await load(req.params.id, req) });
});

export default router;

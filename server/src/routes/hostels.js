import { Router } from 'express';
import { pool, query } from '../db.js';
import { cleanPhone } from '../lib/phone.js';
import { sendCode, checkCode } from '../lib/codes.js';
import { currentUser, requireUser, startSession } from '../lib/session.js';

const router = Router();

// room names use the floor's letter: Ground G1, First F1 ...; with more than one block the block letter goes first (AG1, BF2)
const FLOOR_CODE = ['G', 'F', 'S', 'T', 'FO', 'FI', 'SI', 'SE', 'E', 'N'];
const SEMESTER = '2026/27 · Semester 1';
const COLOR = /^#[0-9a-f]{6}$/i;
const GRAD = /^linear-gradient\(135deg, #[0-9a-f]{6}, #[0-9a-f]{6}\)$/i;
const GPS = /^[A-Z]{2}-\d{3,4}-\d{4}$/;
const clean = (s, max) => String(s || '').trim().replace(/\s+/g, ' ').slice(0, max);

// is this number already an AGENTX account? Picks the kind of code to send.
const purposeFor = async (phone) => ((await query('select 1 from users where phone = $1', [phone])).rows.length ? 'signin' : 'signup');

// POST /api/hostels/code: send a code. for 'signin' the number must run a hostel; for 'list' any number works
router.post('/code', async (req, res) => {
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
        const rooms = Number(g.rooms), beds = Number(g.beds);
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
  if (!Number.isFinite(Number(b.lat)) || !Number.isFinite(Number(b.lng)) || b.lat === null || b.lng === null) return 'Stand at the hostel and tap Use my current location';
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
  (name.toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 10).replace(/-$/, '') || 'HOSTEL') + '-' + String(1000 + Math.floor(Math.random() * 9000));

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
        [makeCode(clean(b.name, 60)), clean(b.name, 60), clean(b.campus, 120), Number(b.lat), Number(b.lng), b.gps, b.color, b.grad || '', b.plan, Number(b.parts), SEMESTER, clean(b.mk, 12).toUpperCase() || null, userId],
      );
      hostel = rows[0];
    }
    await db.query("insert into hostel_staff (hostel_id, user_id, role) values ($1, $2, 'manager')", [hostel.id, userId]);
    for (const [i, r] of rooms.entries())
      await db.query('insert into hostel_rooms (hostel_id, block, floor, name, beds, fee, position) values ($1, $2, $3, $4, $5, $6, $7)', [hostel.id, r.block, r.floor, r.name, r.beds, r.fee, i]);
    const rules = b.rules.map((t) => clean(t, 200)).filter(Boolean).slice(0, 30);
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

// only people who run the hostel get past this; puts their role on req.staff
const staffOnly = async (req, res, next) => {
  const { rows } = await query('select role from hostel_staff where hostel_id = $1 and user_id = $2', [req.params.id, req.user.id]);
  if (!rows.length) return res.status(404).json({ error: 'Hostel not found' });
  req.staff = rows[0].role;
  next();
};
const idOk = (req, res, next) => (/^\d+$/.test(req.params.id) ? next() : res.status(404).json({ error: 'Hostel not found' }));

// GET /api/hostels/:id: everything the dashboard shows
router.get('/:id', requireUser(), idOk, staffOnly, async (req, res) => {
  const id = req.params.id;
  const [{ rows: h }, { rows: rooms }, { rows: rules }, { rows: photos }] = await Promise.all([
    query('select id, code, name, campus, lat, lng, gps, color, grad, logo_url, plan, pay_parts, semester, trial from hostels where id = $1', [id]),
    query('select id, block, floor, name, beds, fee from hostel_rooms where hostel_id = $1 order by position, id', [id]),
    query('select id, text from hostel_rules where hostel_id = $1 order by position, id', [id]),
    query('select id, beds, slot, use, url from hostel_photos where hostel_id = $1 order by position, id', [id]),
  ]);
  res.json({ hostel: { ...h[0], role: req.staff, rooms, rules, photos } });
});

// PUT /api/hostels/:id/media: the logo and pictures from the set-up steps (uploaded once the account exists)
router.put('/:id/media', requireUser(), idOk, staffOnly, async (req, res) => {
  if (req.staff !== 'manager') return res.status(403).json({ error: 'Only the manager can change the pictures.' });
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
      await db.query('insert into hostel_photos (hostel_id, beds, slot, use, url, position) values ($1, $2, $3, $4, $5, $6)', [req.params.id, beds, p.slot, use, url(p.url), i]);
    }
    await db.query('commit');
    res.json({ ok: true });
  } catch (e) {
    await db.query('rollback');
    throw e;
  } finally {
    db.release();
  }
});

// PATCH /api/hostels/:id/rooms/:roomId: rename a room (A101 to A-101)
router.patch('/:id/rooms/:roomId', requireUser(), idOk, staffOnly, async (req, res) => {
  if (req.staff !== 'manager') return res.status(403).json({ error: 'Only the manager can rename rooms.' });
  const name = clean(req.body.name, 12).toUpperCase();
  if (!name) return res.status(400).json({ error: 'Enter the room name' });
  const { rows: same } = await query(
    `select 1 from hostel_rooms where hostel_id = $1 and regexp_replace(upper(name), '[[:space:]-]', '', 'g') = regexp_replace($2, '[[:space:]-]', '', 'g') and id::text <> $3`,
    [req.params.id, name, req.params.roomId],
  );
  if (same.length) return res.status(409).json({ error: 'Another room is already called ' + name });
  const { rows } = await query('update hostel_rooms set name = $3 where hostel_id = $1 and id::text = $2 returning id, name', [req.params.id, req.params.roomId, name]);
  if (!rows.length) return res.status(404).json({ error: 'Room not found' });
  res.json({ room: rows[0] });
});

export default router;

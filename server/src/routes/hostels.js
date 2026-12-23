import { Router } from 'express';
import { checkIds } from '../lib/ids.js';
import { pool, query } from '../db.js';
import { fileLink } from './files.js';
import { cleanLogin, cleanPhone, cleanAnyPhone, isGhana, maskTo } from '../lib/phone.js';
import { moveStudentLogin } from '../lib/studentLogins.js';
import { loginOf, userByLogin, codeTarget, codeReply, BAD_LOGIN } from '../lib/login.js';
import { sendCode, checkCode } from '../lib/codes.js';
import { NEED_HOSTELS, currentUser, keepOf, onSide, requireUser, startSession } from '../lib/session.js';
import { sendSms } from '../lib/sms.js';
import { sendEmail } from '../lib/email.js';
import { dropPushOf, fromHostel, pushHostelStaff, sendPush } from '../lib/push.js';
import { readPayout } from '../lib/payout.js';
import { badPayoutCode, payoutNotice, samePayout, sendPayoutCode } from '../lib/payoutCode.js';
import { startPayment, momoOf, paymentsOn, SMS_PRICE } from '../lib/payments.js';
import { cardOf, dropCard, renewHostel, setRenew, startCard } from '../lib/cards.js';
import { CARD_FEE, HS_NAME, askCard, billFor, coverBill, netBill, semKey, planState } from '../lib/hostelPlan.js';
import { BAD_CODE, marketerFor, networkOf, porterState } from '../lib/marketers.js';
import { APP_URL } from '../lib/rent.js';
import { randomBytes } from 'node:crypto';
import { inGhana } from '../lib/ghana.js';
import { isOurFile } from '../lib/storage.js';
import { ratingCol, reviewsReady, summaryOf } from '../lib/reviews.js';

const router = checkIds(Router());

// room names use the floor's letter: Ground G1, First F1 ...; with more than one block the block letter goes first (AG1, BF2)
const FLOOR_CODE = ['G', 'F', 'S', 'T', 'FO', 'FI', 'SI', 'SE', 'E', 'N'];
// "2026/27 · Semester 1"
const semLabel = (y, n) => y + '/' + String(y + 1).slice(-2) + ' · Semester ' + n;
// the academic year starts in August; June and July already count as the coming year
const yearNow = () => {
  const d = new Date();
  return d.getUTCMonth() >= 5 ? d.getUTCFullYear() : d.getUTCFullYear() - 1;
};
// a date typed as 2026-01-12, or empty
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const dayOk = (s) => ISO.test(s) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;
const today = () => new Date().toISOString().slice(0, 10);
// 7 months on from a day, as 2026-08-12
const plus7m = (s) => {
  const d = new Date(s + 'T00:00:00Z');
  d.setUTCMonth(d.getUTCMonth() + 7);
  return d.toISOString().slice(0, 10);
};
// what's wrong with a semester: year near now, Semester 1 or 2, then its dates
function semProblem(b) {
  const y = Number(b.sem_year);
  if (!Number.isInteger(y) || Math.abs(y - yearNow()) > 1) return 'Pick the academic year you are in now';
  if (![1, 2].includes(Number(b.sem_no))) return 'Pick Semester 1 or Semester 2';
  return datesProblem(b);
}
// optional dates: the end after the start, ahead of today and at most 7 months on
function datesProblem(b) {
  const st = String(b.sem_start || '');
  const en = String(b.sem_end || '');
  if (st && !dayOk(st)) return 'Check the date the semester started';
  if (en && !dayOk(en)) return 'Check the date the semester ends';
  if (st && en && en <= st) return 'The semester must end after it starts';
  if (en && en <= today()) return 'The semester end date must be in the future';
  if (en && en > plus7m(st || today())) return 'A semester can be at most 7 months long. Check the end date.';
  return '';
}
const COLOR = /^#[0-9a-f]{6}$/i;
const GRAD = /^linear-gradient\(135deg(, #[0-9a-f]{6}){2,4}\)$/i; // 2 colours, or a moving one that loops back (a, b, c, a)
const GPS = /^[A-Z]{2}-\d{3,4}-\d{4}$/;
const clean = (s, max) =>
  String(s || '')
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, max);

// is this number or email already an AGENTX account? Picks the kind of code to send.
const purposeFor = async (l) => ((await userByLogin(l)) ? 'signin' : 'signup');
// a hostel's owner, for the approval link: a Ghana number (SMS) or an email. An SMS can't reach a number abroad,
// so an owner outside Ghana gives an email. It is kept in hostels.owner_phone either way.
const cleanOwner = (s) => {
  const l = cleanLogin(s);
  return l?.email || cleanPhone(l?.phone);
};
const BAD_OWNER = "Enter the owner's Ghana number, or their email if they are outside Ghana";
const BAD_LIST = 'Enter your phone number or email. A Ghana number has 10 digits starting with 0';

// the hostel's page address from its name ("Unity Hostel" → unity-hostel); a number is added if it's taken
const slugBase = (name) =>
  String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'hostel';
const freeSlug = async (db, name) => {
  const base = slugBase(name);
  const { rows } = await db.query("select slug from hostels where slug = $1 or slug like $1 || '-%'", [base]);
  const taken = new Set(rows.map((r) => r.slug));
  let slug = base;
  for (let n = 2; taken.has(slug); n++) slug = base + '-' + n;
  return slug;
};

// POST /api/hostels/code: send a code. for 'signin' the number or email must run a hostel (email first when the account
// has both, like the Homes sign-in); for 'list' any email or phone number works, from Ghana or abroad
router.post('/code', async (req, res) => {
  req.body = req.body || {};
  if (req.body.for === 'signin') {
    const l = loginOf(req.body);
    if (!l) return res.status(400).json({ error: BAD_LOGIN });
    const user = await userByLogin(l);
    const staff = user && (await query('select 1 from hostel_staff where user_id = $1 limit 1', [user.id])).rows.length;
    if (!staff) {
      // an owner whose hostel is waiting for them: with an account they sign in and approve; without one, the link we sent is the way
      const { rows: wait } = await query('select name from hostels where pending and owner_phone = $1 limit 1', [l.email || l.phone]);
      if (!wait.length) return res.status(404).json({ error: 'Hostel not found' });
      if (!user) return res.status(404).json({ error: 'Open the link we sent you to approve ' + wait[0].name + '.' });
    }
    const t = codeTarget(user, l, req.body.via);
    const out = await sendCode(t.to, 'signin');
    if (out.error) return res.status(out.status).json({ error: out.error });
    return res.json(codeReply(out, t));
  }
  const l = cleanLogin(req.body.phone);
  if (!l) return res.status(400).json({ error: BAD_LIST });
  const to = l.email || l.phone;
  const out = await sendCode(to, await purposeFor(l));
  if (out.error) return res.status(out.status).json({ error: out.error });
  res.json({ ...out, to: maskTo(to) });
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
          out.push({
            block: bl,
            floor: f,
            name: (many ? bl : '') + FLOOR_CODE[f] + r,
            beds,
            fee: Number(fees?.[beds]) || 0,
          });
        }
      }
    }
  }
  return out;
}

// what's wrong with a new hostel, in the order the steps ask for it ('' when it's fine)
function problem(b, rooms, signedIn = false) {
  if (!clean(b.name, 60)) return 'Enter the hostel name';
  if (!clean(b.campus, 120)) return 'Pick the school your hostel is near';
  if (!Number.isFinite(Number(b.lat)) || !Number.isFinite(Number(b.lng)) || b.lat === null || b.lng === null)
    return 'Stand at the hostel and tap Use my current location';
  if (!inGhana(Number(b.lat), Number(b.lng))) return 'The pin is not in Ghana. Set the location again at the hostel';
  if (!GPS.test(String(b.gps || ''))) return 'Enter the GPS address like AK-039-5028';
  const staff = b.by === 'staff';
  if (clean(b.mgr, 60).length < 3) return staff ? 'Enter your name' : "Enter the manager's name";
  // signed in here already (with Google, say): the phone number can stay empty
  if (!cleanLogin(b.phone) && !(signedIn && !b.phone)) return BAD_LIST;
  if (staff && clean(b.ownName, 60).length < 3) return "Enter the owner's name";
  const own = staff && cleanOwner(b.ownPhone);
  if (staff && !own) return BAD_OWNER;
  if (staff && [cleanOwner(b.phone), signedIn && signedIn.phone, signedIn && signedIn.email].includes(own)) return "The owner's number or email must be different from yours";
  if (!COLOR.test(String(b.color || '')) || (b.grad && !GRAD.test(String(b.grad)))) return 'Pick a hostel colour';
  if (!rooms || !rooms.length) return 'Add at least one room';
  const noFee = rooms.find((r) => !(r.fee > 0) || r.fee > 100000);
  if (noFee) return 'Enter the fee for ' + (noFee.beds === 1 ? '1 in a room' : noFee.beds + ' in a room');
  if (!Array.isArray(b.rules) || !b.rules.some((t) => clean(t, 200))) return 'Keep at least one house rule';
  if (![1, 2, 3].includes(Number(b.parts))) return 'Pick how students pay';
  if (!staff && !['basic', 'pro'].includes(b.plan)) return 'Pick a plan';
  // the semester they are in now, with dates if they gave them
  const semBad = semProblem(b);
  if (semBad) return semBad;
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

// the owner's approval link: a long random code in the address, good for 14 days
const newToken = () => randomBytes(18).toString('base64url');
const ownerSms = (h, byName) => {
  const text = `AGENTX: ${first(byName)} listed ${h.name} on AGENTX and said you are the owner. Check it and approve it here: ${APP_URL}/hostels/approve/${h.approve_token} (works for 14 days).`;
  return h.owner_phone.includes('@') ? sendEmail(h.owner_phone, `Approve ${h.name} on AGENTX`, text) : sendSms(h.owner_phone, text);
};

// POST /api/hostels: create the hostel. A number or email not signed in on this phone needs its code; a new one gets an account.
router.post('/', async (req, res) => {
  const b = req.body || {};
  const rooms = buildRooms(b.layout, b.fees);
  const me = await currentUser(req);
  const here = me && onSide(me, 'hostels');
  const bad = problem(b, rooms, here && me);
  if (bad) return res.status(400).json({ error: bad });
  const marketerId = await marketerFor(clean(b.mk, 12));
  if (marketerId === false) return res.status(400).json({ error: BAD_CODE });
  if (rooms.length > 1000)
    return res.status(400).json({
      error: 'That is more than 1,000 rooms. Check the numbers of rooms.',
    });
  const l = cleanLogin(b.phone);

  // the account: the one signed in here if it's the same number or email (or none was given), otherwise check the code
  let userId = here && (!l || (l.email ? String(me.email || '').toLowerCase() === l.email : me.phone === l.phone)) ? me.id : null;
  if (!userId) {
    const wrong = await checkCode(l.email || l.phone, await purposeFor(l), String(b.code || '').trim());
    if (wrong) return res.status(400).json({ error: wrong, needCode: true });
    userId = (await userByLogin(l))?.id;
    if (!userId) {
      const { rows } = await query("insert into users (phone, email, name, role, marketer_code) values ($1, $2, $3, 'hostel', $4) returning id", [
        l.phone || null,
        l.email || null,
        clean(b.mgr, 60),
        clean(b.mk, 12).toUpperCase() || null,
      ]);
      userId = rows[0].id;
    }
    await startSession(res, userId, 'hostels', req, keepOf(b));
  }

  // listed by staff: the owner gets an SMS link to approve it
  const byStaff = b.by === 'staff';
  const token = byStaff ? newToken() : null;
  // the semester they are in now; dates left empty use the usual ones
  const semY = Number(b.sem_year);
  const semN = Number(b.sem_no);
  const semAt = [b.sem_start || null, b.sem_end || null];

  // hostel, manager (or the porter who listed it), rooms and rules in one go
  const db = await pool.connect();
  try {
    await db.query('begin');
    let hostel;
    for (let i = 0; !hostel && i < 5; i++) {
      const { rows } = await db.query(
        `insert into hostels (code, name, campus, lat, lng, gps, color, grad, plan, pay_parts, semester, marketer_code, created_by, slug, marketer_id,
                              pending, owner_name, owner_phone, listed_by, approve_token, approve_exp, approve_sent_at)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15,
                 $16, $17, $18, case when $16 then $13::bigint end, $19, case when $16 then now() + interval '14 days' end, case when $16 then now() end)
         on conflict (code) do nothing returning id, name, code`,
        [
          makeCode(clean(b.name, 60)),
          clean(b.name, 60),
          clean(b.campus, 120),
          Number(b.lat),
          Number(b.lng),
          b.gps,
          b.color,
          b.grad || '',
          byStaff ? 'pro' : b.plan,
          Number(b.parts),
          semLabel(semY, semN),
          clean(b.mk, 12).toUpperCase() || null,
          userId,
          await freeSlug(db, clean(b.name, 60)),
          marketerId,
          byStaff,
          byStaff ? clean(b.ownName, 60) : null,
          byStaff ? cleanOwner(b.ownPhone) : null,
          token,
        ],
      );
      hostel = rows[0];
    }
    await db.query('insert into hostel_staff (hostel_id, user_id, role, joined_at) values ($1, $2, $3, now())', [
      hostel.id,
      userId,
      byStaff ? 'porter' : 'manager',
    ]);
    // claimed from a grey pin in Find a hostel: link it so the grey pin stops showing (unless someone claimed it first)
    if (/^\d+$/.test(String(b.place || '')))
      await db.query('update hostels set place_id = $2 where id = $1 and not exists (select 1 from hostels where place_id = $2)', [hostel.id, b.place]);
    placesAt = 0;
    // the first semester; payments go into it
    await db.query(
      `with s as (insert into hostel_semesters (hostel_id, label, year, sem_no, start_on, end_on) values ($1, $2, $3, $4, $5, $6) returning id)
       update hostels set cur_sem = (select id from s), sem_year = $3, sem_no = $4, sem_start = $5, sem_end = $6 where id = $1`,
      [hostel.id, semLabel(semY, semN), semY, semN, ...semAt],
    );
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
    if (byStaff)
      await ownerSms(
        {
          name: hostel.name,
          owner_phone: cleanOwner(b.ownPhone),
          approve_token: token,
        },
        clean(b.mgr, 60),
      );
    res.status(201).json({ hostel, pending: byStaff });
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
// GET /api/hostels/find: every hostel on AGENTX (fees and free beds) and the grey places not on AGENTX yet. No sign-in.
let places = [],
  placesAt = 0;
// a hostel its staff listed shows to students for a week while it waits for the owner; after that it is hidden
// (nothing is deleted) until the owner approves it, so unapproved hostels don't hang on the map
const HIDE_DAYS = 7;
const SHOWN = `(not h.pending or h.created_at > now() - interval '${HIDE_DAYS} days')`;
const hiddenNow = (h) => h.pending && Date.now() - new Date(h.created_at).getTime() > HIDE_DAYS * 864e5;
const NOT_NOW = "This hostel isn't on AGENTX right now. Check back soon.";

router.get('/find', async (req, res) => {
  // the grey places barely change, so they are kept for 5 minutes (a claim clears them)
  if (Date.now() - placesAt > 5 * 60 * 1000) {
    const { rows } = await query(
      `select p.id, p.name, p.lat, p.lng, p.campuses, p.buildings from hostel_places p
       where not exists (select 1 from hostels h where h.place_id = p.id) order by p.name`,
    );
    places = rows.map((p) => [Number(p.id), p.name, p.lat, p.lng, p.campuses, p.buildings.length > 1 ? p.buildings : 0]);
    placesAt = Date.now();
  }
  // hostels with a page and rooms: one row per room size with its lowest fee and the beds still free
  const { rows } = await query(
    `select h.id, h.slug, h.name, h.campus, h.lat, h.lng, h.color, h.grad, h.logo_url,
            coalesce(json_agg(json_build_object('beds', t.beds, 'fee', t.fee, 'free', t.free) order by t.beds), '[]') as types,
            ${await ratingCol('hostel_id', 'h.id')}
       from hostels h
       join (select r.hostel_id, r.beds, min(r.fee) as fee, sum(r.beds - (select count(*) from hostel_students s where s.room_id = r.id and s.left_at is null)) as free
               from hostel_rooms r group by r.hostel_id, r.beds) t on t.hostel_id = h.id
      where h.slug is not null and h.lat is not null and ${SHOWN}
      group by h.id order by h.name`,
  );
  res.json({
    hostels: rows.map((h) => ({
      ...h,
      id: Number(h.id),
      types: h.types.map((t) => ({
        beds: t.beds,
        fee: num(t.fee),
        free: Math.max(0, num(t.free)),
      })),
    })),
    places,
  });
});

router.get('/mine', requireUser(), async (req, res) => {
  // plus hostels staff listed for this number or email, waiting for this owner to approve
  const { rows: approve } = await query('select name, approve_token as token from hostels where pending and owner_phone in ($1, lower($2)) order by created_at', [
    req.user.phone,
    req.user.email,
  ]);
  res.json({ hostels: await mine(req.user.id), approve });
});

// ---------- listed by staff: the owner approves from the SMS link (no sign-in needed) ----------

// the hostel waiting behind an approval link, or an answer saying why not
const byToken = async (req, res) => {
  const { rows } = await query(
    `select h.*, u.name as by_name, coalesce(u.phone, u.email) as by_phone from hostels h left join users u on u.id = h.listed_by
      where h.approve_token = $1 and h.pending`,
    [String(req.params.token || '')],
  );
  const h = rows[0];
  if (!h) res.status(404).json({ error: 'This link was already used or does not exist.' });
  else if (new Date(h.approve_exp) < new Date())
    res.status(410).json({
      error: 'This link has expired. Ask ' + first(h.by_name) + ' to send it again.',
    });
  else return h;
};

// GET /api/hostels/approve/:token: what the owner checks
router.get('/approve/:token', async (req, res) => {
  const h = await byToken(req, res);
  if (!h) return;
  const { rows } = await query('select beds, min(fee) as fee, count(*)::int as rooms from hostel_rooms where hostel_id = $1 group by beds order by beds', [
    h.id,
  ]);
  res.json({
    hostel: {
      name: h.name,
      campus: h.campus,
      gps: h.gps,
      color: h.color,
      grad: h.grad,
      logo_url: h.logo_url,
      owner: h.owner_name,
      by: h.by_name || 'Your staff',
      rooms: rows.reduce((a, r) => a + r.rooms, 0),
      beds: rows.reduce((a, r) => a + r.rooms * r.beds, 0),
      sizes: rows.map((r) => ({ beds: r.beds, fee: num(r.fee) })),
    },
  });
});

// POST /api/hostels/approve/:token: the owner approves; they become the manager (an account is made if the number or email has none)
router.post('/approve/:token', async (req, res) => {
  const h = await byToken(req, res);
  if (!h) return;
  const b = req.body || {};
  const { rows: sizes } = await query('select distinct beds from hostel_rooms where hostel_id = $1 order by beds', [h.id]);
  const fees = b.fees || {};
  const noFee = sizes.find((r) => !(Number(fees[r.beds]) > 0) || Number(fees[r.beds]) > 100000);
  if (noFee)
    return res.status(400).json({
      error: 'Enter the fee for ' + (noFee.beds === 1 ? '1 in a room' : noFee.beds + ' in a room'),
    });
  if (!['basic', 'pro'].includes(b.plan)) return res.status(400).json({ error: 'Pick a plan' });
  if (b.agreed !== true) return res.status(400).json({ error: 'Tick the box to confirm you own or manage this hostel' });
  const po = b.payout ? readPayout(b.payout) : null;
  if (po?.error) return res.status(400).json({ error: po.error });

  const db = await pool.connect();
  try {
    await db.query('begin');
    // claim it first, so the link can only be used once
    const { rowCount } = await db.query('update hostels set pending = false, approve_token = null, approved_at = now(), plan = $2 where id = $1 and pending', [
      h.id,
      b.plan,
    ]);
    if (!rowCount) {
      await db.query('rollback');
      return res.status(404).json({ error: 'This link was already used or does not exist.' });
    }
    const mail = h.owner_phone.includes('@');
    let { rows: u } = await db.query('select id from users where phone = $1 or lower(email) = $1', [h.owner_phone]);
    if (!u.length)
      ({ rows: u } = await db.query("insert into users (phone, email, name, role) values ($1, $2, $3, 'hostel') returning id", [
        mail ? null : h.owner_phone,
        mail ? h.owner_phone : null,
        h.owner_name,
      ]));
    const { rowCount: had } = await db.query("update hostel_staff set role = 'manager' where hostel_id = $1 and user_id = $2", [h.id, u[0].id]);
    if (!had) await db.query("insert into hostel_staff (hostel_id, user_id, role, joined_at) values ($1, $2, 'manager', now())", [h.id, u[0].id]);
    for (const r of sizes) await db.query('update hostel_rooms set fee = $3 where hostel_id = $1 and beds = $2', [h.id, r.beds, Number(fees[r.beds])]);
    if (po)
      await db.query('update hostels set payout_kind = $2, payout_network = $3, payout_bank = $4, payout_number = $5 where id = $1', [
        h.id,
        po.kind,
        po.network,
        po.bank,
        po.number,
      ]);
    await db.query('commit');
  } catch (e) {
    await db.query('rollback');
    throw e;
  } finally {
    db.release();
  }
  if (h.by_phone) await sendSms(h.by_phone, `AGENTX: ${first(h.owner_name)} approved ${h.name}. Students can now request beds. You stay on as its porter.`);
  res.json({ ok: true, name: h.name, porter: first(h.by_name) });
});

// POST /api/hostels/approve/:token/reject: "Not my hostel": it is removed and the person who listed it is told
router.post('/approve/:token/reject', async (req, res) => {
  const h = await byToken(req, res);
  if (!h) return;
  await query('delete from hostels where id = $1 and pending', [h.id]);
  if (h.by_phone)
    await sendSms(h.by_phone, `AGENTX: The person you gave as the owner of ${h.name} said it is not their hostel, so it was removed from AGENTX.`);
  res.json({ ok: true, name: h.name, porter: first(h.by_name) });
});

// only people who run the hostel get past this; puts their role on req.staff and what they may do on req.can
const staffOnly = async (req, res, next) => {
  // only on a phone signed in on Hostels (signed in on Homes only: type the texted code first)
  if (!onSide(req.user, 'hostels')) return res.status(403).json(NEED_HOSTELS);
  const { rows } = await query(
    'select role, joined_at, can_fees, can_totals, can_notices, can_add, can_rooms, can_chat from hostel_staff where hostel_id = $1 and user_id = $2',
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
    chat: all || r.can_chat,
  };
  next();
};
// the manager can always; a porter only when the manager left that duty on
const DUTY_OFF = {
  fees: 'recording payments',
  notices: 'posting notices',
  add: 'adding students',
  rooms: 'editing room names',
};
const allow = (k) => (req, res, next) =>
  req.can[k]
    ? next()
    : res.status(403).json({
        error: 'Your manager has turned off ' + DUTY_OFF[k] + ' for you',
      });
// paid tools pause while this semester's plan is unpaid; Pro tools need Pro
const PAUSED = 'Pay your plan to turn this back on. You can pay on the Plan page.';
const notPaused = async (req, res, next) => {
  const { rows } = await query('select bill from hostels where id = $1', [req.params.id]);
  if (rows[0]?.bill != null) return res.status(402).json({ error: PAUSED, code: 'paused' });
  next();
};
const proOnly = (what) => async (req, res, next) => {
  const { rows } = await query('select plan from hostels where id = $1', [req.params.id]);
  if (rows[0]?.plan !== 'pro')
    return res.status(403).json({
      error: what + ' comes with Pro. Switch to Pro on the Plan page.',
      code: 'pro',
    });
  next();
};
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
    { rows: sems },
    { rows: requests },
    { rows: claims },
    { rows: issues },
  ] = await Promise.all([
    query(
      `select id, code, name, campus, lat, lng, gps, color, grad, logo_url, plan, pay_parts, semester, trial, sms_used, sms_extra, join_bulk_at, join_bulk_n,
              payout_kind, payout_network, payout_bank, payout_number, cur_sem, sem_year, sem_no, sem_start::text, sem_end::text, asked_at, slug, bill, plan_credit, card_ask, plan_next, reminded,
              pending, owner_name, owner_phone, approve_sent_at, created_at from hostels where id = $1`,
      [id],
    ),
    query('select id, block, floor, name, beds, fee from hostel_rooms where hostel_id = $1 order by position, id', [id]),
    query('select id, text from hostel_rules where hostel_id = $1 order by position, id', [id]),
    query('select id, beds, slot, use, url from hostel_photos where hostel_id = $1 order by position, id', [id]),
    query(
      `select id, room_id, bed, name, phone, fee, debt, sent_to, joined, rules_at, coming_back, created_at, photo_url, name_req
         from hostel_students where hostel_id = $1 and left_at is null order by name, id`,
      [id],
    ),
    query('select id, student_id, amount, how, by_name, sem_id, created_at from hostel_payments where hostel_id = $1 order by created_at desc, id desc', [id]),
    query(
      `select n.id, n.text, n.to_block, n.sms, n.created_at, (select count(*)::int from hostel_notice_seen s where s.notice_id = n.id) as seen
         from hostel_notices n where n.hostel_id = $1 order by n.created_at desc, n.id desc`,
      [id],
    ),
    // everyone who runs the hostel; the manager sees the porters, everyone sees themself
    query(
      `select u.id, u.name, u.phone, u.email, u.photo_url, s.role, s.joined_at, s.can_fees, s.can_totals, s.can_notices, s.can_add, s.can_rooms, s.can_chat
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
    // ended semesters for Records by year (the manager, and porters who record payments)
    isMgr || req.can.fees
      ? query(
          `select id, label, year, sem_no, ended_at, cancelled, moved_to, expected, collected, owed, rows, snap is not null as has_snap
             from hostel_semesters where hostel_id = $1 and ended_at is not null order by ended_at desc, id desc`,
          [id],
        )
      : { rows: [] },
    // bed requests from the hostel's page, oldest first
    query('select id, name, phone, beds, created_at from hostel_requests where hostel_id = $1 order by created_at, id', [id]),
    // bank payments students say they made, waiting to be checked (staff who record payments)
    isMgr || req.can.fees
      ? query(
          `select c.id, c.student_id, c.amount, c.ref, c.slip_url, c.via, c.created_at, s.name, s.photo_url,
                  (select u.id from uploads u where u.url = c.slip_url and u.student_id = c.student_id limit 1) as slip_id
             from hostel_bank_claims c join hostel_students s on s.id = c.student_id
            where c.hostel_id = $1 and c.status = 'waiting' order by c.created_at, c.id`,
          [id],
        )
      : { rows: [] },
    // complaints: everything open, and the last 100 fixed
    query(
      `(select i.id, i.student_id, i.kind, i.text, i.status, i.sem_id, i.created_at, i.fixed_at from hostel_issues i where i.hostel_id = $1 and i.status <> 'fixed')
       union all (select i.id, i.student_id, i.kind, i.text, i.status, i.sem_id, i.created_at, i.fixed_at from hostel_issues i
                   where i.hostel_id = $1 and i.status = 'fixed' order by i.fixed_at desc limit 100)
       order by created_at desc`,
      [id],
    ),
  ]);
  const x = h[0];
  const card = isMgr ? await cardOf('hostel', id) : null;
  const beds = rooms.reduce((a, r) => a + r.beds, 0);
  const list = students.map((s) => {
    // paid and the list both use this semester's payments only (older ones live in Records by year)
    const now = pays.filter((p) => p.student_id === s.id && String(p.sem_id) === String(x.cur_sem));
    return {
      ...s,
      fee: num(s.fee),
      debt: num(s.debt),
      paid: now.reduce((a, p) => a + num(p.amount), 0),
      pays: now.slice(0, 5).map((p) => ({ ...p, amount: num(p.amount) })),
    };
  });
  const payout = x.payout_kind
    ? {
        kind: x.payout_kind,
        network: x.payout_network,
        bank: x.payout_bank,
        number: x.payout_number,
      }
    : null;
  return {
    id: x.id,
    code: x.code,
    slug: x.slug,
    name: x.name,
    campus: x.campus,
    lat: x.lat,
    lng: x.lng,
    gps: x.gps,
    color: x.color,
    grad: x.grad,
    logo_url: x.logo_url,
    plan: x.plan,
    plan_next: x.plan_next,
    pay_parts: x.pay_parts,
    semester: x.semester,
    sem: {
      label: x.semester,
      year: x.sem_year,
      no: x.sem_no,
      start: x.sem_start,
      end: x.sem_end,
      asked: !!x.asked_at,
    },
    // the most recent ended semester can be reopened (not one that was itself cancelled)
    records: sems.map((r, i) => ({
      ...r,
      expected: num(r.expected),
      collected: num(r.collected),
      owed: num(r.owed),
      can_reopen: isMgr && i === 0 && !r.cancelled && r.has_snap,
    })),
    trial: x.trial,
    pending: x.pending
      ? {
          owner: x.owner_name,
          phone: x.owner_phone,
          sent_at: x.approve_sent_at,
          hidden: hiddenNow(x), // a week has passed: students no longer see it until the owner approves
        }
      : null,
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
    requests,
    // a private slip opens through the checked address
    claims: claims.map(({ slip_id, ...c }) => ({ ...c, amount: num(c.amount), slip_url: fileLink(slip_id, c.slip_url) })),
    issues,
    // this semester's complaints, for the semester report (all of them, not only the ones listed)
    issues_sem: (
      await query(
        "select count(*)::int as n, count(*) filter (where status = 'fixed')::int as fixed from hostel_issues where hostel_id = $1 and sem_id is not distinct from $2",
        [id, x.cur_sem],
      )
    ).rows[0],
    sms: smsOf(x, beds),
    plan_info: planState(x, beds, card),
    card, // the saved card that renews the plan (manager only)
    ask_card: isMgr && !card && !x.pending && paymentsOn() && askCard(x),
    // the manager's plan and SMS receipts
    receipts: isMgr
      ? (
          await query(
            `select ref, purpose, qty, amount, charge, total, network, phone, paid_at, kept from payments
              where hostel_id = $1 and purpose in ('hbill', 'hpro', 'hsms', 'hcard') and status = 'success' order by paid_at desc limit 12`,
            [id],
          )
        ).rows.map((r) => ({
          ...r,
          amount: num(r.amount),
          charge: num(r.charge),
          total: num(r.total),
        }))
      : [],
  };
}

// one staff member as the dashboard shows them, with their duties
const staffRow = (u) =>
  u && {
    id: u.id,
    name: u.name,
    phone: u.phone,
    email: u.email,
    photo_url: u.photo_url,
    role: u.role,
    joined: !!u.joined_at,
    duties: {
      fees: u.can_fees,
      totals: u.can_totals,
      notices: u.can_notices,
      add: u.can_add,
      rooms: u.can_rooms,
      chat: u.can_chat,
    },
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
    `select 1 from hostel_students where hostel_id = $1 and phone = $2 and id <> $3 and left_at is null
     union all select 1 from hostel_staff s join users u on u.id = s.user_id where s.hostel_id = $1 and u.phone = $2 limit 1`,
    [id, phone, exceptStudent],
  );
  return rows.length > 0;
};
const joinText = (h, s, roomName) =>
  `AGENTX: ${s.name.split(' ')[0]}, you have bed ${s.bed} in room ${roomName} at ${h.name}. Join with the hostel code ${h.code} on myagentxrent.com.`;
const roomName = async (roomId) => (await query('select name from hostel_rooms where id = $1', [roomId])).rows[0]?.name || '';

// POST /api/hostels/:id/students: add a student to a free bed, and send the join SMS if asked
router.post('/:id/students', requireUser(), idOk, staffOnly, allow('add'), notPaused, async (req, res) => {
  const id = req.params.id;
  const name = clean(req.body.name, 60);
  const phone = cleanAnyPhone(req.body.phone); // a student from abroad too
  if (!name) return res.status(400).json({ error: "Enter the student's full name" });
  if (!phone) return res.status(400).json({ error: 'Enter their phone number. A Ghana number has 10 digits starting with 0.' });
  if (await phoneTaken(id, phone)) return res.status(409).json({ error: 'This number is already in the hostel' });
  const { rows: room } = await query('select id, name, beds, fee from hostel_rooms where hostel_id = $1 and id::text = $2', [id, String(req.body.roomId)]);
  const bed = Number(req.body.bed);
  if (!room.length || !Number.isInteger(bed) || bed < 1 || bed > room[0].beds) return res.status(400).json({ error: 'Pick a free bed' });
  const invite = req.body.invite !== false && isGhana(phone); // the join SMS goes to Ghana numbers only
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
  res.status(201).json({ hostel: await load(id, req), noSms: !isGhana(phone) });
});

// the student this request is about, or a 404
const studentOf = async (req, res) => {
  const { rows } = await query('select * from hostel_students where hostel_id = $1 and id::text = $2 and left_at is null', [req.params.id, req.params.sid]);
  if (!rows.length) res.status(404).json({ error: 'Student not found' });
  return rows[0];
};

// PATCH /api/hostels/:id/students/:sid: change the name or number
router.patch('/:id/students/:sid', requireUser(), idOk, staffOnly, async (req, res) => {
  const s = await studentOf(req, res);
  if (!s) return;
  const name = clean(req.body.name, 60);
  const phone = cleanAnyPhone(req.body.phone);
  if (!nameOk(name)) return res.status(400).json({ error: 'Type their first and last name' });
  if (!phone) return res.status(400).json({ error: 'Enter their phone number. A Ghana number has 10 digits starting with 0.' });
  if (await phoneTaken(req.params.id, phone, s.id)) return res.status(409).json({ error: 'Someone else at this hostel uses this number' });
  // a join SMS already sent still works with the new number
  const sentTo = phone !== s.phone && s.sent_to !== '' ? phone : s.sent_to;
  await query('update hostel_students set name = $2, phone = $3, sent_to = $4 where id = $1', [s.id, name, phone, sentTo]);
  await moveStudentLogin(s.phone, phone); // their email and Google follow the new number
  res.json({ hostel: await load(req.params.id, req) });
});

// POST /api/hostels/:id/students/:sid/name { ok }: the manager approves or declines a student's new name
router.post('/:id/students/:sid/name', requireUser(), idOk, staffOnly, managerOnly("approve students' names"), async (req, res) => {
  const s = await studentOf(req, res);
  if (!s) return;
  if (!s.name_req) return res.status(400).json({ error: 'No new name is waiting.' });
  if (req.body.ok === true) {
    await query('update hostel_students set name = name_req, name_req = null where id = $1', [s.id]);
    await logChange(req.params.id, 'Manager approved ' + s.name + "'s new name: " + s.name_req);
  } else {
    await query('update hostel_students set name_req = null where id = $1', [s.id]);
    await logChange(req.params.id, 'Manager declined ' + s.name + "'s name change");
  }
  res.json({ hostel: await load(req.params.id, req), name: s.name_req });
});

// DELETE /api/hostels/:id/students/:sid: remove from the hostel; the bed is free again
router.delete('/:id/students/:sid', requireUser(), idOk, staffOnly, managerOnly('remove students'), async (req, res) => {
  const s = await studentOf(req, res);
  if (!s) return;
  await query('delete from hostel_students where id = $1', [s.id]);
  await dropPushOf('student', s.id); // their phone stops getting this hostel's alerts
  res.json({ hostel: await load(req.params.id, req) });
});

// POST /api/hostels/:id/students/:sid/join-sms: send one student the join SMS (once per number)
router.post('/:id/students/:sid/join-sms', requireUser(), idOk, staffOnly, notPaused, async (req, res) => {
  const s = await studentOf(req, res);
  if (!s) return;
  if (s.joined || s.sent_to === s.phone) return res.status(409).json({ error: 'They already have the join SMS.' });
  if (!isGhana(s.phone)) return res.status(400).json({ error: 'The join SMS goes to Ghana numbers only. Give them the hostel code to join.' });
  await query('update hostel_students set sent_to = phone where id = $1', [s.id]);
  await sendSms(s.phone, joinText(await hostelRow(req.params.id), s, await roomName(s.room_id)));
  res.json({ hostel: await load(req.params.id, req) });
});

// POST /api/hostels/:id/join-sms: the join SMS to every student who hasn't had it; goes once
router.post('/:id/join-sms', requireUser(), idOk, staffOnly, notPaused, async (req, res) => {
  const h = await hostelRow(req.params.id);
  if (h.join_bulk_at)
    return res.status(409).json({
      error: "The join SMS to everyone was already sent. Send it from a student's card.",
    });
  const { rows } = await query(
    `update hostel_students s set sent_to = phone from hostel_rooms r
      where s.hostel_id = $1 and r.id = s.room_id and s.left_at is null and not s.joined and s.sent_to = '' returning s.name, s.phone, s.bed, r.name as room`,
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
  const h = await hostelRow(req.params.id);
  await query('insert into hostel_payments (hostel_id, student_id, amount, how, by_name, sem_id) values ($1, $2, $3, $4, $5, $6)', [
    req.params.id,
    s.id,
    amount,
    how,
    who(req),
    h.cur_sem,
  ]);
  const { rows: t } = await query('select coalesce(sum(amount), 0) as paid from hostel_payments where student_id = $1 and sem_id = $2', [s.id, h.cur_sem]);
  await sendSms(
    s.phone,
    `AGENTX: ${h.name} received GH₵${amount.toLocaleString('en-GB')} (${HOW[how]}). You have paid GH₵${num(t[0].paid).toLocaleString('en-GB')} of GH₵${(num(s.fee) + num(s.debt)).toLocaleString('en-GB')}.`,
  );
  res.status(201).json({ hostel: await load(req.params.id, req) });
});

// POST /api/hostels/:id/claims/:cid: a bank payment a student told us about; ok confirms it (a payment with a receipt), otherwise not received
router.post('/:id/claims/:cid', requireUser(), idOk, staffOnly, allow('fees'), async (req, res) => {
  const { rows } = await query(
    `select c.*, s.name, s.phone, s.fee, s.debt from hostel_bank_claims c join hostel_students s on s.id = c.student_id
      where c.id::text = $1 and c.hostel_id = $2 and c.status = 'waiting'`,
    [req.params.cid, req.params.id],
  );
  const c = rows[0];
  if (!c) return res.status(404).json({ error: 'That bank payment was already checked.' });
  const h = await hostelRow(req.params.id);
  const ok = req.body.ok === true;
  await query('update hostel_bank_claims set status = $2, done_by = $3, done_at = now() where id = $1', [c.id, ok ? 'ok' : 'no', who(req)]);
  const first = c.name.split(' ')[0];
  if (ok) {
    await query("insert into hostel_payments (hostel_id, student_id, amount, how, by_name, sem_id, ref) values ($1, $2, $3, 'bank', $4, $5, $6)", [
      h.id,
      c.student_id,
      c.amount,
      who(req),
      h.cur_sem,
      c.ref,
    ]);
    const { rows: t } = await query('select coalesce(sum(amount), 0) as paid from hostel_payments where student_id = $1 and sem_id is not distinct from $2', [
      c.student_id,
      h.cur_sem,
    ]);
    await sendSms(
      c.phone,
      `AGENTX: ${h.name} confirmed your bank payment of GH₵${num(c.amount).toLocaleString('en-GB')} (ref ${c.ref}). You have paid GH₵${num(t[0].paid).toLocaleString('en-GB')} of GH₵${(num(c.fee) + num(c.debt)).toLocaleString('en-GB')}.`,
    );
  } else
    await sendSms(
      c.phone,
      `AGENTX: ${h.name} could not find your bank payment of GH₵${num(c.amount).toLocaleString('en-GB')} (ref ${c.ref}) in their account. Check the reference, or talk to the hostel.`,
    );
  res.json({
    hostel: await load(h.id, req),
    ok,
    first,
    amount: num(c.amount),
  });
});

// POST /api/hostels/:id/issues/:iid: mark a complaint as seen or fixed; the student is told by SMS (if they want complaint alerts)
router.post('/:id/issues/:iid', requireUser(), idOk, staffOnly, async (req, res) => {
  const to = req.body.status === 'fixed' ? 'fixed' : 'seen';
  const { rows } = await query(
    `update hostel_issues set status = $3, seen_at = coalesce(seen_at, now()), fixed_at = case when $3 = 'fixed' then now() else fixed_at end
      where id::text = $1 and hostel_id = $2 and status <> 'fixed' and ($3 = 'fixed' or status = 'sent') returning *`,
    [req.params.iid, req.params.id, to],
  );
  const i = rows[0];
  if (!i) return res.status(404).json({ error: 'That complaint was already updated.' });
  const { rows: st } = await query('select name, phone, alerts from hostel_students where id = $1 and left_at is null', [i.student_id]);
  const h = await hostelRow(req.params.id);
  if (st[0] && st[0].alerts?.issues !== false)
    sendPush('student', i.student_id, {
      from: fromHostel(h),
      body: to === 'fixed' ? `Your complaint (${i.kind}) was marked as fixed.` : `The hostel has seen your complaint (${i.kind}).`,
      url: '/hostels/student',
      tag: 'issue',
    });
  if (st[0] && st[0].alerts?.issues !== false)
    await sendSms(
      st[0].phone,
      to === 'fixed'
        ? `${h.name}: your complaint (${i.kind}) was marked as fixed. Tell the hostel in the app if it is still a problem.`
        : `${h.name}: the hostel has seen your complaint (${i.kind}) and is working on it.`,
    );
  res.json({ hostel: await load(h.id, req) });
});

// POST /api/hostels/:id/remind: fee reminder to one student (sid) or everyone who owes; by SMS while there are enough
router.post('/:id/remind', requireUser(), idOk, staffOnly, allow('fees'), async (req, res) => {
  const h = await hostelRow(req.params.id);
  const { rows } = await query(
    `select s.id, s.name, s.phone, s.alerts, s.fee + s.debt - coalesce((select sum(amount) from hostel_payments p where p.student_id = s.id and p.sem_id = $2), 0) as owed
       from hostel_students s where s.hostel_id = $1 and s.left_at is null ${req.body.sid ? 'and s.id::text = $3' : ''}`,
    req.body.sid ? [h.id, h.cur_sem, String(req.body.sid)] : [h.id, h.cur_sem],
  );
  const owing = rows.filter((s) => num(s.owed) > 0);
  if (!owing.length) return res.status(400).json({ error: 'Nobody owes fees.' });
  for (const s of owing)
    if (s.alerts?.fees !== false)
      sendPush('student', s.id, { from: fromHostel(h), body: `Fees: you still owe GH₵${num(s.owed).toLocaleString('en-GB')} for your bed.`, url: '/hostels/student', tag: 'fees' });
  const sms = smsOf(h, h.beds);
  const bySms = h.bill == null && sms.left >= owing.length;
  if (bySms) {
    await takeSms(pool, h.id, sms, owing.length);
    for (const s of owing)
      await sendSms(s.phone, `AGENTX: ${s.name.split(' ')[0]}, you still owe GH₵${num(s.owed).toLocaleString('en-GB')} for your bed at ${h.name}.`);
  }
  // in the app only: students see it once they have the app
  res.json({
    hostel: await load(h.id, req),
    sms: bySms,
    n: owing.length,
    left: bySms ? sms.left - owing.length : sms.left,
  });
});

// POST /api/hostels/:id/notices: a notice to everyone or one block, in the app or also by SMS
router.post('/:id/notices', requireUser(), idOk, staffOnly, allow('notices'), async (req, res) => {
  const h = await hostelRow(req.params.id);
  const text = String(req.body.text || '')
    .trim()
    .slice(0, 1000);
  if (!text) return res.status(400).json({ error: 'Write the notice first' });
  // 'all', or one or more of this hostel's blocks (kept as "A" or "A,B")
  let to = 'all';
  const want = Array.isArray(req.body.to) ? req.body.to : String(req.body.to || 'all').split(',');
  if (!want.includes('all')) {
    const { rows: bl } = await query('select distinct block from hostel_rooms where hostel_id = $1', [h.id]);
    const have = bl.map((b) => b.block);
    const pick = [...new Set(want.map((b) => String(b).trim()))].filter((b) => have.includes(b));
    if (!pick.length) return res.status(400).json({ error: 'Pick who gets the notice' });
    to = pick.sort().join(',');
  }
  const { rows: list } = await query(
    `select s.id, s.phone, s.alerts from hostel_students s left join hostel_rooms r on r.id = s.room_id
      where s.hostel_id = $1 and s.left_at is null ${to === 'all' ? '' : "and r.block = any(string_to_array($2, ','))"}`,
    to === 'all' ? [h.id] : [h.id, to],
  );
  const bySms = req.body.sms === true;
  if (bySms && h.bill != null) return res.status(402).json({ error: PAUSED, code: 'paused' });
  const sms = smsOf(h, h.beds);
  if (bySms && sms.left < list.length)
    return res.status(400).json({
      error: 'Not enough SMS. You need ' + list.length + ' and have ' + sms.left + '. Buy more SMS or send in the app.',
    });
  await query('insert into hostel_notices (hostel_id, text, to_block, sms) values ($1, $2, $3, $4)', [h.id, text, to, bySms]);
  // a phone alert for each student who has notices on
  for (const s of list)
    if (s.alerts?.notices !== false) sendPush('student', s.id, { from: fromHostel(h), body: text.slice(0, 200), url: '/hostels/student', tag: 'notice' });
  if (bySms) {
    await takeSms(pool, h.id, sms, list.length);
    for (const s of list) await sendSms(s.phone, `${h.name}: ${text}`);
  }
  res.status(201).json({
    hostel: await load(h.id, req),
    n: list.length,
    left: bySms ? sms.left - list.length : sms.left,
  });
});

// DELETE /api/hostels/:id/notices/:nid: take back a notice sent by mistake (staff who may post notices).
// It leaves every student's list; alerts and SMS already sent can't be unsent.
router.delete('/:id/notices/:nid', requireUser(), idOk, staffOnly, allow('notices'), async (req, res) => {
  const nid = Number(req.params.nid);
  if (!Number.isInteger(nid) || nid < 1) return res.status(404).json({ error: 'Notice not found' });
  const { rowCount } = await query('delete from hostel_notices where id = $1 and hostel_id = $2', [nid, req.params.id]);
  if (!rowCount) return res.status(404).json({ error: 'Notice not found' });
  res.json({ hostel: await load(req.params.id, req) });
});

// PUT /api/hostels/:id/parts: pay in full, 2 or 3 parts
router.put('/:id/parts', requireUser(), idOk, staffOnly, managerOnly('change how students pay'), async (req, res) => {
  const parts = Number(req.body.parts);
  if (![1, 2, 3].includes(parts)) return res.status(400).json({ error: 'Pick how students pay' });
  await query('update hostels set pay_parts = $2 where id = $1', [req.params.id, parts]);
  res.json({ hostel: await load(req.params.id, req) });
});

// POST /api/hostels/:id/payout/code { the new details, via }: a code to the manager before fees go somewhere else
router.post('/:id/payout/code', requireUser(), idOk, staffOnly, managerOnly('change where fees are paid to'), async (req, res) => {
  const p = readPayout(req.body);
  if (p.error) return res.status(400).json({ error: p.error });
  const { rows } = await query('select payout_kind, payout_network, payout_bank, payout_number from hostels where id = $1', [req.params.id]);
  if (samePayout(rows[0], p)) return res.status(400).json({ error: 'Your fees are already paid there.' });
  const out = await sendPayoutCode(req.user.id, req.body.via);
  if (out.error) return res.status(out.status).json({ error: out.error });
  res.json(out);
});

// PUT /api/hostels/:id/payout { the new details, via, code }: the MoMo number or bank account fees paid in the app go to.
// The owner and every manager hear about it.
router.put('/:id/payout', requireUser(), idOk, staffOnly, managerOnly('change where fees are paid to'), async (req, res) => {
  const p = readPayout(req.body);
  if (p.error) return res.status(400).json({ error: p.error });
  const bad = await badPayoutCode(req.user.id, req.body.via, req.body.code);
  if (bad) return res.status(400).json({ error: bad });
  await query('update hostels set payout_kind = $2, payout_network = $3, payout_bank = $4, payout_number = $5 where id = $1', [
    req.params.id,
    p.kind,
    p.network,
    p.bank,
    p.number,
  ]);
  const { rows: people } = await query(
    `select h.name as hostel, u.phone, u.email from hostel_staff s join users u on u.id = s.user_id join hostels h on h.id = s.hostel_id
      where s.hostel_id = $1 and s.role = 'manager'
     union select name, owner_phone, null from hostels where id = $1 and owner_phone is not null`,
    [req.params.id],
  );
  payoutNotice(people, 'fees at ' + people[0].hostel, p);
  res.json({ hostel: await load(req.params.id, req) });
});

// POST /api/hostels/:id/rules: add a rule; nobody has to accept again, students see it in their Rules tab
router.post('/:id/rules', requireUser(), idOk, staffOnly, managerOnly('change the house rules'), async (req, res) => {
  const text = clean(req.body.text, 200);
  if (!text) return res.status(400).json({ error: 'Type the rule first' });
  const { rows } = await query('select count(*)::int as n, coalesce(max(position), -1) as top from hostel_rules where hostel_id = $1', [req.params.id]);
  if (rows[0].n >= 30) return res.status(400).json({ error: 'You can have up to 30 rules.' });
  await query('insert into hostel_rules (hostel_id, text, position) values ($1, $2, $3)', [req.params.id, text, rows[0].top + 1]);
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
router.post('/:id/rules/remind', requireUser(), idOk, staffOnly, notPaused, async (req, res) => {
  const h = await hostelRow(req.params.id);
  const { rows } = await query('select phone, name from hostel_students where hostel_id = $1 and rules_at is null and left_at is null', [h.id]);
  if (!rows.length) return res.status(400).json({ error: 'Everyone has accepted the rules.' });
  for (const s of rows) await sendSms(s.phone, `AGENTX: ${s.name.split(' ')[0]}, please read and accept the house rules for ${h.name} in the app.`);
  res.json({ n: rows.length });
});

// PUT /api/hostels/:id/media: the logo and pictures (set-up steps, or the Photos tab; porters can change pictures too)
router.put('/:id/media', requireUser(), idOk, staffOnly, async (req, res) => {
  if ('logo' in req.body && req.staff !== 'manager') return res.status(403).json({ error: 'Only the manager can change the logo.' });
  const url = (u) => (isOurFile(u) ? u : null);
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
const DUTY_COL = {
  fees: 'can_fees',
  totals: 'can_totals',
  notices: 'can_notices',
  add: 'can_add',
  rooms: 'can_rooms',
  chat: 'can_chat',
};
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

// the owner's approval SMS or email goes at most once every 12 hours (a new number starts its own 12 hours)
const OWNER_SMS_HOURS = 12;

// POST /api/hostels/:id/owner-sms: send the owner a fresh approval link (anyone who runs the hostel; once every 12 hours)
router.post('/:id/owner-sms', requireUser(), idOk, staffOnly, async (req, res) => {
  const { rows } = await query(
    `update hostels set approve_token = $2, approve_exp = now() + interval '14 days', approve_sent_at = now()
      where id = $1 and pending and (approve_sent_at is null or approve_sent_at < now() - interval '${OWNER_SMS_HOURS} hours')
      returning name, owner_phone, approve_token, approve_sent_at`,
    [req.params.id, newToken()],
  );
  if (!rows.length) {
    const { rows: h } = await query('select pending, approve_sent_at from hostels where id = $1', [req.params.id]);
    if (h[0]?.pending)
      return res.status(429).json({
        error: 'The link was sent less than ' + OWNER_SMS_HOURS + ' hours ago. You can send it again later.',
        sent_at: h[0].approve_sent_at,
      });
    return res.status(400).json({ error: 'This hostel is already approved.' });
  }
  await ownerSms(rows[0], req.user.name);
  res.json({ sent_at: rows[0].approve_sent_at });
});

// PUT /api/hostels/:id/owner-phone: the owner's number or email was typed wrong. The old link stops working and the new number gets
// the SMS (its own 12 hours start). Not a number of anyone who runs this hostel, so staff can't approve their own listing.
// The week on the map still counts from when the hostel was listed.
router.put('/:id/owner-phone', requireUser(), idOk, staffOnly, async (req, res) => {
  const phone = cleanOwner(req.body.phone);
  if (!phone) return res.status(400).json({ error: BAD_OWNER });
  const { rows: cur } = await query('select pending, owner_phone from hostels where id = $1', [req.params.id]);
  if (!cur[0]?.pending) return res.status(400).json({ error: 'This hostel is already approved.' });
  if (cur[0].owner_phone === phone) return res.status(400).json({ error: 'That is the one we already have. Use Send the link again.' });
  const { rows: mine } = await query('select 1 from hostel_staff s join users u on u.id = s.user_id where s.hostel_id = $1 and (u.phone = $2 or lower(u.email) = $2)', [
    req.params.id,
    phone,
  ]);
  if (mine.length) return res.status(400).json({ error: "That belongs to someone who runs this hostel. Enter the owner's own number or email." });
  const { rows } = await query(
    `update hostels set owner_phone = $2, approve_token = $3, approve_exp = now() + interval '14 days', approve_sent_at = now()
      where id = $1 and pending returning name, owner_phone, approve_token, approve_sent_at`,
    [req.params.id, phone, newToken()],
  );
  if (!rows.length) return res.status(400).json({ error: 'This hostel is already approved.' });
  console.log(`[hostels] owner number of hostel ${req.params.id} changed by ${who(req)}: ${maskTo(cur[0].owner_phone)} -> ${maskTo(phone)}`);
  await ownerSms(rows[0], req.user.name);
  res.json({ hostel: await load(req.params.id, req) });
});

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
    `AGENTX: ${first(req.user.name)} added you as a porter at ${h.name}. Open myagentxrent.com, tap Hostels, then Manage my hostel and sign in with this number.`,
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
// ---------- a porter asks to become an AGENTX marketer ----------
const porterOnly = (req, res, next) => (req.staff === 'porter' ? next() : res.status(403).json({ error: 'Only porters can ask from here.' }));

// GET /api/hostels/:id/marketer: the porter's request (none, asked, added with code, declined)
router.get('/:id/marketer', requireUser(), idOk, staffOnly, porterOnly, async (req, res) => {
  res.json(await porterState(req.user.id));
});

// POST /api/hostels/:id/marketer: ask the AGENTX team; they add or decline it on the staff site
router.post('/:id/marketer', requireUser(), idOk, staffOnly, porterOnly, async (req, res) => {
  const now = await porterState(req.user.id);
  if (now.state === 'added') return res.status(400).json({ error: 'You are already an AGENTX marketer.' });
  if (now.state === 'asked') return res.status(400).json({ error: 'You already asked. The AGENTX team will add you.' });
  if (now.state === 'declined') return res.status(400).json({ error: 'You can ask again after 30 days.' });
  if (!networkOf(req.user.phone))
    return res.status(400).json({
      error: 'Marketers are paid by MoMo. Change your number to an MTN, Telecel or AirtelTigo number first.',
    });
  const { rows } = await query('select 1 from marketers where phone = $1', [req.user.phone]);
  if (rows.length)
    return res.status(400).json({
      error: 'A marketer already uses your number. Ask the AGENTX team in Help.',
    });
  await query('insert into marketer_asks (user_id, hostel_id) values ($1, $2) on conflict do nothing', [req.user.id, req.params.id]);
  res.json(await porterState(req.user.id));
});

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
  // porters keep a Ghana number (only the manager can be from abroad)
  if (req.staff !== 'manager' && !isGhana(phone)) return 'Porters use a Ghana number: 10 digits starting with 0';
  if (await phoneTaken(req.params.id, phone)) return 'Someone at this hostel already uses that number';
  if ((await query('select 1 from users where phone = $1', [phone])).rows.length) return 'Another AGENTX account uses this number';
  return '';
};

// POST /api/hostels/:id/me/phone/code: send a code to my new number
router.post('/:id/me/phone/code', requireUser(), idOk, staffOnly, async (req, res) => {
  const phone = cleanAnyPhone(req.body.phone);
  const bad = await newPhoneProblem(req, phone);
  if (bad) return res.status(400).json({ error: bad });
  const out = await sendCode(phone, 'phone');
  if (out.error) return res.status(out.status).json({ error: out.error });
  res.json(out);
});

// POST /api/hostels/:id/me/phone: check the code, then sign in with the new number from now on (name can change in the same go)
router.post('/:id/me/phone', requireUser(), idOk, staffOnly, async (req, res) => {
  const phone = cleanAnyPhone(req.body.phone);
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
  await sendSms(req.user.phone || req.user.email, 'The phone number on your AGENTX account was changed. If this was not you, chat with us in Help.');
  const what = [name !== req.user.name ? 'name to ' + name : '', 'phone number to ' + phone.replace(/^(\d{3})(\d{3})(\d{4})$/, '$1 $2 $3')]
    .filter(Boolean)
    .join(' and ');
  await logChange(req.params.id, `${req.user.name} (${roleWord(req)}) changed their ${what}`);
  req.user = { ...req.user, phone, name };
  res.json({ hostel: await load(req.params.id, req) });
});

// ---------- semesters ----------

// a row per student in the hostel for a semester: what was due (fee + old debt), paid and still owed
const semRows = async (db, hostelId, semId) => {
  const { rows } = await db.query(
    `select s.id, s.name, s.fee, s.debt, s.coming_back, s.room_id, s.bed, r.name as room,
            coalesce((select sum(amount) from hostel_payments p where p.student_id = s.id and p.sem_id = $2), 0) as paid
       from hostel_students s left join hostel_rooms r on r.id = s.room_id where s.hostel_id = $1 and s.left_at is null order by s.name, s.id`,
    [hostelId, semId],
  );
  return rows.map((s) => {
    const due = num(s.fee) + num(s.debt);
    const paid = Math.min(num(s.paid), due);
    return { ...s, due, paid, owed: due - paid };
  });
};
// the saved form of those rows and their totals
const semRecord = (list) => ({
  rows: list.map((s) => ({
    name: s.name,
    room: s.room ? s.room + ' · bed ' + s.bed : 'No bed',
    due: s.due,
    paid: s.paid,
    owed: s.owed,
    left: s.coming_back === 'no',
  })),
  expected: list.reduce((a, s) => a + s.due, 0),
  collected: list.reduce((a, s) => a + s.paid, 0),
  owed: list.reduce((a, s) => a + s.owed, 0),
});
// run fn inside one transaction
const inTx = async (fn) => {
  const db = await pool.connect();
  try {
    await db.query('begin');
    const out = await fn(db);
    await db.query('commit');
    return out;
  } catch (e) {
    await db.query('rollback');
    throw e;
  } finally {
    db.release();
  }
};

// POST /api/hostels/:id/plan: switch plan. Free in the free semester or while the bill is unpaid (the bill changes);
// once paid, Basic starts next semester and Pro needs the difference paid first (POST /plan/pay)
router.post('/:id/plan', requireUser(), idOk, staffOnly, managerOnly('change the plan'), async (req, res) => {
  const k = req.body.plan;
  if (!HS_NAME[k]) return res.status(400).json({ error: 'Pick a plan' });
  const h = await hostelRow(req.params.id);
  let say = 'You are now on ' + HS_NAME[k] + '.';
  if (k === h.plan) {
    if (!h.plan_next) return res.status(400).json({ error: 'You are already on ' + HS_NAME[k] + '.' });
    await query('update hostels set plan_next = null where id = $1', [h.id]);
    say = 'You stay on ' + HS_NAME[k] + '.';
  } else if (h.trial || h.bill != null) {
    const out = await inTx(async (db) => {
      // looked at again here: the bill may have been paid a moment ago, and then Pro costs the difference
      const { rowCount } = await db.query(
        'update hostels set plan = $2, plan_next = null, bill = case when bill is null then null else $3::numeric end where id = $1 and (trial or bill is not null)',
        [h.id, k, billFor(k, h.beds)],
      );
      return rowCount ? coverBill(db, h.id) : null; // what they already paid may cover the new price
    });
    if (!out) return res.status(409).json({ error: 'Your bill was just paid. Refresh the page and try again.' });
    if (out.paid) say += ' What you already paid covers this semester.';
  } else if (k === 'basic') {
    await query("update hostels set plan_next = 'basic' where id = $1", [h.id]);
    say = 'Basic starts next semester. You keep Pro until then.';
  } else
    return res.status(402).json({
      error: 'Pay the difference to move up to Pro now.',
      code: 'pay',
    });
  res.json({ hostel: await load(h.id, req), say });
});

// POST /api/hostels/:id/plan/pay: pay by MoMo for the semester bill, moving up to Pro, or more SMS (1, 2 or 4 per bed)
router.post('/:id/plan/pay', requireUser(), idOk, staffOnly, managerOnly('pay for the plan'), async (req, res) => {
  const b = req.body || {};
  const h = await hostelRow(req.params.id);
  let purpose, qty, amount;
  let credit = 0; // a saved card's GH₵1, taken off the bill
  if (b.kind === 'bill') {
    if (h.bill == null) return res.status(400).json({ error: 'Nothing to pay for this semester.' });
    [purpose, qty] = ['hbill', semKey(h)];
    ({ amount, credit } = netBill(h.bill, h.plan_credit));
  } else if (b.kind === 'pro') {
    if (h.plan === 'pro' || h.trial || h.bill != null) return res.status(400).json({ error: 'Switch to Pro without paying.' });
    [purpose, qty, amount] = ['hpro', semKey(h), billFor('pro', h.beds) - billFor('basic', h.beds)];
  } else if (b.kind === 'sms') {
    const k = Number(b.k);
    if (![1, 2, 4].includes(k) || !h.beds) return res.status(400).json({ error: 'Pick how many SMS' });
    [purpose, qty] = ['hsms', k * h.beds];
    amount = Math.round(qty * SMS_PRICE * 100) / 100;
  } else return res.status(400).json({ error: 'Pick what to pay for' });
  if (!(amount > 0)) return res.status(400).json({ error: 'Nothing to pay.' });
  const momo = momoOf(b, res);
  if (!momo) return;
  const p = await startPayment({
    user: req.user,
    purpose,
    qty,
    amount,
    ...momo,
    sim: b.sim,
    hostelId: h.id,
    credit,
  });
  res.status(201).json({
    payment: { ref: p.ref, status: p.status, total: Number(p.total) },
  });
});

// POST /api/hostels/:id/plan/card: pay this semester's bill by card on the provider's page; the card then pays each new semester.
// With no bill waiting it is GH₵1, which comes off the next bill
router.post('/:id/plan/card', requireUser(), idOk, staffOnly, managerOnly('pay for the plan'), async (req, res) => {
  if (!paymentsOn()) return res.status(503).json({ error: 'Payments are not switched on yet. Try again later.' });
  const h = await hostelRow(req.params.id);
  const what = h.bill == null ? { purpose: 'hcard', qty: 1, amount: CARD_FEE } : { purpose: 'hbill', qty: semKey(h), ...netBill(h.bill, h.plan_credit) };
  const out = await startCard({ user: req.user, hostelId: h.id, ...what, back: '/hostel', origin: req.headers.origin });
  if (out.error) return res.status(502).json({ error: out.error });
  res.status(201).json(out);
});

// POST /api/hostels/:id/plan/card/later: "Not now" on Overview. In the last 3 days it is not offered again
router.post('/:id/plan/card/later', requireUser(), idOk, staffOnly, managerOnly('change the payment method'), async (req, res) => {
  const h = await hostelRow(req.params.id);
  await query('update hostels set card_ask = $2 where id = $1', [h.id, askCard({ ...h, card_ask: 1 }) ? 2 : 1]);
  res.json({ ok: true });
});

// PUT /api/hostels/:id/plan/card { on }: turn renewal on or off (only the manager whose card it is can turn it on)
router.put('/:id/plan/card', requireUser(), idOk, staffOnly, managerOnly('change the payment method'), async (req, res) => {
  const on = req.body?.on === true;
  const { rows } = await query('select added_by from saved_cards where hostel_id = $1', [req.params.id]);
  if (!rows[0]) return res.status(404).json({ error: 'You have no saved card.' });
  if (on && String(rows[0].added_by) !== String(req.user.id)) return res.status(403).json({ error: 'Only the manager who added this card can turn it on.' });
  await setRenew('hostel', req.params.id, on);
  res.json({ card: await cardOf('hostel', req.params.id) });
});

// DELETE /api/hostels/:id/plan/card: remove the saved card
router.delete('/:id/plan/card', requireUser(), idOk, staffOnly, managerOnly('change the payment method'), async (req, res) => {
  await dropCard('hostel', req.params.id);
  res.json({ ok: true });
});

// POST /api/hostels/:id/semester/ask: ask every student, in the app and by SMS, if they are coming back next year
router.post('/:id/semester/ask', requireUser(), idOk, staffOnly, managerOnly('ask students about next year'), notPaused, async (req, res) => {
  const h = await hostelRow(req.params.id);
  const { rows: list } = await query('select phone from hostel_students where hostel_id = $1 and left_at is null', [h.id]);
  if (!list.length) return res.status(400).json({ error: 'Add students first' });
  const sms = smsOf(h, h.beds);
  if (sms.left < list.length)
    return res.status(400).json({
      error: 'Not enough SMS. You need ' + list.length + ' and have ' + sms.left + '.',
    });
  const text = 'Are you staying with us next academic year? Answer Coming back or Leaving in the app before the semester ends, so we can keep your bed.';
  await query('insert into hostel_notices (hostel_id, text, to_block, sms) values ($1, $2, $3, true)', [h.id, text, 'all']);
  await takeSms(pool, h.id, sms, list.length);
  await query('update hostels set asked_at = now() where id = $1', [h.id]);
  for (const s of list) await sendSms(s.phone, `${h.name}: ${text}`);
  res.json({
    hostel: await load(h.id, req),
    n: list.length,
    left: sms.left - list.length,
  });
});

// POST /api/hostels/:id/semester/end: save this semester in Records by year and start the next.
// Leaving students go (kept on record), everyone else starts from GH₵0 paid with anything unpaid as old debt.
router.post('/:id/semester/end', requireUser(), idOk, staffOnly, managerOnly('end the semester'), async (req, res) => {
  if (req.body.sure !== true) return res.status(400).json({ error: 'Tick the box to say the semester is really over' });
  // the new semester's dates, if given; empty uses the usual ones
  const badDates = datesProblem(req.body);
  if (badDates) return res.status(400).json({ error: badDates });
  const at = [req.body.sem_start || null, req.body.sem_end || null];
  const out = await inTx(async (db) => {
    const { rows: hr } = await db.query('select * from hostels where id = $1 for update', [req.params.id]);
    const h = hr[0];
    const list = await semRows(db, h.id, h.cur_sem);
    const rec = semRecord(list);
    const snap = {
      students: list.map((s) => ({
        id: s.id,
        debt: num(s.debt),
        coming_back: s.coming_back,
        room_id: s.room_id,
        bed: s.bed,
      })),
      trial: h.trial,
      asked_at: h.asked_at,
      sms_used: h.sms_used,
      bill: h.bill,
      plan: h.plan,
      plan_next: h.plan_next,
    };
    await db.query('update hostel_semesters set ended_at = now(), expected = $2, collected = $3, owed = $4, rows = $5, snap = $6 where id = $1', [
      h.cur_sem,
      rec.expected,
      rec.collected,
      rec.owed,
      JSON.stringify(rec.rows),
      JSON.stringify(snap),
    ]);
    const gone = list.filter((s) => s.coming_back === 'no');
    if (gone.length)
      await db.query('update hostel_students set left_at = now(), room_id = null, bed = null where id = any($1::bigint[])', [gone.map((s) => s.id)]);
    for (const s of list.filter((x) => x.coming_back !== 'no'))
      await db.query("update hostel_students set debt = $2, coming_back = '' where id = $1", [s.id, s.owed]);
    // Semester 1 is followed by Semester 2; Semester 2 by Semester 1 of the next year
    const no = h.sem_no === 1 ? 2 : 1;
    const year = h.sem_no === 1 ? h.sem_year : h.sem_year + 1;
    const { rows: ns } = await db.query(
      'insert into hostel_semesters (hostel_id, label, year, sem_no, start_on, end_on) values ($1, $2, $3, $4, $5, $6) returning id',
      [h.id, semLabel(year, no), year, no, ...at],
    );
    // the plan bill for the new semester, unless it was already paid (a semester that was reopened and started again)
    const was = h.sem_paid?.[year * 10 + no]; // the plan it was paid for: it starts again on that one
    const plan = was || h.plan_next || h.plan;
    const { rows: bed } = await db.query('select coalesce(sum(beds), 0)::int as n from hostel_rooms where hostel_id = $1', [h.id]);
    const bill = was || !bed[0].n ? null : billFor(plan, bed[0].n);
    await db.query('update hostels set plan = $1, plan_next = null, bill = $2 where id = $3', [plan, bill, h.id]);
    // the new semester's dates, or the usual ones when left empty
    await db.query(
      'update hostels set cur_sem = $2, semester = $3, sem_year = $4, sem_no = $5, sem_start = $6, sem_end = $7, asked_at = null, trial = false, sms_used = 0 where id = $1',
      [h.id, ns[0].id, semLabel(year, no), year, no, ...at],
    );
    await coverBill(db, h.id); // money already paid may cover it all
    return gone.length;
  });
  await renewHostel(req.params.id).catch((e) => console.error('[card] new semester:', e.message)); // a saved card pays the new bill
  res.json({ hostel: await load(req.params.id, req), left: out });
});

// PATCH /api/hostels/:id/semester: fix this semester. The year and number change only in the free first semester with
// no plan paid; after that only the dates. Bills, prices and the free semester rule stay as they are.
router.patch('/:id/semester', requireUser(), idOk, staffOnly, managerOnly('change the semester'), async (req, res) => {
  const b = req.body || {};
  const bad = semProblem(b);
  if (bad) return res.status(400).json({ error: bad });
  const out = await inTx(async (db) => {
    const { rows: hr } = await db.query('select * from hostels where id = $1 for update', [req.params.id]);
    const h = hr[0];
    const y = Number(b.sem_year);
    const n = Number(b.sem_no);
    if (y !== h.sem_year || n !== h.sem_no) {
      // payments are kept under the semester's number, so it is locked once anything is paid or a semester has ended
      const { rows: paid } = await db.query("select 1 from payments where hostel_id = $1 and purpose in ('hbill', 'hpro') and status = 'success' limit 1", [
        h.id,
      ]);
      const { rows: ended } = await db.query('select 1 from hostel_semesters where hostel_id = $1 and ended_at is not null limit 1', [h.id]);
      if (!h.trial || paid.length || ended.length)
        return {
          error: 'The year and semester can only change in your first, free semester. You can still change the dates.',
        };
    }
    const at = [b.sem_start || null, b.sem_end || null];
    await db.query('update hostel_semesters set label = $2, year = $3, sem_no = $4, start_on = $5, end_on = $6 where id = $1', [
      h.cur_sem,
      semLabel(y, n),
      y,
      n,
      ...at,
    ]);
    await db.query('update hostels set semester = $2, sem_year = $3, sem_no = $4, sem_start = $5, sem_end = $6 where id = $1', [
      h.id,
      semLabel(y, n),
      y,
      n,
      ...at,
    ]);
    return { label: semLabel(y, n) };
  });
  if (out.error) return res.status(400).json({ error: out.error });
  const dates = b.sem_end ? ', ends ' + b.sem_end : ', usual end date';
  await logChange(req.params.id, `${req.user.name} (Manager) set the semester to ${out.label}${dates}`);
  res.json({ hostel: await load(req.params.id, req) });
});

// POST /api/hostels/:id/semester/reopen: reopen the most recent ended semester. The running one is cancelled and kept in
// Records; its payments move back, leaving students come back to their beds (or with no bed if it was taken).
router.post('/:id/semester/reopen', requireUser(), idOk, staffOnly, managerOnly('reopen a semester'), async (req, res) => {
  const out = await inTx(async (db) => {
    const { rows: hr } = await db.query('select * from hostels where id = $1 for update', [req.params.id]);
    const h = hr[0];
    const { rows: top } = await db.query(
      'select * from hostel_semesters where hostel_id = $1 and ended_at is not null order by ended_at desc, id desc limit 1',
      [h.id],
    );
    const rec = top[0];
    if (!rec || String(rec.id) !== String(req.body.rid) || rec.cancelled || !rec.snap) return { error: 'Only the most recent semester can be reopened' };
    // the running semester is saved as cancelled, and its payments move back
    const cur = semRecord(await semRows(db, h.id, h.cur_sem));
    await db.query(
      'update hostel_semesters set ended_at = now(), cancelled = true, moved_to = $2, expected = $3, collected = $4, owed = $5, rows = $6 where id = $1',
      [h.cur_sem, rec.label, cur.expected, cur.collected, cur.owed, JSON.stringify(cur.rows)],
    );
    await db.query('update hostel_payments set sem_id = $2 where sem_id = $1', [h.cur_sem, rec.id]);
    let back = 0;
    let noBed = 0;
    for (const o of rec.snap.students) {
      const { rows: st } = await db.query('select id, phone, left_at from hostel_students where id = $1', [o.id]);
      if (!st.length) continue;
      if (!st[0].left_at) {
        await db.query('update hostel_students set debt = $2, coming_back = $3 where id = $1', [o.id, o.debt, o.coming_back]);
        continue;
      }
      // a student who left: back to their bed if it is still free
      const { rows: clash } = await db.query('select 1 from hostel_students where hostel_id = $1 and phone = $2 and left_at is null', [h.id, st[0].phone]);
      if (clash.length) continue;
      const { rows: taken } = o.room_id
        ? await db.query('select 1 from hostel_students where room_id = $1 and bed = $2 and left_at is null', [o.room_id, o.bed])
        : { rows: [1] };
      const free = !taken.length;
      await db.query('update hostel_students set left_at = null, room_id = $2, bed = $3, debt = $4, coming_back = $5 where id = $1', [
        o.id,
        free ? o.room_id : null,
        free ? o.bed : null,
        o.debt,
        o.coming_back,
      ]);
      back++;
      if (!free) noBed++;
    }
    await db.query("update hostel_semesters set ended_at = null, expected = 0, collected = 0, owed = 0, rows = '[]', snap = null where id = $1", [rec.id]);
    // SMS sent in both semesters count again for the reopened one
    await db.query(
      'update hostels set cur_sem = $2, semester = $3, sem_year = $4, sem_no = $5, trial = $6, asked_at = $7, sms_used = sms_used + $8, sem_start = $9, sem_end = $10 where id = $1',
      [h.id, rec.id, rec.label, rec.year, rec.sem_no, !!rec.snap.trial, rec.snap.asked_at || null, Number(rec.snap.sms_used) || 0, rec.start_on, rec.end_on],
    );
    if ('bill' in rec.snap)
      await db.query('update hostels set bill = $2, plan = $3, plan_next = $4 where id = $1', [h.id, rec.snap.bill, rec.snap.plan, rec.snap.plan_next || null]);
    return { back, noBed, label: rec.label, cancelled: h.semester };
  });
  if (out.error) return res.status(400).json({ error: out.error });
  res.json({ hostel: await load(req.params.id, req), ...out });
});

// PATCH /api/hostels/:id/students/:sid/bed: give a student with no bed a free one
router.patch('/:id/students/:sid/bed', requireUser(), idOk, staffOnly, allow('add'), async (req, res) => {
  const s = await studentOf(req, res);
  if (!s) return;
  const { rows: room } = await query('select id, beds from hostel_rooms where hostel_id = $1 and id::text = $2', [req.params.id, String(req.body.roomId)]);
  const bed = Number(req.body.bed);
  if (!room.length || !Number.isInteger(bed) || bed < 1 || bed > room[0].beds) return res.status(400).json({ error: 'Pick a free bed' });
  try {
    await query('update hostel_students set room_id = $2, bed = $3 where id = $1', [s.id, room[0].id, bed]);
  } catch (e) {
    if (e.code === '23505') return res.status(409).json({ error: 'That bed was just taken. Pick another free bed.' });
    throw e;
  }
  res.json({ hostel: await load(req.params.id, req) });
});

// ---------- part 5: the hostel's public page, bed requests and its look ----------

// the hostel behind a page address, or null
const bySlug = async (slug) => (await query('select * from hostels where slug = $1', [String(slug || '').toLowerCase()])).rows[0] || null;

// free beds in a hostel, room by room in layout order: [{ room_id, room, beds, bed, fee }]
const freeBedsOf = async (db, hostelId) => {
  const { rows: rooms } = await db.query('select id, name, beds, fee from hostel_rooms where hostel_id = $1 order by position, id', [hostelId]);
  const { rows: used } = await db.query('select room_id, bed from hostel_students where hostel_id = $1 and left_at is null and room_id is not null', [
    hostelId,
  ]);
  const taken = new Set(used.map((u) => u.room_id + ':' + u.bed));
  const out = [];
  for (const r of rooms)
    for (let b = 1; b <= r.beds; b++)
      if (!taken.has(r.id + ':' + b))
        out.push({
          room_id: r.id,
          room: r.name,
          beds: r.beds,
          bed: b,
          fee: num(r.fee),
        });
  return out;
};

// GET /api/hostels/public/:slug: what anyone sees on the hostel's page (no sign-in)
router.get('/public/:slug', async (req, res) => {
  const h = await bySlug(req.params.slug);
  if (!h) return res.status(404).json({ error: 'This hostel page does not exist.' });
  if (hiddenNow(h)) return res.status(404).json({ error: NOT_NOW, code: 'hidden' });
  const [{ rows: rooms }, { rows: used }, { rows: rules }, { rows: photos }] = await Promise.all([
    query('select id, beds, fee from hostel_rooms where hostel_id = $1 order by position, id', [h.id]),
    query('select room_id from hostel_students where hostel_id = $1 and left_at is null and room_id is not null', [h.id]),
    query('select text from hostel_rules where hostel_id = $1 order by position, id limit 4', [h.id]),
    query('select beds, slot, use, url from hostel_photos where hostel_id = $1 order by position, id', [h.id]),
  ]);
  // one room type per room size: the first room's fee, beds still free, and its pictures
  const sizes = [...new Set(rooms.map((r) => r.beds))].sort((a, b) => a - b);
  const types = sizes.map((n) => {
    const rr = rooms.filter((r) => r.beds === n);
    const free = rr.reduce((a, r) => a + r.beds, 0) - used.filter((u) => rr.some((r) => String(r.id) === String(u.room_id))).length;
    const pic = (slot) => photos.find((p) => p.beds === n && p.slot === slot);
    return {
      beds: n,
      fee: num(rr[0].fee),
      free,
      bed: pic('bed')?.url || '',
      kitchen: pic('kitchen')?.url || '',
      bath: pic('bath')?.url || '',
      kitchenUse: pic('kitchen')?.use || 'shared',
      bathUse: pic('bath')?.use || 'shared',
    };
  });
  res.json({
    hostel: {
      slug: h.slug,
      name: h.name,
      campus: h.campus,
      color: h.color,
      grad: h.grad,
      logo_url: h.logo_url,
      pics: photos.filter((p) => p.slot === 'hostel' && p.url).map((p) => p.url),
      rules: rules.map((r) => r.text),
      types,
      pending: h.pending,
      rating: (await reviewsReady()) ? await summaryOf('hostel', h.id) : null,
    },
  });
});

// POST /api/hostels/public/:slug/requests: a student asks for a bed; asking again updates the request
router.post('/public/:slug/requests', async (req, res) => {
  const h = await bySlug(req.params.slug);
  if (!h) return res.status(404).json({ error: 'This hostel page does not exist.' });
  if (h.pending) return res.status(409).json({ error: 'This hostel is waiting for the owner to approve it' });
  const b = req.body || {};
  const name = clean(b.name, 60);
  const phone = cleanPhone(b.phone);
  const beds = Number(b.beds);
  if (!name) return res.status(400).json({ error: 'Enter your full name' });
  if (!phone) return res.status(400).json({ error: 'Enter a 10-digit phone number starting with 0' });
  const { rows: sizes } = await query('select 1 from hostel_rooms where hostel_id = $1 and beds = $2 limit 1', [h.id, beds]);
  if (!sizes.length) return res.status(400).json({ error: 'Pick a room type' });
  if (await phoneTaken(h.id, phone)) return res.status(409).json({ error: 'This number already has a bed in this hostel' });
  const { rows: open } = await query('select count(*)::int as n from hostel_requests where hostel_id = $1', [h.id]);
  if (open[0].n >= 200)
    return res.status(429).json({
      error: 'This hostel has too many requests right now. Try again later.',
    });
  await query(
    `insert into hostel_requests (hostel_id, name, phone, beds) values ($1, $2, $3, $4)
     on conflict (hostel_id, phone) do update set name = excluded.name, beds = excluded.beds, created_at = now()`,
    [h.id, name, phone, beds],
  );
  pushHostelStaff(h.id, { from: fromHostel(h), body: `New bed request: ${name} asked for a bed.`, url: '/hostel', tag: 'bed-request' });
  res.status(201).json({ ok: true, name: h.name });
});

// the bed request this route is about, or a 404
const requestOf = async (req, res) => {
  const { rows } = await query('select * from hostel_requests where hostel_id = $1 and id::text = $2', [req.params.id, req.params.rid]);
  if (!rows.length) res.status(404).json({ error: 'That request was already answered.' });
  return rows[0];
};

// POST /api/hostels/:id/requests/:rid/accept: give the student a free bed of the type they asked for (any free bed if none), with the join SMS
router.post('/:id/requests/:rid/accept', requireUser(), idOk, staffOnly, allow('add'), notPaused, async (req, res) => {
  const q = await requestOf(req, res);
  if (!q) return;
  if (await phoneTaken(req.params.id, q.phone)) {
    await query('delete from hostel_requests where id = $1', [q.id]);
    return res.status(409).json({
      error: 'This number is already in the hostel',
      hostel: await load(req.params.id, req),
    });
  }
  const free = await freeBedsOf(pool, req.params.id);
  const fb = free.find((b) => b.beds === q.beds) || free[0];
  if (!fb) return res.status(400).json({ error: 'No free bed' });
  try {
    await query('insert into hostel_students (hostel_id, room_id, bed, name, phone, fee, sent_to) values ($1, $2, $3, $4, $5, $6, $5)', [
      req.params.id,
      fb.room_id,
      fb.bed,
      q.name,
      q.phone,
      fb.fee,
    ]);
  } catch (e) {
    if (e.code === '23505') return res.status(409).json({ error: 'That bed was just taken. Try again.' });
    throw e;
  }
  await query('delete from hostel_requests where id = $1', [q.id]);
  await sendSms(q.phone, joinText(await hostelRow(req.params.id), { name: q.name, bed: fb.bed }, fb.room));
  res.json({
    hostel: await load(req.params.id, req),
    room: fb.room,
    bed: fb.bed,
  });
});

// POST /api/hostels/:id/requests/:rid/decline: say no; the student gets an SMS
router.post('/:id/requests/:rid/decline', requireUser(), idOk, staffOnly, async (req, res) => {
  const q = await requestOf(req, res);
  if (!q) return;
  const h = await hostelRow(req.params.id);
  await query('delete from hostel_requests where id = $1', [q.id]);
  await sendSms(q.phone, `AGENTX: ${q.name.split(' ')[0]}, ${h.name} has no bed for you this time. Find another hostel on myagentxrent.com.`);
  res.json({ hostel: await load(req.params.id, req) });
});

// PUT /api/hostels/:id/look: the logo and the hostel's colour (Page and QR, manager only); only what is sent changes
router.put('/:id/look', requireUser(), idOk, staffOnly, managerOnly('change the look'), proOnly('Your own look'), async (req, res) => {
  const b = req.body || {};
  if ('color' in b) {
    const grad = b.grad || '';
    if (!COLOR.test(b.color) || (grad && !GRAD.test(grad))) return res.status(400).json({ error: 'Pick one of the colours' });
    await query('update hostels set color = $2, grad = $3 where id = $1', [req.params.id, b.color, grad]);
  }
  if ('logo' in b) {
    const url = isOurFile(b.logo) ? b.logo : null;
    await query('update hostels set logo_url = $2 where id = $1', [req.params.id, url]);
  }
  res.json({ hostel: await load(req.params.id, req) });
});

export default router;

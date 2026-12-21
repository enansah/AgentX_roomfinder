import { Router } from 'express';
import { pool, query } from '../db.js';
import { cleanPhone } from '../lib/phone.js';
import { sendCode, checkCode } from '../lib/codes.js';
import { startSession } from '../lib/session.js';
import { sendSms } from '../lib/sms.js';
import { firstName } from '../lib/rent.js';

// Join here: a tenant a landlord invited (or whose request was accepted) joins AGENTX with their phone number
const router = Router();

// the invite for this number, or an error the tenant can act on
async function inviteFor(phoneIn) {
  const phone = cleanPhone(phoneIn);
  if (!phone) return { error: 'Enter the 10-digit number your landlord has for you' };
  const { rows } = await query(
    `select t.id, t.name, t.phone, t.room, t.rent, to_char(t.start_month, 'YYYY-MM-DD') as start, t.paid_months, t.user_id, t.link_until,
            t.link_until is not null and t.link_until < now() as expired,
            (select q.accepted_at from room_requests q where q.tenant_id = t.id limit 1) as accepted_at,
            u.name as landlord, coalesce(u.phone, u.email) as landlord_phone, u.verified as landlord_verified
       from tenants t join users u on u.id = t.landlord_id
      where t.phone = $1 and t.left_at is null and (t.invited_at is not null or t.link_until is not null)
      order by (t.user_id is null) desc, t.created_at desc`,
    [phone],
  );
  const t = rows[0];
  if (!t) return { error: 'No invite for this number yet. Ask your landlord to send one from AGENTX.' };
  if (t.user_id) return { error: 'This number has already joined. Use Sign in instead.' };
  if (t.expired) return { error: 'This link has expired. Ask the landlord to send a new one.' };
  return { t, phone };
}

// what the tenant sees on "is this your room?"
function card(t) {
  const [y, m] = t.start.split('-').map(Number);
  const booked = !!t.link_until;
  return {
    first: firstName(t.name),
    landlord: t.landlord,
    verified: t.landlord_verified,
    room: t.room,
    rent: t.rent,
    booked,
    // booked: accepted on / link works until. Invited: moved in / rent paid until.
    since: booked ? t.accepted_at || new Date() : new Date(Date.UTC(y, m - 1, 1)),
    until: booked ? t.link_until : new Date(Date.UTC(y, m - 1 + t.paid_months, 1) - 864e5),
  };
}

// POST /api/join/find: step 1, find the invite
router.post('/find', async (req, res) => {
  const f = await inviteFor(req.body?.phone);
  if (f.error) return res.status(400).json({ error: f.error });
  res.json({ invite: card(f.t) });
});

// POST /api/join/code: step 2, "Yes, this is my room" texts a code
router.post('/code', async (req, res) => {
  const f = await inviteFor(req.body?.phone);
  if (f.error) return res.status(400).json({ error: f.error });
  const out = await sendCode(f.phone, 'join');
  if (out.error) return res.status(out.status).json({ error: out.error });
  res.json(out);
});

// POST /api/join/wrong: "Something is not right" asks the landlord to check
router.post('/wrong', async (req, res) => {
  const f = await inviteFor(req.body?.phone);
  if (f.error) return res.status(400).json({ error: f.error });
  await sendSms(f.t.landlord_phone, `${f.t.name} says the details of their AGENTX invite are not right. Check their room and rent, then send the invite again.`);
  res.json({ ok: true, landlord: firstName(f.t.landlord) });
});

// POST /api/join/verify: step 3, check the code, make the account (or add the tenant side) and sign in
router.post('/verify', async (req, res) => {
  const f = await inviteFor(req.body?.phone);
  if (f.error) return res.status(400).json({ error: f.error });
  const bad = await checkCode(f.phone, 'join', String(req.body.code || '').trim());
  if (bad) return res.status(400).json({ error: bad });

  const db = await pool.connect();
  let userId;
  try {
    await db.query('begin');
    const { rows: old } = await db.query('select id, role from users where phone = $1', [f.phone]);
    if (old.length) {
      userId = old[0].id;
      if (old[0].role === 'landlord') await db.query("update users set role = 'both' where id = $1", [userId]);
    } else {
      const { rows } = await db.query("insert into users (phone, name, role) values ($1, $2, 'tenant') returning id", [f.phone, f.t.name]);
      userId = rows[0].id;
    }
    await db.query('update tenants set user_id = $1 where id = $2', [userId, f.t.id]);
    await db.query('commit');
  } catch (e) {
    await db.query('rollback');
    throw e;
  } finally {
    db.release();
  }
  const sides = await startSession(res, userId, 'homes', req);
  const { rows } = await query('select id, phone, name, role, photo_url, verified from users where id = $1', [userId]);
  res.json({ user: { ...rows[0], sides } });
});

export default router;

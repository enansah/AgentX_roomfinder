import { Router } from 'express';
import { checkIds } from '../lib/ids.js';
import { query } from '../db.js';
import { fileLink } from './files.js';
import { cleanPhone } from '../lib/phone.js';
import { sendCode, checkCode } from '../lib/codes.js';
import { currentUser } from '../lib/session.js';
import { sendSms } from '../lib/sms.js';
import { firstName } from '../lib/rent.js';
import { landlordOnline } from '../lib/realtime.js';
import { isPaused } from '../lib/plan.js';
import { pushAllStaff, sendPush } from '../lib/push.js';
import { countsChanged } from '../lib/helpLive.js';
import { ratingCol } from '../lib/reviews.js';

// Find a room: the public map and room pages. No sign-in needed.
const router = checkIds(Router());

// room ids are numbers; anything else is "not found"
router.param('id', (req, res, next, id) => (/^\d+$/.test(id) ? next() : res.status(404).json({ error: 'Room not found.' })));

// rooms tenants can see: not removed and not hidden by the staff after a report. A landlord's unpaid plan doesn't
// take their rooms off the map: their account is read only instead (see lib/plan.js)
const LIVE = `r.removed_at is null and r.hidden_at is null and r.lat is not null`;

// GET /api/rooms: every live room with what the map, list and room card need
router.get('/', async (req, res) => {
  const { rows } = await query(
    `select r.id, r.region, r.area, r.lat, r.lng, r.gps_address, r.type, r.price, r.rooms_count, r.advance_months,
            r.water, r.meter, r.washroom, r.kitchen, r.landlord_on_site, r.near, r.created_at,
            (r.boosted_until is not null and r.boosted_until > now()) as boosted,
            array(select p.url from room_photos p where p.room_id = r.id and p.kind = 'room' order by p.position limit 3) as pics,
            (select count(*)::int from tenants t where t.room_id = r.id and t.left_at is null) as rented,
            ${await ratingCol('landlord_id', 'r.landlord_id')}
       from rooms r join users u on u.id = r.landlord_id
      where ${LIVE}
      order by r.created_at desc`,
  );
  res.set('Cache-Control', 'public, max-age=30');
  res.json({ rooms: rows });
});

// GET /api/rooms/:id: one live room with photos, landlord and agreement (the tenant room page)
router.get('/:id', async (req, res) => {
  const { rows } = await query(
    `select r.id, r.region, r.area, r.lat, r.lng, r.gps_address, r.type, r.size, r.price, r.advance_months, r.agreement_months, r.rooms_count,
            r.water, r.meter, r.washroom, r.kitchen, r.landlord_on_site, r.road, r.agreement_url, r.near,
            (r.boosted_until is not null and r.boosted_until > now()) as boosted,
            u.name as landlord, u.verified as landlord_verified, u.last_seen as landlord_seen, r.landlord_id,
            ${await ratingCol('landlord_id', 'r.landlord_id')}
       from rooms r join users u on u.id = r.landlord_id
      where r.id = $1 and ${LIVE}`,
    [req.params.id],
  );
  if (!rows.length) return res.status(404).json({ error: 'This room is no longer on AGENTX.' });
  const { landlord_id, ...room } = rows[0];
  const photos = await query(
    "select kind, url from room_photos where room_id = $1 order by array_position(array['room','kitchen','washroom','compound'], kind), position",
    [room.id],
  );
  const agr = room.agreement_url
    ? (await query("select id, url, mime from uploads where user_id = $1 and url = $2 and kind = 'agreement' limit 1", [landlord_id, room.agreement_url])).rows[0]
    : null;
  // a private agreement opens through the checked address; its stored address is never sent
  if (agr) agr.url = fileLink(agr.id, agr.url);
  room.agreement_url = agr?.url || null;
  const rented = await query('select count(*)::int as n from tenants where room_id = $1 and left_at is null', [room.id]);
  const me = await currentUser(req);
  const watching = me ? (await query('select 1 from room_watches where room_id = $1 and user_id = $2', [room.id, me.id])).rows.length > 0 : false;
  res.json({ room: { ...room, watching, mine: !!me && String(me.id) === String(landlord_id), landlord_online: await landlordOnline(landlord_id), photos: photos.rows, agreement: agr || null, rented: rented.rows[0].n } });
});

// POST /api/rooms/:id/watch: "Tell me when it's free" on or off (signed-in users; the SMS goes to their phone)
router.post('/:id/watch', async (req, res) => {
  const me = await currentUser(req);
  if (!me) return res.status(401).json({ error: 'Please sign in first.' });
  const { rows } = await query('select id, landlord_id from rooms where id = $1 and removed_at is null and hidden_at is null', [req.params.id]);
  if (!rows.length) return res.status(404).json({ error: 'This room is no longer on AGENTX.' });
  if (String(rows[0].landlord_id) === String(me.id)) return res.status(400).json({ error: 'This is your own room.' });
  const off = await query('delete from room_watches where room_id = $1 and user_id = $2', [rows[0].id, me.id]);
  if (!off.rowCount) await query('insert into room_watches (room_id, user_id) values ($1, $2) on conflict do nothing', [rows[0].id, me.id]);
  res.json({ watching: !off.rowCount });
});

// the reasons a tenant can pick when reporting a listing (same as the prototype)
export const REASONS = ['The price is different', 'The photos are not of this room', 'The location is wrong', 'The room is already taken', 'An agent asked me for money', 'I think this is a scam', 'Something else'];

// a live room with what booking needs, or null
async function bookable(id) {
  const { rows } = await query(
    `select r.id, r.type, r.area, r.price, r.rooms_count, r.landlord_id, u.name as landlord, u.phone as landlord_phone, u.email as landlord_email,
            (select count(*)::int from tenants t where t.room_id = r.id and t.left_at is null) as rented
       from rooms r join users u on u.id = r.landlord_id where r.id = $1 and ${LIVE}`,
    [id],
  );
  return rows[0] || null;
}

// check a booking or "I've moved in" request; returns { error, status } or { room, name, phone, kind, me }
async function checkRequest(req) {
  const me = await currentUser(req);
  const b = req.body || {};
  const kind = b.kind === 'movein' ? 'movein' : 'book';
  // signed in: we already know who they are
  const name = me ? me.name : String(b.name || '').trim().replace(/\s+/g, ' ');
  // an account with no number asks with its email: the request, the tenant record and every message use it instead
  const phone = me ? me.phone || me.email : cleanPhone(b.phone);
  const room = await bookable(req.params.id);
  if (!room) return { status: 404, error: 'This room is no longer on AGENTX.' };
  if (me && String(me.id) === String(room.landlord_id)) return { status: 400, error: 'This is your own room.' };
  if (name.split(' ').length < 2) return { status: 400, error: 'Enter your first and last name' };
  if (name.length > 80) return { status: 400, error: 'That name is too long.' };
  if (!phone) return { status: 400, error: 'Enter a 10-digit phone number, like 024 123 4567' };
  if (room.rented >= room.rooms_count) return { status: 400, error: 'All rooms here are taken right now.' };
  // already a tenant here, or already asked
  const { rows: t } = await query('select user_id from tenants where room_id = $1 and (phone = $2 or user_id = $3) and left_at is null', [room.id, phone, me?.id || null]);
  if (t.length) return { status: 400, error: t[0].user_id ? 'You are already a tenant in this room.' : 'The landlord already accepted you. Use the link we texted you to join.' };
  const { rows: q } = await query('select 1 from room_requests where room_id = $1 and (phone = $2 or user_id = $3) and tenant_id is null', [room.id, phone, me?.id || null]);
  if (q.length) return { status: 400, error: `You already asked for this room. We will ${phone.includes('@') ? 'email' : 'text'} you when the landlord answers.` };
  return { room, name, phone, kind, me };
}

// POST /api/rooms/:id/request/code: check the details, then text a code (not needed when signed in)
router.post('/:id/request/code', async (req, res) => {
  const c = await checkRequest(req);
  if (c.error) return res.status(c.status).json({ error: c.error });
  if (c.me) return res.json({ signedIn: true });
  const out = await sendCode(c.phone, 'book');
  if (out.error) return res.status(out.status).json({ error: out.error });
  res.json(out);
});

// POST /api/rooms/:id/request: book the room, or say you moved in. The landlord accepts or declines.
router.post('/:id/request', async (req, res) => {
  const c = await checkRequest(req);
  if (c.error) return res.status(c.status).json({ error: c.error });
  if (!c.me) {
    const bad = await checkCode(c.phone, 'book', String(req.body.code || '').trim());
    if (bad) return res.status(400).json({ error: bad });
  }
  await query('insert into room_requests (room_id, landlord_id, name, phone, kind, user_id) values ($1, $2, $3, $4, $5, $6)', [
    c.room.id,
    c.room.landlord_id,
    c.name,
    c.phone,
    c.kind,
    c.me ? c.me.id : null,
  ]);
  // tell the landlord (inline for now; goes on the pg-boss queue later)
  const what = c.kind === 'movein' ? 'says they moved into' : 'wants to book';
  const answer = (await isPaused(c.room.landlord_id)) ? 'Pay your plan on AGENTX to accept or decline.' : 'Open AGENTX to accept or decline.';
  await sendSms(c.room.landlord_phone || c.room.landlord_email, `${c.name} ${what} your ${c.room.type} in ${c.room.area}. ${answer}`);
  sendPush('user', c.room.landlord_id, { title: c.kind === 'movein' ? 'Someone moved in' : 'New booking request', body: `${c.name} ${what} your ${c.room.type} in ${c.room.area}.`, url: '/landlord', tag: 'request' });
  res.status(201).json({ ok: true, first: firstName(c.name), landlord: c.room.landlord, phone: c.phone });
});

// POST /api/rooms/:id/report: report a listing (an account is not needed)
router.post('/:id/report', async (req, res) => {
  const me = await currentUser(req);
  const reason = String(req.body?.reason || '');
  const note = String(req.body?.note || '').trim().slice(0, 500);
  if (!REASONS.includes(reason)) return res.status(400).json({ error: "Pick what's wrong with this room." });
  const { rows } = await query('select id, hidden_at from rooms where id = $1', [req.params.id]);
  if (!rows.length) return res.status(404).json({ error: 'This room is no longer on AGENTX.' });
  // a room the staff already hid: the report is done straight away
  const done = !!rows[0].hidden_at;
  await query('insert into reports (room_id, user_id, reason, note, status, outcome, done_at) values ($1, $2, $3, $4, $5, $6, $7)', [
    rows[0].id,
    me ? me.id : null,
    reason,
    note || null,
    done ? 'done' : 'open',
    done ? 'hidden' : null,
    done ? new Date() : null,
  ]);
  if (!done) {
    countsChanged();
    pushAllStaff({ title: 'New room report', body: reason, url: process.env.STAFF_URL ? '/reports' : '/staff/reports', tag: 'report-' + rows[0].id }).catch(() => {});
  }
  res.status(201).json({ ok: true });
});

export default router;

import crypto from 'node:crypto';
import { Router } from 'express';
import { query, pool } from '../db.js';
import { requireUser } from '../lib/session.js';
import { checkIds } from '../lib/ids.js';
import { checkRoom, GPS_RE } from '../lib/roomRules.js';
import { cleanPhone } from '../lib/phone.js';
import { inGhana } from '../lib/ghana.js';
import { pausedStop } from '../lib/plan.js';
import { sendSms } from '../lib/sms.js';
import { sendPush } from '../lib/push.js';
import { emitTo } from '../lib/realtime.js';
import { APP_URL } from '../lib/rent.js';
import { LINK_DAYS, MAX_SMS, MAX_SMS_DAY, askState, closeAsk } from '../lib/roomAsks.js';
import { ownFiles } from './landlordRooms.js';
import { keepFile, rawFile, tooBig } from './uploads.js';
import { fileLink } from './files.js';

// The landlord isn't at the house: they fill in the room, and someone there gets a link to add the location
// and, if asked, the photos. The landlord then checks it and publishes (POST /api/landlord/rooms with ask: id).
const SLOTS = ['room', 'kitchen', 'washroom', 'compound'];
const MAX_ROOM = 3;
const MAX_UPLOADS = 20; // through one link
const MAX_OPEN = 10; // rooms waiting at once, for each landlord
const newToken = () => crypto.randomBytes(12).toString('base64url');
const linkOf = (a) => `${APP_URL}/house/${a.token}`;
const clean = (v, n) => String(v || '').replace(/[\p{C}<>]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, n);

// ---------- the landlord's side ----------
const router = checkIds(Router());
router.use(requireUser('landlord'));

const mineSql = 'select * from room_asks where id = $1 and landlord_id = $2 and closed_at is null';
const mine = async (req) => (await query(mineSql, [req.params.id, req.user.id])).rows[0];
const gone = (res) => res.status(404).json({ error: 'This room is no longer waiting. Look in My rooms.' });

// the landlord's own photos and the ones that came through the link, together
function allPhotos(a) {
  const own = a.form.photos || {};
  const got = a.sent_at ? a.photos : {};
  return {
    room: [...(got.room || []), ...(own.room || [])].slice(0, MAX_ROOM),
    ...Object.fromEntries(SLOTS.slice(1).map((k) => [k, got[k] || own[k] || null])),
  };
}

// one waiting room as My rooms shows it
const card = (a) => ({
  id: a.id,
  state: askState(a),
  type: a.form.type,
  region: a.form.region,
  price: a.form.price,
  name: a.helper_name,
  photos: a.wants_photos,
  cover: allPhotos(a).room[0]?.url || null,
  link: askState(a) === 'waiting' ? linkOf(a) : null,
  texts: Math.max(0, MAX_SMS - a.sms_count),
  expires_at: a.expires_at,
});

// text the link; returns true when it went. Never more than 3 for a room or 10 a day for a landlord
async function textLink(a, landlord) {
  // counted first, so two quick taps can't send more
  const { rowCount } = await query(
    `update room_asks set sms_count = sms_count + 1 where id = $1 and sms_count < $2
       and (select coalesce(sum(b.sms_count), 0) from room_asks b where b.landlord_id = $3 and b.created_at > now() - interval '1 day') < $4`,
    [a.id, MAX_SMS, landlord.id, MAX_SMS_DAY],
  );
  if (!rowCount) return false;
  const job = a.wants_photos ? 'set the location and add photos of' : 'set the location of';
  return sendSms(a.helper_phone, `${clean(landlord.name, 40) || 'A landlord'} asks you to ${job} a room on AGENTX. Stand at the house and open ${linkOf(a)}`);
}

// check the form (without what the other person adds) and who that person is
async function readAsk(req, res) {
  const b = req.body || {};
  const name = clean(b.helper?.name, 40);
  const phone = cleanPhone(b.helper?.phone);
  const photos = b.helper?.photos === true;
  if (name.length < 2) return void res.status(400).json({ error: 'Enter the name of the person at the house' });
  if (!phone) return void res.status(400).json({ error: "Enter the person's Ghana number, like 024 123 4567" });
  if (phone === req.user.phone) return void res.status(400).json({ error: "That is your own number. Enter the number of the person at the house" });
  const { problems, room } = checkRoom(b, { place: true, photos });
  if (problems.length) return void res.status(400).json({ error: problems[0], problems });
  const files = await ownFiles(req.user.id, b);
  if (files.error) return void res.status(400).json({ error: files.error });
  const of = (k) => files.photos.filter((p) => p.kind === k).map((p) => ({ id: String(p.id), url: p.url }));
  const { lat, lng, ...rest } = room; // eslint-disable-line no-unused-vars
  const form = {
    ...rest,
    gps: room.gps || '',
    onSite: room.onSite ? 'yes' : 'no',
    photos: { room: of('room'), kitchen: of('kitchen')[0], washroom: of('washroom')[0], compound: of('compound')[0] },
    agreement: files.agreement ? String(files.agreement.id) : null,
  };
  return { name, phone, photos, form };
}

// GET /api/landlord/asks: the rooms waiting for someone at the house, and the ones ready to publish
router.get('/', async (req, res) => {
  const { rows } = await query('select * from room_asks where landlord_id = $1 and closed_at is null order by created_at desc', [req.user.id]);
  res.json({ asks: rows.map(card) });
});

// GET /api/landlord/asks/:id: the form as it was filled in, with what the person sent
router.get('/:id', async (req, res) => {
  const a = await mine(req);
  if (!a) return gone(res);
  const f = a.form;
  const agr = f.agreement ? (await query("select id, url from uploads where id = $1 and user_id = $2 and kind = 'agreement'", [f.agreement, req.user.id])).rows[0] : null;
  res.json({
    ask: {
      ...card(a),
      phone: (askState(a) === 'waiting' && a.helper_phone) || '', // forgotten once the link ends
      form: {
        ...f,
        gps: (a.sent_at && a.gps) || f.gps,
        photos: allPhotos(a),
        agreement: agr ? { id: agr.id, url: fileLink(agr.id, agr.url) } : null,
      },
      pin: a.sent_at && a.lat != null ? { lat: a.lat, lng: a.lng } : null,
    },
  });
});

// POST /api/landlord/asks: save a new room and send its link
router.post('/', async (req, res) => {
  if (!req.user.verified) return res.status(403).json({ error: 'Finish verifying before you list a room. Tenants trust verified landlords.' });
  if (await pausedStop(req, res)) return;
  const v = await readAsk(req, res);
  if (!v) return;
  const { rows: open } = await query('select count(*)::int as n from room_asks where landlord_id = $1 and closed_at is null', [req.user.id]);
  if (open[0].n >= MAX_OPEN) return res.status(400).json({ error: `You have ${MAX_OPEN} rooms waiting already. Publish or remove some first.` });
  const { rows } = await query(
    `insert into room_asks (landlord_id, token, form, helper_name, helper_phone, wants_photos, expires_at)
     values ($1, $2, $3, $4, $5, $6, now() + make_interval(days => $7)) returning *`,
    [req.user.id, newToken(), JSON.stringify(v.form), v.name, v.phone, v.photos, LINK_DAYS],
  );
  const texted = await textLink(rows[0], req.user);
  res.status(201).json({ id: rows[0].id, texted });
});

// PUT /api/landlord/asks/:id: the landlord changed something, or asks again. A new person, or asking again after the
// first one finished, gets a new link and starts from nothing; the same person keeps the link and what they did so far
router.put('/:id', async (req, res) => {
  const a = await mine(req);
  if (!a) return gone(res);
  if (await pausedStop(req, res)) return;
  const v = await readAsk(req, res);
  if (!v) return;
  const same = askState(a) === 'waiting' && a.helper_phone === v.phone;
  // photos that came through the old link and the landlord kept are now in the form
  const { rows } = await query(
    `update room_asks set form = $2, helper_name = $3, helper_phone = $4, wants_photos = $5, token = $6,
            lat = case when $7 then lat end, lng = case when $7 then lng end, gps = case when $7 then gps end,
            photos = case when $7 then photos else '{}' end, uploads = case when $7 then uploads else 0 end,
            sent_at = null, expires_at = now() + make_interval(days => $8), updated_at = now()
      where id = $1 and closed_at is null returning *`,
    [a.id, JSON.stringify(v.form), v.name, v.phone, v.photos, same ? a.token : newToken(), same, LINK_DAYS],
  );
  if (!rows.length) return gone(res);
  const texted = await textLink(rows[0], req.user);
  res.json({ id: a.id, texted });
});

// POST /api/landlord/asks/:id/send: text the same link again (it stays open 3 more days)
router.post('/:id/send', async (req, res) => {
  const a = await mine(req);
  if (!a) return gone(res);
  if (await pausedStop(req, res)) return;
  if (askState(a) !== 'waiting') return res.status(400).json({ error: 'This link has ended. Tap Ask again.' });
  if (a.sms_count >= MAX_SMS) return res.status(400).json({ error: `You have sent ${MAX_SMS} texts for this room. Copy the link and send it yourself.` });
  if (!(await textLink(a, req.user))) return res.status(502).json({ error: 'The text did not go. Copy the link and send it yourself.' });
  await query('update room_asks set expires_at = now() + make_interval(days => $2), updated_at = now() where id = $1', [a.id, LINK_DAYS]);
  res.json({ ok: true });
});

// DELETE /api/landlord/asks/:id: cancel it; the link stops working
router.delete('/:id', async (req, res) => {
  if (!(await closeAsk(pool, req.params.id, req.user.id))) return gone(res);
  res.json({ ok: true });
});

export default router;

// ---------- the link: someone at the house, with no account ----------
export const house = Router();

// the link must still be open; the token is the only key
house.param('token', async (req, res, next, token) => {
  try {
    const { rows } = /^[\w-]{16}$/.test(token)
      ? await query('select a.*, u.name as landlord from room_asks a join users u on u.id = a.landlord_id where a.token = $1 and a.closed_at is null', [token])
      : { rows: [] };
    const a = rows[0];
    if (!a || askState(a) === 'ended') return res.status(404).json({ error: 'This link has ended. Ask the landlord to send you a new one.', code: 'ended' });
    // already sent: the page only says thank you
    if (a.sent_at && req.method !== 'GET') return res.status(400).json({ error: 'You have already sent this. The landlord has it now.', code: 'sent' });
    req.ask = a;
    next();
  } catch (e) {
    next(e);
  }
});

// GET /api/house/:token: whose room it is and what is asked. Never the rent, the landlord's number or the agreement
house.get('/:token', (req, res) => {
  const a = req.ask;
  res.set('Cache-Control', 'no-store');
  if (a.sent_at) return res.json({ done: true, landlord: a.landlord, name: a.helper_name });
  res.json({
    landlord: a.landlord,
    name: a.helper_name,
    type: a.form.type,
    region: a.form.region,
    wantsPhotos: a.wants_photos,
    wantsGps: !a.form.gps,
    pin: a.lat != null ? { lat: a.lat, lng: a.lng } : null,
    photos: a.wants_photos ? a.photos : {},
  });
});

// POST /api/house/:token/pin { lat, lng }: where the person is standing; must be in Ghana
house.post('/:token/pin', async (req, res) => {
  const { lat, lng } = req.body || {};
  if (!inGhana(lat, lng)) return res.status(400).json({ error: 'You are not in Ghana right now. Open this link at the house, then tap again.', code: 'abroad' });
  await query('update room_asks set lat = $2, lng = $3, updated_at = now() where id = $1 and sent_at is null', [req.ask.id, lat, lng]);
  res.json({ pin: { lat, lng } });
});

// add or take off one photo, holding the row so two uploads at once don't lose one; returns the photos
async function changePhotos(id, change) {
  const db = await pool.connect();
  try {
    await db.query('begin');
    const { rows } = await db.query('select photos from room_asks where id = $1 and sent_at is null and closed_at is null for update', [id]);
    const photos = rows.length ? change(rows[0].photos) : null;
    if (photos) await db.query('update room_asks set photos = $2, updated_at = now() where id = $1', [id, JSON.stringify(photos)]);
    await db.query('commit');
    return photos;
  } catch (e) {
    await db.query('rollback');
    throw e;
  } finally {
    db.release();
  }
}

// POST /api/house/:token/photo?slot=room|kitchen|washroom|compound: one photo, kept as the landlord's own file.
// Saved at once, so nothing is lost if the phone closes the page while the camera is open
house.post('/:token/photo', rawFile, async (req, res) => {
  const a = req.ask;
  const slot = req.query.slot;
  if (!a.wants_photos || !SLOTS.includes(slot)) return res.status(400).json({ error: 'No photo is needed here.' });
  if (slot === 'room' && (a.photos.room || []).length >= MAX_ROOM) return res.status(400).json({ error: `${MAX_ROOM} room photos are enough.` });
  const { rowCount } = await query('update room_asks set uploads = uploads + 1 where id = $1 and uploads < $2', [a.id, MAX_UPLOADS]);
  if (!rowCount) return res.status(400).json({ error: 'That is the most photos this link can take. Tap Send.' });
  const file = await keepFile(req.body, { kind: 'photo', user: { id: a.landlord_id }, hash: req.query.dh });
  if (file.error) return res.status(file.status).json({ error: file.error });
  const up = { id: String(file.id), url: file.url };
  const photos = await changePhotos(a.id, (p) => (slot === 'room' ? { ...p, room: [...(p.room || []), up].slice(0, MAX_ROOM) } : { ...p, [slot]: up }));
  if (!photos) return res.status(400).json({ error: 'You have already sent this. The landlord has it now.', code: 'sent' });
  res.json({ photos, url: up.url });
});

// POST /api/house/:token/drop { id }: take a photo off again
house.post('/:token/drop', async (req, res) => {
  const id = String(req.body?.id || '');
  const photos = await changePhotos(req.ask.id, (p) =>
    Object.fromEntries(Object.entries(p).map(([k, v]) => [k, Array.isArray(v) ? v.filter((x) => x.id !== id) : v?.id === id ? null : v])),
  );
  res.json({ photos: photos || {} });
});

// POST /api/house/:token/send { gps }: all done. The link closes, the number is forgotten and the landlord is told
house.post('/:token/send', async (req, res) => {
  const a = req.ask;
  const gps = String(req.body?.gps || '').trim().toUpperCase();
  if (a.lat == null) return res.status(400).json({ error: 'Stand at the house and tap Use my current location' });
  if (!a.form.gps && !gps) return res.status(400).json({ error: 'Enter the GPS address on the house, like GA-123-4567' });
  if (gps && !GPS_RE.test(gps)) return res.status(400).json({ error: 'Enter the GPS address like GA-123-4567' });
  if (a.wants_photos && !(a.photos.room || []).length) return res.status(400).json({ error: 'Add a photo of the room' });
  const { rowCount } = await query('update room_asks set sent_at = now(), gps = $2, helper_phone = null, updated_at = now() where id = $1 and sent_at is null and closed_at is null', [
    a.id,
    gps || null,
  ]);
  if (!rowCount) return res.status(400).json({ error: 'You have already sent this. The landlord has it now.', code: 'sent' });
  res.json({ ok: true });

  // tell the landlord: a text (or email abroad), a phone alert, and My rooms if it's open
  const what = a.wants_photos ? 'the location and photos' : 'the location';
  const { rows } = await query('select coalesce(phone, email) as phone from users where id = $1', [a.landlord_id]);
  emitTo(a.landlord_id, 'ask', { id: String(a.id) });
  sendPush('user', a.landlord_id, { title: 'Your room is ready to publish', body: `${a.helper_name} sent ${what}. Check it and publish.`, url: '/landlord/rooms', tag: 'ask' });
  sendSms(rows[0]?.phone, `${a.helper_name} sent ${what} of your room. Check it and publish on AGENTX: ${APP_URL}/landlord/rooms`).catch((e) => console.error(e));
});

house.use(tooBig);

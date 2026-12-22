import { Router } from 'express';
import { checkIds } from '../lib/ids.js';
import { query } from '../db.js';
import { cleanAnyPhone, cleanEmail } from '../lib/phone.js';
import { checkGoogle } from '../lib/google.js';
import { sendSms } from '../lib/sms.js';
import { sendCode, checkCode } from '../lib/codes.js';
import { requireUser, endSession } from '../lib/session.js';
import { removeFile } from '../lib/storage.js';
import { dropVoice } from '../lib/voice.js';
import { dropPushOf } from '../lib/push.js';
import { dropCardsOf } from '../lib/cards.js';
import { readPayout } from '../lib/payout.js';
import { badPayoutCode, payoutNotice, samePayout, sendPayoutCode } from '../lib/payoutCode.js';
import { REGIONS, TYPES } from '../lib/roomRules.js';
import { MAX_AREAS } from '../lib/roomAlerts.js';

const router = checkIds(Router());
router.use(requireUser());

// everything the Account page shows
async function accountFor(id) {
  const { rows } = await query(
    `select id, phone, email, google_id is not null as google, name, role, photo_url, verified, payout_kind, payout_network, payout_bank, payout_number, payout_name, notif_rent, notif_rooms, (to_jsonb(u) ->> 'notice_sms') is distinct from 'false' as notice_sms, card_number,
            to_jsonb(u) ->> 'id_status' as id_status, to_jsonb(u) ->> 'id_reason' as id_reason,
            (select count(*)::int from rooms r where r.landlord_id = u.id and r.removed_at is null) as rooms,
            (select count(*)::int from reports p where p.user_id = u.id) as reports,
            (select count(*)::int from tenants t where t.user_id = u.id and t.left_at is null) as rent
       from users u where id = $1`,
    [id],
  );
  const u = rows[0];
  return {
    user: { id: u.id, phone: u.phone, email: u.email, google: u.google, name: u.name, role: u.role, photo_url: u.photo_url, verified: u.verified },
    // the Ghana Card number with most digits hidden, like GHA-•••••6789-0
    card: u.card_number ? u.card_number.replace(/\d(?=\d{4})/g, '•') : null,
    // saved rooms stay on the phone, so the page counts those itself
    counts: { rooms: u.rooms, reports: u.reports, rent: u.rent },
    // the Ghana Card check: none, pending (staff are looking), approved or rejected (with the reason)
    id: { status: u.verified ? 'approved' : u.id_status || 'none', reason: u.id_status === 'rejected' ? u.id_reason : null },
    payout: u.payout_kind ? { kind: u.payout_kind, network: u.payout_network, bank: u.payout_bank, number: u.payout_number, name: u.payout_name } : null,
    notifs: { rent: u.notif_rent, rooms: u.notif_rooms, sms: u.notice_sms }, // sms: Payment notices by SMS (default on)
  };
}

// GET /api/account
router.get('/', async (req, res) => res.json(await accountFor(req.user.id)));

// GET /api/account/reports: listings this person reported, newest first
router.get('/reports', async (req, res) => {
  const { rows } = await query(
    `select p.id, p.reason, p.status, p.outcome, p.created_at, r.id as room_id, r.type, r.area
       from reports p left join rooms r on r.id = p.room_id where p.user_id = $1 order by p.created_at desc`,
    [req.user.id],
  );
  res.json({ reports: rows });
});

// PUT /api/account/profile: name and photo (photo = an uploaded photo's id, null to remove it, left out to keep it)
router.put('/profile', async (req, res) => {
  const name = String(req.body.name || '')
    .trim()
    .replace(/\s+/g, ' ');
  if (name.split(' ').length < 2 || name.length < 4) return res.status(400).json({ error: 'Enter your first name and surname.' });
  if (name.length > 80) return res.status(400).json({ error: 'That name is too long.' });

  let photo = req.user.photo_url;
  if (req.body.photo === null) photo = null;
  else if (req.body.photo !== undefined) {
    const { rows } = await query("select url from uploads where id = $1 and user_id = $2 and kind = 'photo'", [
      String(req.body.photo).replace(/\D/g, '') || 0,
      req.user.id,
    ]);
    if (!rows.length) return res.status(400).json({ error: 'The photo did not upload. Add it again.' });
    photo = rows[0].url;
  }
  await query('update users set name = $1, photo_url = $2 where id = $3', [name, photo, req.user.id]);
  res.json(await accountFor(req.user.id));
});

// POST /api/account/phone/code: send a code to the new number (Ghana by SMS, another country by WhatsApp)
router.post('/phone/code', async (req, res) => {
  const phone = cleanAnyPhone(req.body.phone);
  if (!phone) return res.status(400).json({ error: 'Enter your phone number. A Ghana number has 10 digits starting with 0.' });
  if (phone === req.user.phone) return res.status(400).json({ error: 'That is already your number.' });
  const { rows } = await query('select 1 from users where phone = $1', [phone]);
  if (rows.length) return res.status(409).json({ error: 'Another AGENTX account uses this number.' });

  const out = await sendCode(phone, 'phone');
  if (out.error) return res.status(out.status).json({ error: out.error });
  res.json(out);
});

// POST /api/account/phone: check the code, then add the number or switch the account to it
router.post('/phone', async (req, res) => {
  const phone = cleanAnyPhone(req.body.phone);
  if (!phone) return res.status(400).json({ error: 'Enter your phone number. A Ghana number has 10 digits starting with 0.' });
  const bad = await checkCode(phone, 'phone', String(req.body.code || '').trim());
  if (bad) return res.status(400).json({ error: bad });

  const { rowCount } = await query('update users set phone = $1 where id = $2 and not exists (select 1 from users where phone = $1)', [phone, req.user.id]);
  if (!rowCount) return res.status(409).json({ error: 'Another AGENTX account uses this number.' });
  // the old number (or the email) hears about it
  await sendSms(req.user.phone || req.user.email, 'The phone number on your AGENTX account was changed. If this was not you, chat with us in Help.');
  res.json(await accountFor(req.user.id));
});

// DELETE /api/account/phone: remove the number; only while an email (or Google) is left to sign in with
router.delete('/phone', async (req, res) => {
  const { rowCount } = await query('update users set phone = null where id = $1 and email is not null', [req.user.id]);
  if (!rowCount) return res.status(400).json({ error: 'Add Google or an email first, so you can still sign in.' });
  if (req.user.email) await sendSms(req.user.email, 'The phone number was removed from your AGENTX account. If this was not you, chat with us in Help.');
  res.json(await accountFor(req.user.id));
});

// POST /api/account/email/code: send a code to the email being added
router.post('/email/code', async (req, res) => {
  const email = cleanEmail(req.body.email);
  if (!email) return res.status(400).json({ error: 'Enter a real email address.' });
  if (email === req.user.email) return res.status(400).json({ error: 'That is already your email.' });
  if ((await query('select 1 from users where lower(email) = $1', [email])).rows.length)
    return res.status(409).json({ error: 'Another AGENTX account uses this email.' });
  const out = await sendCode(email, 'email');
  if (out.error) return res.status(out.status).json({ error: out.error });
  res.json(out);
});

// POST /api/account/email: check the code, then add the email or switch to it (a linked Google account stays linked)
router.post('/email', async (req, res) => {
  const email = cleanEmail(req.body.email);
  if (!email) return res.status(400).json({ error: 'Enter a real email address.' });
  const bad = await checkCode(email, 'email', String(req.body.code || '').trim());
  if (bad) return res.status(400).json({ error: bad });
  const { rowCount } = await query('update users set email = $1 where id = $2 and not exists (select 1 from users where lower(email) = $1)', [email, req.user.id]);
  if (!rowCount) return res.status(409).json({ error: 'Another AGENTX account uses this email.' });
  if (req.user.phone) await sendSms(req.user.phone, 'An email was added to your AGENTX account for sign-in codes. If this was not you, chat with us in Help.');
  res.json(await accountFor(req.user.id));
});

// DELETE /api/account/email: remove the email and Google; only while a phone number is left to sign in with
router.delete('/email', async (req, res) => {
  const { rowCount } = await query('update users set email = null, google_id = null where id = $1 and phone is not null', [req.user.id]);
  if (!rowCount) return res.status(400).json({ error: 'Add a phone number first, so you can still sign in.' });
  res.json(await accountFor(req.user.id));
});

// POST /api/account/google: link a Google account; its email becomes the account's email when there is none yet
router.post('/google', async (req, res) => {
  const g = await checkGoogle(req.body.credential);
  if (!g) return res.status(401).json({ error: 'Google sign-in did not work. Try again.' });
  const { rows: taken } = await query('select 1 from users where id <> $1 and (google_id = $2 or lower(email) = $3)', [req.user.id, g.id, g.email]);
  if (taken.length) return res.status(409).json({ error: 'Another AGENTX account uses this Google account.' });
  await query('update users set google_id = $1, email = coalesce(email, $2) where id = $3', [g.id, g.email, req.user.id]);
  if (req.user.phone) await sendSms(req.user.phone, 'Google was linked to your AGENTX account. If this was not you, chat with us in Help.');
  res.json(await accountFor(req.user.id));
});

// DELETE /api/account/google: unlink Google; the email stays for codes
router.delete('/google', async (req, res) => {
  await query('update users set google_id = null where id = $1', [req.user.id]);
  res.json(await accountFor(req.user.id));
});

// POST /api/account/payout/code { the new details, via }: a code to the landlord before rent goes somewhere else
router.post('/payout/code', async (req, res) => {
  const p = readPayout(req.body);
  if (p.error) return res.status(400).json({ error: p.error });
  const { rows } = await query('select payout_kind, payout_network, payout_bank, payout_number from users where id = $1', [req.user.id]);
  if (samePayout(rows[0], p)) return res.status(400).json({ error: 'Your rent is already paid there.' });
  const out = await sendPayoutCode(req.user.id, req.body.via);
  if (out.error) return res.status(out.status).json({ error: out.error });
  res.json(out);
});

// PUT /api/account/payout { the new details, via, code }: the MoMo number or bank account rent is paid to
router.put('/payout', async (req, res) => {
  const p = readPayout(req.body);
  if (p.error) return res.status(400).json({ error: p.error });
  const bad = await badPayoutCode(req.user.id, req.body.via, req.body.code);
  if (bad) return res.status(400).json({ error: bad });
  await query('update users set payout_kind = $1, payout_network = $2, payout_bank = $3, payout_number = $4, payout_name = null where id = $5', [
    p.kind,
    p.network,
    p.bank,
    p.number,
    req.user.id,
  ]);
  payoutNotice([req.user], 'your rent', p);
  // the payment provider checks the name on the account once payments are connected
  res.json(await accountFor(req.user.id));
});

// PUT /api/account/notifications
router.put('/notifications', async (req, res) => {
  const b = req.body || {};
  await query('update users set notif_rent = $1, notif_rooms = $2 where id = $3', [b.rent === true, b.rooms === true, req.user.id]);
  // Payment notices by SMS (migration 044); before it has run, the switch can't be saved
  try {
    await query('update users set notice_sms = $1 where id = $2', [b.sms !== false, req.user.id]);
  } catch (e) {
    if (e.code !== '42703') throw e;
    if (b.sms === false) return res.status(503).json({ error: 'This switch needs the latest database update. Run: npm run migrate -w server' });
  }
  res.json(await accountFor(req.user.id));
});

// DELETE /api/account: remove the account, its rooms and its uploaded files
// "New rooms" alerts: the areas I saved on Find a room (migration 045; before it runs, the list is empty)
const NEEDS_DB = 'Saving areas needs the latest database update. Run: npm run migrate -w server';
const areasOf = (id) =>
  query('select id, region, area, max_price, room_type from saved_areas where user_id = $1 order by id', [id])
    .then((r) => r.rows)
    .catch((e) => {
      if (e.code === '42P01') return null;
      throw e;
    });
// GET /api/account/areas
router.get('/areas', async (req, res) => {
  const areas = await areasOf(req.user.id);
  res.json({ areas: areas || [], max: MAX_AREAS, ready: areas !== null });
});
// POST /api/account/areas { region, area, lat, lng, maxPrice, type }: save one (at most 3; the same place again updates it)
router.post('/areas', async (req, res) => {
  const b = req.body || {};
  if (!REGIONS.includes(b.region)) return res.status(400).json({ error: 'Pick a region or an area first.' });
  const area = String(b.area || '').trim().slice(0, 80) || null;
  const num = (v) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : null);
  const lat = num(b.lat), lng = num(b.lng);
  const maxPrice = num(b.maxPrice) > 0 ? Math.round(num(b.maxPrice)) : null;
  const type = TYPES.includes(b.type) ? b.type : null;
  const areas = await areasOf(req.user.id);
  if (areas === null) return res.status(503).json({ error: NEEDS_DB });
  const same = areas.find((a) => a.region === b.region && (a.area || '').toLowerCase() === (area || '').toLowerCase());
  if (same) {
    await query('update saved_areas set max_price = $2, room_type = $3, lat = coalesce($4, lat), lng = coalesce($5, lng) where id = $1', [same.id, maxPrice, type, lat, lng]);
  } else {
    if (areas.length >= MAX_AREAS) return res.status(400).json({ error: `You can save up to ${MAX_AREAS} areas. Remove one in Account > Notifications first.` });
    await query('insert into saved_areas (user_id, region, area, lat, lng, max_price, room_type) values ($1, $2, $3, $4, $5, $6, $7)', [
      req.user.id, b.region, area, lat, lng, maxPrice, type,
    ]);
  }
  // saving an area turns New rooms alerts on
  await query('update users set notif_rooms = true where id = $1', [req.user.id]);
  res.json({ areas: await areasOf(req.user.id), max: MAX_AREAS, ready: true });
});
// DELETE /api/account/areas/:id
router.delete('/areas/:id', async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) return res.status(404).json({ error: 'Area not found.' });
  const areas = await areasOf(req.user.id);
  if (areas === null) return res.status(503).json({ error: NEEDS_DB });
  await query('delete from saved_areas where id = $1 and user_id = $2', [req.params.id, req.user.id]);
  res.json({ areas: await areasOf(req.user.id), max: MAX_AREAS, ready: true });
});

// a hostel manager can't leave while a live hostel has no other manager: students, fees and porters depend on it
const LEAVE_HOSTEL = (names) =>
  `You manage ${names}. Students and porters depend on it, so it can't be left without a manager. Contact AGENTX support (Chat with us) to hand it to another manager or close it, then delete your account.`;
async function hostelsOnlyMine(userId) {
  const { rows } = await query(
    `select h.name from hostel_staff s join hostels h on h.id = s.hostel_id
      where s.user_id = $1 and s.role = 'manager' and not h.pending
        and not exists (select 1 from hostel_staff o where o.hostel_id = s.hostel_id and o.role = 'manager' and o.user_id <> $1)
      order by h.name`,
    [userId],
  );
  return rows.map((r) => r.name);
}
const blockMsg = (names) => (names.length ? LEAVE_HOSTEL(names.join(' and ')) : null);

// GET /api/account/delete-check: { block } says why the account can't be deleted yet (null when it can)
router.get('/delete-check', async (req, res) => res.json({ block: blockMsg(await hostelsOnlyMine(req.user.id)) }));

router.delete('/', async (req, res) => {
  if (
    String(req.body?.confirm || '')
      .trim()
      .toUpperCase() !== 'DELETE'
  )
    return res.status(400).json({ error: 'Type DELETE to confirm.' });
  const block = blockMsg(await hostelsOnlyMine(req.user.id));
  if (block) return res.status(409).json({ error: block });
  const { rows: files } = await query('select url from uploads where user_id = $1', [req.user.id]);
  // voice notes in their chats (both sides) and help chats go with the account
  const { rows: voice } = await query(
    `select voice_id from messages m join chats c on c.id = m.chat_id where (c.renter_id = $1 or c.landlord_id = $1) and m.voice_id is not null
     union select voice_id from support_messages m join support_chats c on c.id = m.chat_id where c.user_id = $1 and m.voice_id is not null`,
    [req.user.id],
  );
  await endSession(req, res);
  await dropCardsOf(req.user.id); // saved cards, here and at the provider
  await query('delete from users where id = $1', [req.user.id]);
  await dropPushOf('user', req.user.id); // their phones stop getting alerts
  // payment receipts are kept for 6 years once payments exist; for now nothing else needs keeping
  await Promise.all(files.map((f) => removeFile(f.url)));
  if (voice.length) await dropVoice(voice.map((v) => v.voice_id));
  res.json({ ok: true });
});

// POST /api/account/feedback { stars, tags, note }: Rate AGENTX (the team reads these on the staff pages)
const FB_TAGS = ['Finding rooms', 'Listing a room', 'Paying rent', 'Map', 'Chat with us', 'Speed', 'Other'];
router.post('/feedback', async (req, res) => {
  const stars = Number(req.body?.stars);
  if (!(stars >= 1 && stars <= 5)) return res.status(400).json({ error: 'Tap a star to rate first' });
  const tags = (Array.isArray(req.body?.tags) ? req.body.tags : []).filter((t) => FB_TAGS.includes(t));
  const note =
    String(req.body?.note || '')
      .trim()
      .slice(0, 500) || null;
  await query('insert into feedback (user_id, stars, tags, note) values ($1, $2, $3, $4)', [req.user.id, stars, tags, note]);
  res.status(201).json({ ok: true });
});

export default router;

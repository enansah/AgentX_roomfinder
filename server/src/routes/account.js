import { Router } from 'express';
import fs from 'node:fs/promises';
import { query } from '../db.js';
import { cleanPhone } from '../lib/phone.js';
import { sendCode, checkCode } from '../lib/codes.js';
import { requireUser, endSession } from '../lib/session.js';
import { fileOnDisk } from './uploads.js';

const router = Router();
router.use(requireUser());

const NETWORKS = ['mtn', 'telecel', 'at'];
const BANKS = [
  'Absa Bank Ghana', 'Access Bank Ghana', 'ADB (Agricultural Development Bank)', 'CalBank', 'Consolidated Bank Ghana', 'Ecobank Ghana',
  'Fidelity Bank Ghana', 'First Atlantic Bank', 'FBNBank Ghana', 'GCB Bank', 'GTBank Ghana', 'National Investment Bank', 'OmniBSIC Bank',
  'Prudential Bank', 'Republic Bank Ghana', 'Société Générale Ghana', 'Stanbic Bank Ghana', 'Standard Chartered Ghana', 'UBA Ghana',
  'UMB (Universal Merchant Bank)', 'Zenith Bank Ghana',
];

// everything the Account page shows
async function accountFor(id) {
  const { rows } = await query(
    `select id, phone, name, role, photo_url, verified, payout_kind, payout_network, payout_bank, payout_number, payout_name, notif_rent, notif_rooms, notif_sms, card_number,
            (select count(*)::int from rooms r where r.landlord_id = u.id and r.removed_at is null) as rooms,
            (select count(*)::int from reports p where p.user_id = u.id) as reports,
            (select count(*)::int from tenants t where t.user_id = u.id and t.left_at is null) as rent
       from users u where id = $1`,
    [id],
  );
  const u = rows[0];
  return {
    user: { id: u.id, phone: u.phone, name: u.name, role: u.role, photo_url: u.photo_url, verified: u.verified },
    // the Ghana Card number with most digits hidden, like GHA-•••••6789-0
    card: u.card_number ? u.card_number.replace(/\d(?=\d{4})/g, '•') : null,
    // saved rooms stay on the phone, so the page counts those itself
    counts: { rooms: u.rooms, reports: u.reports, rent: u.rent },
    payout: u.payout_kind ? { kind: u.payout_kind, network: u.payout_network, bank: u.payout_bank, number: u.payout_number, name: u.payout_name } : null,
    notifs: { rent: u.notif_rent, rooms: u.notif_rooms, sms: u.notif_sms },
  };
}

// GET /api/account
router.get('/', async (req, res) => res.json(await accountFor(req.user.id)));

// GET /api/account/reports: listings this person reported, newest first
router.get('/reports', async (req, res) => {
  const { rows } = await query(
    `select p.id, p.reason, p.status, p.created_at, r.id as room_id, r.type, r.area
       from reports p left join rooms r on r.id = p.room_id where p.user_id = $1 order by p.created_at desc`,
    [req.user.id],
  );
  res.json({ reports: rows });
});

// PUT /api/account/profile: name and photo (photo = an uploaded photo's id, null to remove it, left out to keep it)
router.put('/profile', async (req, res) => {
  const name = String(req.body.name || '').trim().replace(/\s+/g, ' ');
  if (name.split(' ').length < 2 || name.length < 4) return res.status(400).json({ error: 'Enter your first name and surname.' });
  if (name.length > 80) return res.status(400).json({ error: 'That name is too long.' });

  let photo = req.user.photo_url;
  if (req.body.photo === null) photo = null;
  else if (req.body.photo !== undefined) {
    const { rows } = await query("select url from uploads where id = $1 and user_id = $2 and kind = 'photo'", [String(req.body.photo).replace(/\D/g, '') || 0, req.user.id]);
    if (!rows.length) return res.status(400).json({ error: 'The photo did not upload. Add it again.' });
    photo = rows[0].url;
  }
  await query('update users set name = $1, photo_url = $2 where id = $3', [name, photo, req.user.id]);
  res.json(await accountFor(req.user.id));
});

// POST /api/account/phone/code: send a code to the new number
router.post('/phone/code', async (req, res) => {
  const phone = cleanPhone(req.body.phone);
  if (!phone) return res.status(400).json({ error: 'Enter a 10-digit phone number starting with 0.' });
  if (phone === req.user.phone) return res.status(400).json({ error: 'That is already your number.' });
  const { rows } = await query('select 1 from users where phone = $1', [phone]);
  if (rows.length) return res.status(409).json({ error: 'Another AGENTX account uses this number.' });

  const out = await sendCode(phone, 'phone');
  if (out.error) return res.status(out.status).json({ error: out.error });
  res.json(out);
});

// POST /api/account/phone: check the code, then switch the account to the new number
router.post('/phone', async (req, res) => {
  const phone = cleanPhone(req.body.phone);
  if (!phone) return res.status(400).json({ error: 'Enter a 10-digit phone number starting with 0.' });
  const bad = await checkCode(phone, 'phone', String(req.body.code || '').trim());
  if (bad) return res.status(400).json({ error: bad });

  const { rowCount } = await query('update users set phone = $1 where id = $2 and not exists (select 1 from users where phone = $1)', [phone, req.user.id]);
  if (!rowCount) return res.status(409).json({ error: 'Another AGENTX account uses this number.' });
  res.json(await accountFor(req.user.id));
});

// PUT /api/account/payout: the MoMo number or bank account rent is paid to
router.put('/payout', async (req, res) => {
  const b = req.body;
  if (b.kind === 'bank') {
    const number = String(b.number || '').replace(/\D/g, '');
    if (!BANKS.includes(b.bank)) return res.status(400).json({ error: 'Choose your bank.' });
    if (!/^\d{10,16}$/.test(number)) return res.status(400).json({ error: 'Enter your account number (10 to 16 digits).' });
    await query("update users set payout_kind = 'bank', payout_network = null, payout_bank = $1, payout_number = $2, payout_name = null where id = $3", [b.bank, number, req.user.id]);
  } else {
    const number = cleanPhone(b.number);
    if (!NETWORKS.includes(b.network)) return res.status(400).json({ error: 'Choose your network.' });
    if (!number) return res.status(400).json({ error: 'Enter a 10-digit MoMo number starting with 0.' });
    await query("update users set payout_kind = 'momo', payout_network = $1, payout_bank = null, payout_number = $2, payout_name = null where id = $3", [b.network, number, req.user.id]);
  }
  // the payment provider checks the name on the account once payments are connected
  res.json(await accountFor(req.user.id));
});

// PUT /api/account/notifications
router.put('/notifications', async (req, res) => {
  const b = req.body || {};
  await query('update users set notif_rent = $1, notif_rooms = $2, notif_sms = $3 where id = $4', [b.rent === true, b.rooms === true, b.sms === true, req.user.id]);
  res.json(await accountFor(req.user.id));
});

// DELETE /api/account: remove the account, its rooms and its uploaded files
router.delete('/', async (req, res) => {
  if (String(req.body?.confirm || '').trim().toUpperCase() !== 'DELETE') return res.status(400).json({ error: 'Type DELETE to confirm.' });
  const { rows: files } = await query('select url from uploads where user_id = $1', [req.user.id]);
  await endSession(req, res);
  await query('delete from users where id = $1', [req.user.id]);
  // payment receipts are kept for 6 years once payments exist; for now nothing else needs keeping
  await Promise.all(files.map((f) => fs.unlink(fileOnDisk(f.url)).catch(() => {})));
  res.json({ ok: true });
});

// POST /api/account/feedback { stars, tags, note }: Rate AGENTX (the team reads these on the staff pages)
const FB_TAGS = ['Finding rooms', 'Listing a room', 'Paying rent', 'Map', 'Chat with us', 'Speed', 'Other'];
router.post('/feedback', async (req, res) => {
  const stars = Number(req.body?.stars);
  if (!(stars >= 1 && stars <= 5)) return res.status(400).json({ error: 'Tap a star to rate first' });
  const tags = (Array.isArray(req.body?.tags) ? req.body.tags : []).filter((t) => FB_TAGS.includes(t));
  const note = String(req.body?.note || '').trim().slice(0, 500) || null;
  await query('insert into feedback (user_id, stars, tags, note) values ($1, $2, $3, $4)', [req.user.id, stars, tags, note]);
  res.status(201).json({ ok: true });
});

export default router;

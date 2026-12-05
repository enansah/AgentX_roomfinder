import crypto from 'node:crypto';
import { Router } from 'express';
import { query } from '../db.js';
import { cleanPhone } from '../lib/phone.js';
import { sendSms } from '../lib/sms.js';
import { hash, startSession, endSession, currentUser } from '../lib/session.js';

const router = Router();
const CODE_MINUTES = 10;
const MAX_CODES_PER_HOUR = 5;
const MAX_TRIES = 5;
const isDev = process.env.NODE_ENV !== 'production';

// POST /api/auth/code: send a 6-digit code to a phone, for signing in or creating an account
router.post('/code', async (req, res) => {
  const phone = cleanPhone(req.body.phone);
  const purpose = req.body.purpose === 'signup' ? 'signup' : 'signin';
  if (!phone) return res.status(400).json({ error: 'Enter a 10-digit phone number starting with 0.' });

  const { rows: users } = await query('select id from users where phone = $1', [phone]);
  if (purpose === 'signin' && !users.length) return res.status(404).json({ error: 'No AGENTX account uses this number. Create an account instead.' });
  if (purpose === 'signup' && users.length) return res.status(409).json({ error: 'This number already has an AGENTX account. Sign in instead.' });

  const { rows: recent } = await query("select count(*)::int as n from login_codes where phone = $1 and created_at > now() - interval '1 hour'", [phone]);
  if (recent[0].n >= MAX_CODES_PER_HOUR) return res.status(429).json({ error: 'Too many codes for this number. Try again in an hour.' });

  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
  await query(
    "insert into login_codes (phone, purpose, code_hash, expires_at) values ($1, $2, $3, now() + make_interval(mins => $4))",
    [phone, purpose, hash(phone + ':' + code), CODE_MINUTES],
  );
  await sendSms(phone, `Your AGENTX code is ${code}. It works for ${CODE_MINUTES} minutes. Never share it.`);

  // while developing there is no real SMS, so the code comes back to show on screen
  res.json({ sent: true, ...(isDev ? { devCode: code } : {}) });
});

// POST /api/auth/verify: check the code, then sign in (or create the account first)
router.post('/verify', async (req, res) => {
  const phone = cleanPhone(req.body.phone);
  const purpose = req.body.purpose === 'signup' ? 'signup' : 'signin';
  const code = String(req.body.code || '').trim();
  if (!phone) return res.status(400).json({ error: 'Enter a 10-digit phone number starting with 0.' });
  if (!/^\d{6}$/.test(code)) return res.status(400).json({ error: 'Enter the 6-digit code.' });

  // the newest unused code for this number
  const { rows } = await query(
    'select id, code_hash, attempts, expires_at < now() as expired from login_codes where phone = $1 and purpose = $2 and used_at is null order by created_at desc limit 1',
    [phone, purpose],
  );
  const row = rows[0];
  if (!row || row.expired) return res.status(400).json({ error: 'This code has expired. Ask for a new one.' });
  if (row.attempts >= MAX_TRIES) return res.status(429).json({ error: 'Too many wrong tries. Ask for a new code.' });

  const given = Buffer.from(hash(phone + ':' + code));
  if (!crypto.timingSafeEqual(given, Buffer.from(row.code_hash))) {
    await query('update login_codes set attempts = attempts + 1 where id = $1', [row.id]);
    return res.status(400).json({ error: 'That code is not right. Check the SMS and try again.' });
  }
  await query('update login_codes set used_at = now() where id = $1', [row.id]);

  // signing in: the account must already exist
  if (purpose === 'signin') {
    const { rows: u } = await query('select id from users where phone = $1', [phone]);
    if (!u.length) return res.status(404).json({ error: 'No AGENTX account uses this number.' });
    await startSession(res, u[0].id);
    return res.json({ user: await userById(u[0].id) });
  }

  // creating an account: name and terms are needed
  const name = String(req.body.name || '').trim().replace(/\s+/g, ' ');
  const role = req.body.role === 'tenant' ? 'tenant' : 'landlord';
  const marketer = String(req.body.marketerCode || '').trim().toUpperCase() || null;
  if (name.length < 3) return res.status(400).json({ error: 'Enter your full name as it is on your Ghana Card.' });
  if (req.body.agreed !== true) return res.status(400).json({ error: 'Agree to the terms to create your account.' });

  const { rows: created } = await query(
    'insert into users (phone, name, role, marketer_code) values ($1, $2, $3, $4) on conflict (phone) do nothing returning id',
    [phone, name, role, marketer],
  );
  if (!created.length) return res.status(409).json({ error: 'This number already has an AGENTX account. Sign in instead.' });
  await startSession(res, created[0].id);
  res.status(201).json({ user: await userById(created[0].id) });
});

// GET /api/auth/me: who is signed in on this device
router.get('/me', async (req, res) => {
  const user = await currentUser(req);
  if (!user) return res.status(401).json({ error: 'Not signed in.' });
  res.json({ user });
});

// POST /api/auth/logout: sign out on this device
router.post('/logout', async (req, res) => {
  await endSession(req, res);
  res.json({ ok: true });
});

// the user fields the app needs
async function userById(id) {
  const { rows } = await query('select id, phone, name, role, photo_url, verified from users where id = $1', [id]);
  return rows[0];
}

export default router;

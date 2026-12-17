import { Router } from 'express';
import { query } from '../db.js';
import { cleanPhone } from '../lib/phone.js';
import { sendCode, checkCode } from '../lib/codes.js';
import { startSession, endSession, endAllSessions, currentUser, requireUser } from '../lib/session.js';
import { BAD_CODE, marketerFor } from '../lib/marketers.js';

const router = Router();

// POST /api/auth/code: send a 6-digit code to a phone, for signing in or creating an account
router.post('/code', async (req, res) => {
  const phone = cleanPhone(req.body.phone);
  const purpose = req.body.purpose === 'signup' ? 'signup' : 'signin';
  if (!phone) return res.status(400).json({ error: 'Enter a 10-digit phone number starting with 0.' });

  const { rows: users } = await query('select id from users where phone = $1', [phone]);
  if (purpose === 'signin' && !users.length) return res.status(404).json({ error: 'No AGENTX account uses this number. Create an account instead.' });
  if (purpose === 'signup' && users.length) return res.status(409).json({ error: 'This number already has an AGENTX account. Sign in instead.' });

  const out = await sendCode(phone, purpose);
  if (out.error) return res.status(out.status).json({ error: out.error });
  res.json(out);
});

// POST /api/auth/verify: check the code, then sign in (or create the account first)
router.post('/verify', async (req, res) => {
  const phone = cleanPhone(req.body.phone);
  const purpose = req.body.purpose === 'signup' ? 'signup' : 'signin';
  if (!phone) return res.status(400).json({ error: 'Enter a 10-digit phone number starting with 0.' });
  // a marketer code that no marketer uses is caught before the code is used up
  const marketerId = purpose === 'signup' ? await marketerFor(req.body.marketerCode) : null;
  if (marketerId === false) return res.status(400).json({ error: BAD_CODE });
  const bad = await checkCode(phone, purpose, String(req.body.code || '').trim());
  if (bad) return res.status(400).json({ error: bad });

  // signing in: the account must already exist
  if (purpose === 'signin') {
    const { rows: u } = await query('select id from users where phone = $1', [phone]);
    if (!u.length) return res.status(404).json({ error: 'No AGENTX account uses this number.' });
    // the side the code was entered on: the Homes sign-in, or the hostel manager sign-in
    const sides = await startSession(res, u[0].id, req.body.side === 'hostels' ? 'hostels' : 'homes', req);
    return res.json({ user: { ...(await userById(u[0].id)), sides } });
  }

  // creating an account: name and terms are needed
  const name = String(req.body.name || '').trim().replace(/\s+/g, ' ');
  const role = req.body.role === 'tenant' ? 'tenant' : 'landlord';
  const marketer = String(req.body.marketerCode || '').trim().toUpperCase() || null;
  if (name.length < 3) return res.status(400).json({ error: 'Enter your full name as it is on your Ghana Card.' });
  if (req.body.agreed !== true) return res.status(400).json({ error: 'Agree to the terms to create your account.' });

  const { rows: created } = await query(
    'insert into users (phone, name, role, marketer_code, marketer_id) values ($1, $2, $3, $4, $5) on conflict (phone) do nothing returning id',
    [phone, name, role, marketer, role === 'landlord' ? marketerId : null],
  );
  if (!created.length) return res.status(409).json({ error: 'This number already has an AGENTX account. Sign in instead.' });
  const sides = await startSession(res, created[0].id, 'homes', req);
  res.status(201).json({ user: { ...(await userById(created[0].id)), sides } });
});

// GET /api/auth/marketer-code?code=MK-YAW24: does a marketer use this code (checked on the sign-up form's first step)
router.get('/marketer-code', async (req, res) => {
  const id = await marketerFor(req.query.code);
  res.json({ ok: id !== false });
});

// GET /api/auth/me: who is signed in on this device
router.get('/me', async (req, res) => {
  const user = await currentUser(req, res); // (also keeps this device signed in for 30 more days)
  if (!user) return res.status(401).json({ error: 'Please sign in first.' });
  res.json({ user });
});

// POST /api/auth/logout: sign out on this device
router.post('/logout', async (req, res) => {
  await endSession(req, res);
  res.json({ ok: true });
});

// POST /api/auth/logout-all: sign out on every device (Account > Sign out on all devices)
router.post('/logout-all', requireUser(), async (req, res) => {
  await endAllSessions(req.user.id, res);
  res.json({ ok: true });
});

// the user fields the app needs
async function userById(id) {
  const { rows } = await query('select id, phone, name, role, photo_url, verified from users where id = $1', [id]);
  return rows[0];
}

export default router;

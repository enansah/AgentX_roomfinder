import { Router } from 'express';
import { query } from '../db.js';
import { sendCode, checkCode } from '../lib/codes.js';
import { loginOf, userByLogin, codeTarget, codeReply, BAD_LOGIN } from '../lib/login.js';
import { checkGoogle, GOOGLE_CLIENT_ID, GOOGLE_DEV } from '../lib/google.js';
import { startSession, endSession, endAllSessions, currentUser, hash, keepOf, readCookie, requireUser } from '../lib/session.js';
import { BAD_CODE, marketerFor } from '../lib/marketers.js';
import { dropPushOf } from '../lib/push.js';
import { forgetOthers } from '../lib/devices.js';
import { dropSockets } from '../lib/realtime.js';

const router = Router();
const BAD_JOIN = 'Enter your phone number or email. A Ghana number has 10 digits starting with 0.';

// POST /api/auth/code: send a 6-digit code, for signing in or creating an account, to a number or an email.
// An account with a number and an email gets it by email first; via 'phone' ("Try a different way") sends it to the number.
router.post('/code', async (req, res) => {
  const l = loginOf(req.body);
  const purpose = req.body.purpose === 'signup' ? 'signup' : 'signin';
  if (!l) return res.status(400).json({ error: purpose === 'signup' ? BAD_JOIN : BAD_LOGIN });

  const user = await userByLogin(l);
  if (purpose === 'signin' && !user) return res.status(404).json({ error: l.email ? 'Email not on AGENTX. Create an account instead' : 'No AGENTX account uses this number. Create an account instead.' });
  if (purpose === 'signup' && user) return res.status(409).json({ error: `This ${l.email ? 'email' : 'number'} already has an AGENTX account. Sign in instead.` });

  const t = codeTarget(user, l, req.body.via);
  const out = await sendCode(t.to, purpose);
  if (out.error) return res.status(out.status).json({ error: out.error });
  res.json(codeReply(out, t));
});

// POST /api/auth/verify: check the code, then sign in (or create the account first)
router.post('/verify', async (req, res) => {
  const l = loginOf(req.body);
  const purpose = req.body.purpose === 'signup' ? 'signup' : 'signin';
  if (!l) return res.status(400).json({ error: purpose === 'signup' ? BAD_JOIN : BAD_LOGIN });
  if (!/^\d{6}$/.test(String(req.body.code || '').trim())) return res.status(400).json({ error: 'Enter the 6-digit code.' });
  // a marketer code that no marketer uses is caught before the code is used up
  const marketerId = purpose === 'signup' ? await marketerFor(req.body.marketerCode) : null;
  if (marketerId === false) return res.status(400).json({ error: BAD_CODE });
  const user = purpose === 'signin' ? await userByLogin(l) : null;
  if (purpose === 'signin' && !user) return res.status(404).json({ error: l.email ? 'Email not on AGENTX. Create an account instead' : 'No AGENTX account uses this number.' });
  const to = codeTarget(user, l, req.body.via).to;
  const bad = await checkCode(to, purpose, String(req.body.code || '').trim());
  if (bad) return res.status(400).json({ error: bad });

  // signing in: the side the code was entered on, the Homes sign-in or the hostel manager sign-in
  if (purpose === 'signin') {
    const sides = await startSession(res, user.id, req.body.side === 'hostels' ? 'hostels' : 'homes', req, keepOf(req.body));
    return res.json({ user: { ...(await userById(user.id)), sides } });
  }

  // creating an account: name and terms are needed
  const made = await newUser(req, res, { phone: l.phone, email: l.email, marketerId });
  if (made) res.status(201).json(made);
});

// POST /api/auth/google: "Continue with Google". Signs in the account linked to that Google account (or using its email);
// with purpose 'signup' and no account yet, it makes one (name and terms as with a number). No code needed.
router.post('/google', async (req, res) => {
  const g = await checkGoogle(req.body.credential);
  if (!g) return res.status(401).json({ error: 'Google sign-in did not work. Try again.' });
  const side = req.body.side === 'hostels' ? 'hostels' : 'homes';
  const { rows: found } = await query('select id, google_id from users where google_id = $1 or lower(email) = $2 order by (google_id = $1) desc nulls last limit 1', [
    g.id,
    g.email,
  ]);
  const user = found[0];

  if (user) {
    // the Hostels sign-in is for people who run or work at a hostel (List my hostel lets anyone in)
    if (side === 'hostels' && req.body.role !== 'hostel' && !(await query('select 1 from hostel_staff where user_id = $1 limit 1', [user.id])).rows.length)
      return res.status(404).json({ error: 'Hostel not found' });
    if (!user.google_id) await query('update users set google_id = $1 where id = $2 and google_id is null', [g.id, user.id]);
    const sides = await startSession(res, user.id, side, req, keepOf(req.body));
    return res.json({ user: { ...(await userById(user.id)), sides } });
  }
  if (req.body.purpose !== 'signup')
    return res.status(404).json({ error: 'No AGENTX account uses this Google account. Create an account first.', code: 'no_account' });

  const marketerId = await marketerFor(req.body.marketerCode);
  if (marketerId === false) return res.status(400).json({ error: BAD_CODE });
  if (!req.body.name && g.name) req.body.name = g.name;
  const made = await newUser(req, res, { email: g.email, googleId: g.id, marketerId });
  if (made) res.status(201).json(made);
});

// GET /api/auth/google-id: the Google client ID the page's button needs ('' when Google isn't set up; dev: the test button)
router.get('/google-id', (req, res) => res.json({ id: GOOGLE_CLIENT_ID, dev: GOOGLE_DEV }));

// make the account (number, email or Google), sign it in on Homes (Hostels for a hostel manager); sends the error itself and returns null when something is missing
async function newUser(req, res, { phone = null, email = null, googleId = null, marketerId }) {
  const name = String(req.body.name || '').trim().replace(/\s+/g, ' ');
  // 'hostel': made with Google from List my hostel, where the terms are agreed on the last step before the hostel is saved
  const hostel = !!googleId && req.body.role === 'hostel';
  const role = hostel ? 'hostel' : req.body.role === 'tenant' ? 'tenant' : 'landlord';
  const marketer = String(req.body.marketerCode || '').trim().toUpperCase() || null;
  if (name.length < 3) return res.status(400).json({ error: 'Enter your full name as it is on your Ghana Card.' }), null;
  if (req.body.agreed !== true && !hostel) return res.status(400).json({ error: 'Agree to the terms to create your account.' }), null;
  const { rows: created } = await query(
    'insert into users (phone, email, google_id, name, role, marketer_code, marketer_id) values ($1, $2, $3, $4, $5, $6, $7) on conflict do nothing returning id',
    [phone, email, googleId, name, role, marketer, role === 'landlord' ? marketerId : null],
  );
  if (!created.length) return res.status(409).json({ error: 'This ' + (phone ? 'number' : googleId ? 'Google account' : 'email') + ' already has an AGENTX account. Sign in instead.' }), null;
  const sides = await startSession(res, created[0].id, hostel ? 'hostels' : 'homes', req, keepOf(req.body));
  return { user: { ...(await userById(created[0].id)), sides } };
}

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

// POST /api/auth/logout-all: sign out on every device (the tick box in the sign-out pop-up); a lost phone gets no more alerts either
router.post('/logout-all', requireUser(), async (req, res) => {
  const here = hash(readCookie(req, 'agx_sid'));
  await endAllSessions(req.user.id, res);
  dropSockets(req.user.id, (h) => h !== here); // pages open on the others close at once
  await dropPushOf('user', req.user.id);
  await forgetOthers('user', req.user.id, req);
  res.json({ ok: true });
});

// the user fields the app needs
async function userById(id) {
  const { rows } = await query('select id, phone, email, google_id is not null as google, name, role, photo_url, verified from users where id = $1', [id]);
  return rows[0];
}

export default router;

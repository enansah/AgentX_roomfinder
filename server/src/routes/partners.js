import { Router } from 'express';
import { query } from '../db.js';
import { cleanEmail, isGhana, maskTo } from '../lib/phone.js';
import { sendCode, checkCode } from '../lib/codes.js';
import { loginOf, codeTarget, codeReply } from '../lib/login.js';
import { checkGoogle } from '../lib/google.js';
import { sendSms } from '../lib/sms.js';
import { marketersNow } from '../lib/marketers.js';
import { AUTO_MIN } from '../lib/staffPay.js';
import { keepOf } from '../lib/session.js';
import { forgetOthers } from '../lib/devices.js';
import { dropPushOf } from '../lib/push.js';
import { endAllMarketer, endMarketer, requireMarketer, startMarketer } from '../lib/marketerSession.js';

// Partners site (its own address when PARTNERS_URL is set, else /partners on the main one): marketers sign in and see their accounts and money (paid every Monday)
const router = Router();
const NO_MK = 'No marketer with that number. Ask the AGENTX team to add you.';

// the marketer with this MoMo number or added email, or null
async function byLogin(l) {
  if (!l) return null;
  const { rows } = l.email
    ? await query('select id, phone, email, terms_at from marketers where lower(email) = $1', [l.email])
    : await query('select id, phone, email, terms_at from marketers where phone = $1', [l.phone]);
  return rows[0] || null;
}
// the marketer a code or sign-in is for, or { error, status }: a Ghana MoMo number, or an email they added
async function findMarketer(body) {
  const l = loginOf(body);
  if (!l || (l.phone && !isGhana(l.phone))) return { status: 400, error: 'Enter your MoMo number (10 digits starting with 0) or your email' };
  const m = await byLogin(l);
  if (!m) return { status: 404, error: l.email ? 'No marketer uses this email. Sign in with your MoMo number.' : NO_MK };
  return { m, l };
}

// POST /api/partners/code {login, via}: a sign-in code, to the email first when they added one ("Try a different way": via 'phone' for SMS)
router.post('/code', async (req, res) => {
  const f = await findMarketer(req.body);
  if (f.error) return res.status(f.status).json({ error: f.error });
  const t = codeTarget(f.m, f.l, req.body.via);
  const r = await sendCode(t.to, 'partner');
  if (r.error) return res.status(r.status).json({ error: r.error });
  res.json({ ...codeReply(r, t), needTerms: !f.m.terms_at });
});

// POST /api/partners/verify {login, via, code, terms}: check the code; the first time, the terms must be agreed
router.post('/verify', async (req, res) => {
  const f = await findMarketer(req.body);
  if (f.error) return res.status(f.status).json({ error: f.error });
  const { m } = f;
  if (!m.terms_at && !req.body.terms) return res.status(400).json({ error: 'Tick the box to agree to the AGENTX terms' });
  const bad = await checkCode(codeTarget(m, f.l, req.body.via).to, 'partner', req.body.code);
  if (bad) return res.status(400).json({ error: bad });
  if (!m.terms_at) await query('update marketers set terms_at = now() where id = $1', [m.id]);
  await startMarketer(req, res, m.id, keepOf(req.body));
  res.json({ ok: true });
});

// POST /api/partners/google {credential}: "Continue with Google" for a marketer who linked it (or added its email); no code needed
router.post('/google', async (req, res) => {
  const g = await checkGoogle(req.body?.credential);
  if (!g) return res.status(401).json({ error: 'Google sign-in did not work. Try again.' });
  const { rows } = await query(
    'select id, google_id, terms_at from marketers where google_id = $1 or lower(email) = $2 order by google_id = $1 desc nulls last limit 1',
    [g.id, g.email],
  );
  const m = rows[0];
  if (!m || !m.terms_at)
    return res.status(404).json({ error: 'No marketer uses this Google account. Sign in with your MoMo number first, then add Google on Home.' });
  if (!m.google_id) await query('update marketers set google_id = $1 where id = $2', [g.id, m.id]);
  await startMarketer(req, res, m.id, keepOf(req.body));
  res.json({ ok: true });
});

// GET /api/partners/me: the signed-in marketer, their accounts, money and payments to them
router.get('/me', requireMarketer, async (req, res) => {
  const [me] = await marketersNow(req.marketer.id);
  const { rows: pays } = await query(
    `select id, amount, network, phone, status, fail_reason, coalesce(paid_at, created_at) as at from marketer_payouts
      where marketer_id = $1 order by created_at desc limit 50`,
    [req.marketer.id],
  );
  res.json({ me, pays, autoMin: AUTO_MIN, ways: await waysOf(req.marketer.id) });
});

// the marketer's ways in, for the How you sign in card
const waysOf = async (id) => {
  const { rows } = await query('select phone, email, google_id from marketers where id = $1', [id]);
  return { phone: rows[0].phone, email: rows[0].email || '', google: !!rows[0].google_id };
};
// another marketer uses this email
const emailTaken = async (id, email) => (await query('select 1 from marketers where id <> $1 and lower(email) = $2', [id, email])).rows.length > 0;
const TAKEN = 'Another marketer uses this email.';

// POST /api/partners/me/email/code {email}: a code to the email before it is added (or changed)
router.post('/me/email/code', requireMarketer, async (req, res) => {
  const email = cleanEmail(req.body?.email);
  if (!email) return res.status(400).json({ error: 'Enter a valid email address' });
  if (await emailTaken(req.marketer.id, email)) return res.status(409).json({ error: TAKEN });
  const out = await sendCode(email, 'email');
  if (out.error) return res.status(out.status).json({ error: out.error });
  res.json({ ...out, to: maskTo(email) });
});

// POST /api/partners/me/email {email, code}: add or change the email (a new email unlinks Google)
router.post('/me/email', requireMarketer, async (req, res) => {
  const m = req.marketer;
  const email = cleanEmail(req.body?.email);
  if (!email) return res.status(400).json({ error: 'Enter a valid email address' });
  if (await emailTaken(m.id, email)) return res.status(409).json({ error: TAKEN });
  const bad = await checkCode(email, 'email', String(req.body?.code || '').trim());
  if (bad) return res.status(400).json({ error: bad });
  await query('update marketers set google_id = case when lower(email) = $2 then google_id end, email = $2 where id = $1', [m.id, email]);
  await sendSms(m.phone, 'An email was added to your AGENTX marketer account. If this was not you, tell the AGENTX team.');
  res.json(await waysOf(m.id));
});

// DELETE /api/partners/me/email: remove the email and the Google account linked with it; the MoMo number stays
router.delete('/me/email', requireMarketer, async (req, res) => {
  await query('update marketers set email = null, google_id = null where id = $1', [req.marketer.id]);
  res.json(await waysOf(req.marketer.id));
});

// POST /api/partners/me/google {credential}: link Google; its email becomes the marketer's email when they have none
router.post('/me/google', requireMarketer, async (req, res) => {
  const m = req.marketer;
  const g = await checkGoogle(req.body?.credential);
  if (!g) return res.status(401).json({ error: 'Google sign-in did not work. Try again.' });
  const { rows: taken } = await query('select 1 from marketers where id <> $1 and (google_id = $2 or lower(email) = $3)', [m.id, g.id, g.email]);
  if (taken.length) return res.status(409).json({ error: 'Another marketer uses this Google account.' });
  await query('update marketers set google_id = $2, email = coalesce(email, $3) where id = $1', [m.id, g.id, g.email]);
  await sendSms(m.phone, 'Google was linked to your AGENTX marketer account. If this was not you, tell the AGENTX team.');
  res.json(await waysOf(m.id));
});

// DELETE /api/partners/me/google: unlink Google; the email stays for codes
router.delete('/me/google', requireMarketer, async (req, res) => {
  await query('update marketers set google_id = null where id = $1', [req.marketer.id]);
  res.json(await waysOf(req.marketer.id));
});

// POST /api/partners/sign-out
router.post('/sign-out', async (req, res) => {
  await endMarketer(req, res);
  res.json({ ok: true });
});

// POST /api/partners/sign-out-all: sign out on every device
router.post('/sign-out-all', requireMarketer, async (req, res) => {
  await endAllMarketer(req.marketer.id, res);
  await dropPushOf('marketer', req.marketer.id);
  await forgetOthers('marketer', req.marketer.id, req);
  res.json({ ok: true });
});

export default router;

import { Router } from 'express';
import { query } from '../db.js';
import { cleanPhone } from '../lib/phone.js';
import { sendCode, checkCode } from '../lib/codes.js';
import { marketersNow } from '../lib/marketers.js';
import { AUTO_MIN } from '../lib/staffPay.js';
import { endAllMarketer, endMarketer, requireMarketer, startMarketer } from '../lib/marketerSession.js';

// Partners site (its own address when PARTNERS_URL is set, else /partners on the main one): marketers sign in and see their accounts and money (paid every Monday)
const router = Router();
const NO_MK = 'No marketer with that number. Ask the AGENTX team to add you.';

// the marketer with this MoMo number, or null
const byPhone = async (phone) => (await query('select id, terms_at from marketers where phone = $1', [phone])).rows[0] || null;

// POST /api/partners/code {phone}: send a sign-in code to a marketer's MoMo number
router.post('/code', async (req, res) => {
  const phone = cleanPhone(req.body.phone);
  if (!/^0\d{9}$/.test(phone || '')) return res.status(400).json({ error: 'Enter a 10-digit MoMo number starting with 0' });
  const m = await byPhone(phone);
  if (!m) return res.status(404).json({ error: NO_MK });
  const r = await sendCode(phone, 'partner');
  if (r.error) return res.status(r.status).json({ error: r.error });
  res.json({ ...r, needTerms: !m.terms_at });
});

// POST /api/partners/verify {phone, code, terms}: check the code; the first time, the terms must be agreed
router.post('/verify', async (req, res) => {
  const phone = cleanPhone(req.body.phone);
  const m = phone && (await byPhone(phone));
  if (!m) return res.status(404).json({ error: NO_MK });
  if (!m.terms_at && !req.body.terms) return res.status(400).json({ error: 'Tick the box to agree to the AGENTX terms' });
  const bad = await checkCode(phone, 'partner', req.body.code);
  if (bad) return res.status(400).json({ error: bad });
  if (!m.terms_at) await query('update marketers set terms_at = now() where id = $1', [m.id]);
  await startMarketer(res, m.id);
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
  res.json({ me, pays, autoMin: AUTO_MIN });
});

// POST /api/partners/sign-out
router.post('/sign-out', async (req, res) => {
  await endMarketer(req, res);
  res.json({ ok: true });
});

// POST /api/partners/sign-out-all: sign out on every device
router.post('/sign-out-all', requireMarketer, async (req, res) => {
  await endAllMarketer(req.marketer.id, res);
  res.json({ ok: true });
});

export default router;

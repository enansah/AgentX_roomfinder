import { Router } from 'express';
import { query } from '../db.js';
import { requireUser } from '../lib/session.js';
import { planFor, smsLeft } from '../lib/plan.js';
import { startPayment, planAmount, SMS_PRICE, momoOf, paymentsOn } from '../lib/payments.js';
import { cardOf, dropCard, setRenew, startCard } from '../lib/cards.js';

const router = Router();
router.use(requireUser('landlord'));

const MONTHS = [1, 3, 6, 12]; // "How many months" choices
const SMS_PACKS = [100, 200, 500]; // "How many" SMS choices

// GET /api/landlord/plan: the plan, the SMS left, the saved card, the MoMo number they last paid with,
// and if Home should offer automatic payment (after sign-up, then once more 3 days before the free month ends)
router.get('/', async (req, res) => {
  const id = req.user.id;
  const [plan, sms, card, last, asked] = await Promise.all([
    planFor(id),
    smsLeft(id),
    cardOf('user', id),
    query("select phone, network from payments where user_id = $1 and hostel_id is null and network <> 'card' and status = 'success' and purpose in ('plan', 'sms', 'boost') order by id desc limit 1", [id]),
    query('select card_ask from users where id = $1', [id]),
  ]);
  const n = asked.rows[0]?.card_ask || 0;
  const askCard = !card && plan.state === 'free' && paymentsOn() && (n === 0 || (n === 1 && plan.daysLeft <= 3));
  res.json({ plan, sms, card, momo: last.rows[0] || null, askCard });
});

// POST /api/landlord/plan/card: pay a month by card on the provider's page; the card then renews the plan each month
router.post('/card', async (req, res) => {
  if (!paymentsOn()) return res.status(503).json({ error: 'Payments are not switched on yet. Try again later.' });
  const out = await startCard({ user: req.user, purpose: 'plan', qty: 1, amount: planAmount(1), back: '/landlord/plan', origin: req.headers.origin });
  if (out.error) return res.status(502).json({ error: out.error });
  res.status(201).json(out);
});

// PUT /api/landlord/plan/card { on }: turn renewal on or off
router.put('/card', async (req, res) => {
  if (!(await setRenew('user', req.user.id, req.body?.on === true))) return res.status(404).json({ error: 'You have no saved card.' });
  res.json({ card: await cardOf('user', req.user.id) });
});

// DELETE /api/landlord/plan/card: remove the saved card
router.delete('/card', async (req, res) => {
  await dropCard('user', req.user.id);
  res.json({ ok: true });
});

// POST /api/landlord/plan/card/later: "Not now" on Home. In the last 3 days it is not offered again
router.post('/card/later', async (req, res) => {
  const { state, daysLeft } = await planFor(req.user.id);
  await query('update users set card_ask = $2 where id = $1', [req.user.id, state !== 'free' || daysLeft <= 3 ? 2 : 1]);
  res.json({ ok: true });
});

// POST /api/landlord/plan/pay: pay for 1, 3, 6 or 12 months by MoMo
router.post('/pay', async (req, res) => {
  const b = req.body || {};
  const months = Number(b.months);
  if (!MONTHS.includes(months)) return res.status(400).json({ error: 'Pick how many months' });
  const momo = momoOf(b, res);
  if (!momo) return;
  const p = await startPayment({ user: req.user, purpose: 'plan', qty: months, amount: planAmount(months), ...momo, sim: b.sim });
  res.status(201).json({ payment: { ref: p.ref, status: p.status, total: Number(p.total) } });
});

// POST /api/landlord/plan/sms: buy 100, 200 or 500 SMS by MoMo
router.post('/sms', async (req, res) => {
  const b = req.body || {};
  const qty = Number(b.qty);
  if (!SMS_PACKS.includes(qty)) return res.status(400).json({ error: 'Pick how many SMS' });
  const momo = momoOf(b, res);
  if (!momo) return;
  const p = await startPayment({ user: req.user, purpose: 'sms', qty, amount: Math.round(qty * SMS_PRICE * 100) / 100, ...momo, sim: b.sim });
  res.status(201).json({ payment: { ref: p.ref, status: p.status, total: Number(p.total) } });
});

export default router;

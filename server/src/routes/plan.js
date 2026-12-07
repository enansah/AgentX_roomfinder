import { Router } from 'express';
import { requireUser } from '../lib/session.js';
import { planFor, smsLeft } from '../lib/plan.js';
import { startPayment, planAmount, SMS_PRICE, momoOf } from '../lib/payments.js';

const router = Router();
router.use(requireUser('landlord'));

const MONTHS = [1, 3, 6, 12]; // "How many months" choices
const SMS_PACKS = [100, 200, 500]; // "How many" SMS choices

// GET /api/landlord/plan: the plan and the SMS left
router.get('/', async (req, res) => {
  res.json({ plan: await planFor(req.user.id), sms: await smsLeft(req.user.id) });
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

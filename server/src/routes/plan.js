import { Router } from 'express';
import { query } from '../db.js';
import { requireUser } from '../lib/session.js';

const router = Router();
router.use(requireUser('landlord'));

const DAY = 864e5;

// Landlord plan: the first month is free, then GH₵49 a month. 7 days to pay, then paused.
// Paying arrives with the payment provider; until then nobody has paid, so paid_until stays empty.
export function planOf(createdAt, paidUntil = null, at = Date.now()) {
  const start = new Date(createdAt).getTime();
  const freeEnd = start + 30 * DAY;
  const paidTo = Math.max(freeEnd, paidUntil ? new Date(paidUntil).getTime() : 0);
  const over = Math.floor((at - paidTo) / DAY);
  const state = at < paidTo ? (paidUntil ? 'paid' : 'free') : over < 7 ? 'due' : 'paused';
  return {
    state,
    paidUntil,
    paidTo: new Date(paidTo).toISOString(),
    daysLeft: Math.max(0, Math.ceil((paidTo - at) / DAY)),
    graceLeft: Math.max(1, 7 - Math.max(0, over)),
    graceEnd: new Date(paidTo + 7 * DAY).toISOString(),
  };
}

// GET /api/landlord/plan
router.get('/', async (req, res) => {
  const { rows } = await query('select created_at from users where id = $1', [req.user.id]);
  res.json({ plan: planOf(rows[0].created_at) });
});

export default router;

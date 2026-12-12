import { Router } from 'express';
import express from 'express';
import { query } from '../db.js';
import { requireUser } from '../lib/session.js';
import { refresh, settle, signedByProvider } from '../lib/payments.js';
import { planFor, smsLeft } from '../lib/plan.js';
import { creditLeft } from '../lib/credit.js';

const router = Router();
const OLD = 3 * 60 * 1000; // a prompt nobody answers in 3 minutes: we keep checking with the network

// POST /api/payments/webhook: the payment provider tells us a payment went through.
// Reads the raw body so the signature can be checked. (Moves onto the job queue with the other background work.)
router.post('/webhook', express.raw({ type: '*/*', limit: '1mb' }), async (req, res) => {
  if (!signedByProvider(req.body, req.headers['x-paystack-signature'])) return res.sendStatus(401);
  const event = JSON.parse(req.body.toString('utf8'));
  if (event.event === 'charge.success' && event.data?.reference) {
    const { rows } = await query('select * from payments where ref = $1', [event.data.reference]);
    // only settle when the amount matches what we asked for
    if (rows[0] && Math.round(Number(rows[0].total) * 100) === Number(event.data.amount)) await settle(rows[0].ref);
  }
  // a marketer or staff payout went through or failed
  if (/^transfer\.(success|failed|reversed)$/.test(event.event) && event.data?.reference) {
    const ok = event.event === 'transfer.success';
    for (const table of ['marketer_payouts', 'staff_payouts'])
      await query(
        `update ${table} set status = $2, paid_at = case when $2 = 'success' then now() else paid_at end, fail_reason = $3
          where ref = $1 and status = 'pending'`,
        [event.data.reference, ok ? 'success' : 'failed', ok ? null : event.data.reason || event.event],
      );
  }
  res.sendStatus(200);
});

// the signed-in user's payment
async function mine(req) {
  const { rows } = await query('select * from payments where ref = $1 and user_id = $2', [req.params.ref, req.user.id]);
  return rows[0];
}

// GET /api/payments/:ref: how a payment is going, with the plan and SMS after it
router.get('/:ref', requireUser(), async (req, res) => {
  let p = await mine(req);
  if (!p) return res.status(404).json({ error: 'Payment not found.' });
  p = await refresh(p);
  // still waiting a long time after the prompt: say we are checking with the network
  const status = p.status === 'pending' && (p.sim === 'check' || Date.now() - new Date(p.created_at).getTime() > OLD) ? 'checking' : p.status;
  const out = { ref: p.ref, purpose: p.purpose, qty: p.qty, total: Number(p.total), status, reason: p.fail_reason };
  if (p.purpose === 'rent') out.receipt = p.rent_ref; // the receipt in My rent, once paid
  if (p.purpose === 'credit' && p.status === 'success') out.credit = await creditLeft(req.user.id); // minutes left after buying
  if (p.status === 'success' && !['rent', 'credit', 'hbill', 'hpro', 'hsms'].includes(p.purpose)) {
    Object.assign(out, { plan: await planFor(req.user.id), sms: await smsLeft(req.user.id) });
    if (p.room_id) out.boostedUntil = (await query('select boosted_until from rooms where id = $1', [p.room_id])).rows[0]?.boosted_until;
  }
  res.json({ payment: out });
});

// POST /api/payments/:ref/cancel: the payer stopped waiting. If they approve later, the webhook still adds it.
router.post('/:ref/cancel', requireUser(), async (req, res) => {
  const p = await mine(req);
  if (!p) return res.status(404).json({ error: 'Payment not found.' });
  await query("update payments set status = 'failed', fail_reason = 'cancelled' where id = $1 and status = 'pending'", [p.id]);
  res.json({ ok: true });
});

export default router;

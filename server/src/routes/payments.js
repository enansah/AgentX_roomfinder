import { Router } from 'express';
import express from 'express';
import { query } from '../db.js';
import { requireUser } from '../lib/session.js';
import { otpLeft, payoutDone, refresh, settlePaid, signedByProvider, submitOtp, transferReason } from '../lib/payments.js';
import { planFor, smsLeft } from '../lib/plan.js';
import { netBill } from '../lib/hostelPlan.js';

const router = Router();
const OLD = 3 * 60 * 1000; // a prompt nobody answers in 3 minutes: we keep checking with the network

// POST /api/payments/webhook: the payment provider tells us a payment went through.
// Reads the raw body so the signature can be checked. (Moves onto the job queue with the other background work.)
router.post('/webhook', express.raw({ type: '*/*', limit: '1mb' }), async (req, res) => {
  if (!signedByProvider(req.body, req.headers['x-paystack-signature'])) return res.sendStatus(401);
  const event = JSON.parse(req.body.toString('utf8'));
  if (event.event === 'charge.success' && event.data?.reference) {
    const { rows } = await query('select * from payments where ref = $1', [event.data.reference]);
    // only settle when it is in cedis and the amount matches what we asked for
    if (rows[0]) await settlePaid(rows[0], event.data);
  }
  // a marketer or staff payout went through or failed
  if (/^transfer\.(success|failed|reversed)$/.test(event.event) && event.data?.reference) {
    const st = event.event.slice(9);
    await payoutDone(event.data.reference, st === 'success', transferReason(event.data, st));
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
  // waiting for the payer's one-time code comes first ('otp')
  const late = p.sim === 'check' || Date.now() - new Date(p.created_at).getTime() > OLD;
  const status = p.status !== 'pending' ? p.status : otpLeft(p.ref) ? 'otp' : late ? 'checking' : 'pending';
  const out = { ref: p.ref, purpose: p.purpose, qty: p.qty, total: Number(p.total), status, reason: p.fail_reason };
  if (p.network === 'card') out.cardSaved = p.card_saved; // kept for renewals
  // a hostel payment that did not finish a bill: what is left, or 0 when it waits for the next one
  if (p.status === 'success' && p.kept && p.purpose !== 'hcard') {
    const { rows } = await query('select bill, plan_credit from hostels where id = $1', [p.hostel_id]);
    out.left = rows[0]?.bill == null ? 0 : netBill(rows[0].bill, rows[0].plan_credit).amount;
  }
  if (p.purpose === 'rent') out.receipt = p.rent_ref; // the receipt in My rent, once paid
  if (p.status === 'success' && !['rent', 'credit', 'hbill', 'hpro', 'hsms', 'hcard'].includes(p.purpose)) {
    Object.assign(out, { plan: await planFor(req.user.id), sms: await smsLeft(req.user.id) });
    if (p.room_id) out.boostedUntil = (await query('select boosted_until from rooms where id = $1', [p.room_id])).rows[0]?.boosted_until;
  }
  res.json({ payment: out });
});

// POST /api/payments/:ref/otp { otp }: the one-time code some networks text before the MoMo prompt
router.post('/:ref/otp', requireUser(), express.json(), async (req, res) => {
  const p = await mine(req);
  if (!p) return res.status(404).json({ error: 'Payment not found.' });
  const code = String(req.body?.otp || '').trim();
  if (!/^\d{4,8}$/.test(code)) return res.status(400).json({ error: 'Enter the code from the text message.' });
  const out = await submitOtp(p, code);
  if (out.error) return res.status(out.status).json({ error: out.error, done: !!out.done });
  res.json({ ok: true });
});

// POST /api/payments/:ref/cancel: the payer stopped waiting. If they approve later, the webhook still adds it.
router.post('/:ref/cancel', requireUser(), async (req, res) => {
  const p = await mine(req);
  if (!p) return res.status(404).json({ error: 'Payment not found.' });
  await query("update payments set status = 'failed', fail_reason = 'cancelled' where id = $1 and status = 'pending'", [p.id]);
  res.json({ ok: true });
});

export default router;

import crypto from 'node:crypto';
import { query, pool } from '../db.js';
import { PLAN_PRICE } from './plan.js';
import { cleanPhone } from './phone.js';

// MoMo payments to AGENTX through the payment provider (Paystack).
// With PAYSTACK_SECRET_KEY set (test or live key) real prompts are sent. Without it, while developing,
// a stand-in approves each payment a few seconds after it starts, so the screens can be built and tested.
const KEY = process.env.PAYSTACK_SECRET_KEY || '';
const LIVE = process.env.NODE_ENV === 'production';
export const PAY_FEE = 0.0195; // the provider's charge in Ghana; the one paying covers all of it
export const SMS_PRICE = 0.05; // GH₵5 for 100
// boost prices by days (placeholders until the owner sets them)
export const BOOSTS = { 7: 10, 14: 18, 30: 30 };
export const SIMS = ['declined', 'low', 'timeout', 'check']; // stand-in answers for testing failures

const PROVIDER = { mtn: 'mtn', telecel: 'vod', at: 'atl' }; // the provider's names for the networks
const r2 = (n) => Math.round(n * 100) / 100;
export const chargeOf = (amount) => r2(amount * PAY_FEE);

export const paymentsOn = () => !!KEY || !LIVE;

// check the MoMo number and network sent with a payment; answers the request and returns null when wrong
export function momoOf(b, res) {
  const phone = cleanPhone(b.phone);
  if (!phone) return res.status(400).json({ error: 'Enter a 10-digit MoMo number starting with 0' }), null;
  if (!['mtn', 'telecel', 'at'].includes(b.network)) return res.status(400).json({ error: 'Pick a network' }), null;
  if (!paymentsOn()) return res.status(503).json({ error: 'Payments are not switched on yet. Try again later.' }), null;
  return { phone, network: b.network };
}

// call the provider's API
async function provider(path, body) {
  const res = await fetch('https://api.paystack.co' + path, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  return res.json().catch(() => ({}));
}

// what went wrong, in the words the pay screen uses
function reasonOf(text) {
  const t = String(text || '').toLowerCase();
  if (/insufficient|not enough|balance/.test(t)) return 'low';
  if (/time ?out|expired|abandon/.test(t)) return 'timeout';
  return 'declined';
}

// start a payment: save it, then send the MoMo prompt
export async function startPayment({ user, purpose, qty, amount, network, phone, sim, roomId = null }) {
  const ref = 'AGXP-' + crypto.randomBytes(6).toString('hex').toUpperCase();
  const charge = chargeOf(amount);
  const total = r2(amount + charge);
  const { rows } = await query(
    `insert into payments (ref, user_id, purpose, qty, amount, charge, total, network, phone, sim, room_id)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) returning *`,
    [ref, user.id, purpose, qty, amount, charge, total, network, phone, !KEY && SIMS.includes(sim) ? sim : null, roomId],
  );
  if (KEY) {
    // the email is only for the provider's records; set PAY_EMAIL_DOMAIN to AGENTX's own domain before going live
    const out = await provider('/charge', {
      email: `landlord-${user.id}@${process.env.PAY_EMAIL_DOMAIN || 'example.com'}`,
      amount: Math.round(total * 100),
      currency: 'GHS',
      reference: ref,
      mobile_money: { phone, provider: PROVIDER[network] },
    });
    const st = out.data?.status;
    if (!out.status || st === 'failed') await failPayment(ref, reasonOf(out.data?.gateway_response || out.message));
    else if (st === 'success') await settle(ref);
  }
  return rows[0];
}

async function failPayment(ref, reason) {
  await query("update payments set status = 'failed', fail_reason = $2 where ref = $1 and status = 'pending'", [ref, reason]);
}

// mark paid (even after Cancel: the provider confirmed the money), then add what was bought, only once
export async function settle(ref) {
  const db = await pool.connect();
  try {
    await db.query('begin');
    const { rows } = await db.query("update payments set status = 'success', paid_at = coalesce(paid_at, now()) where ref = $1 returning *", [ref]);
    const p = rows[0];
    if (p && !p.applied_at && p.user_id) {
      if (p.purpose === 'plan') {
        // new months start when the current paid time (or the free month) ends, or today if that has passed
        await db.query(
          `update users set plan_paid_until = greatest(coalesce(plan_paid_until, created_at + interval '30 days'), now()) + make_interval(days => 30 * $2)
            where id = $1`,
          [p.user_id, p.qty],
        );
      } else if (p.purpose === 'boost') {
        // added days start when the current boost ends, or now
        await db.query(
          'update rooms set boosted_until = greatest(coalesce(boosted_until, now()), now()) + make_interval(days => $2) where id = $1',
          [p.room_id, p.qty],
        );
      } else {
        await db.query('update users set sms_extra = sms_extra + $2 where id = $1', [p.user_id, p.qty]);
      }
      await db.query('update payments set applied_at = now() where id = $1', [p.id]);
    }
    await db.query('commit');
  } catch (e) {
    await db.query('rollback');
    throw e;
  } finally {
    db.release();
  }
}

// bring a pending payment up to date: ask the provider, or let the stand-in answer
export async function refresh(p) {
  if (p.status !== 'pending') return p;
  if (KEY) {
    const out = await provider('/transaction/verify/' + encodeURIComponent(p.ref));
    const st = out.data?.status;
    if (st === 'success') await settle(p.ref);
    else if (st === 'failed' || st === 'abandoned' || st === 'reversed') await failPayment(p.ref, reasonOf(out.data?.gateway_response || st));
  } else if (!LIVE && Date.now() - new Date(p.created_at).getTime() > 3000) {
    if (!p.sim) await settle(p.ref);
    else if (p.sim !== 'check') await failPayment(p.ref, p.sim);
  }
  const { rows } = await query('select * from payments where ref = $1', [p.ref]);
  return rows[0];
}

// the provider's message to our server (webhook): check it really came from the provider
export function signedByProvider(raw, signature) {
  if (!KEY || !signature) return false;
  const want = crypto.createHmac('sha512', KEY).update(raw).digest('hex');
  return want.length === String(signature).length && crypto.timingSafeEqual(Buffer.from(want), Buffer.from(String(signature)));
}

export const planAmount = (months) => PLAN_PRICE * months;

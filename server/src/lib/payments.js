import crypto from 'node:crypto';
import { query, pool } from '../db.js';
import { PLAN_PRICE, pausedSince } from './plan.js';
import { landlordBack } from './realtime.js';
import { cleanPhone } from './phone.js';
import { newRef, cedis } from './rent.js';
import { sendSms } from './sms.js';
import { saveCard, tellRenewed } from './cards.js';
import { coverBill, semKey } from './hostelPlan.js';
import { hostelSender, pushHostelStaff, sendPush } from './push.js';

// MoMo payments to AGENTX through the payment provider (Paystack).
// With PAYSTACK_SECRET_KEY set (test or live key) real prompts are sent. Without it, while developing,
// a stand-in approves each payment a few seconds after it starts, so the screens can be built and tested.
const KEY = process.env.PAYSTACK_SECRET_KEY || '';
const LIVE = process.env.NODE_ENV === 'production';
export const PAY_FEE = 0.0195; // the provider's charge in Ghana; the one paying covers all of it
export const SMS_PRICE = 0.05; // GH₵5 for 100
// boost prices by days (set by the owner: 7 days GH₵10, 14 days GH₵18, 30 days GH₵30)
export const BOOSTS = { 7: 10, 14: 18, 30: 30 };
export const SIMS = ['declined', 'low', 'timeout', 'check', 'otp']; // stand-in answers for testing failures ('otp': asks for a code, 123456 works)

const PROVIDER = { mtn: 'mtn', telecel: 'vod', at: 'atl' }; // the provider's names for the networks
const NET_NAME = { mtn: 'MTN MoMo', telecel: 'Telecel Cash', at: 'AirtelTigo Money' }; // on receipts
const r2 = (n) => Math.round(n * 100) / 100;
export const chargeOf = (amount) => r2(amount * PAY_FEE);

export const hasKey = !!KEY;
export const paymentsOn = () => !!KEY || !LIVE;

// check the MoMo number and network sent with a payment; answers the request and returns null when wrong
export function momoOf(b, res) {
  const phone = cleanPhone(b.phone);
  if (!phone) return (res.status(400).json({ error: 'Enter a 10-digit MoMo number starting with 0' }), null);
  if (!['mtn', 'telecel', 'at'].includes(b.network)) return (res.status(400).json({ error: 'Pick a network' }), null);
  if (!paymentsOn()) return (res.status(503).json({ error: 'Payments are not switched on yet. Try again later.' }), null);
  return { phone, network: b.network };
}

// call the provider's API (PAYSTACK_API_URL is only for tests against a fake server)
const API = process.env.PAYSTACK_API_URL || 'https://api.paystack.co';
export async function provider(path, body) {
  const res = await fetch(API + path, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  return { ...(await res.json().catch(() => ({}))), http: res.status };
}
// the provider clearly said no. An error page, a busy answer or no answer is not a no: the money may have moved, so ask again later
export const refused = (out) => out.data?.status === 'failed' || (out.status === false && !!out.message && !(out.http >= 500 || out.http === 429));
const verify = (ref) => provider('/transaction/verify/' + encodeURIComponent(ref));

// payments waiting for a one-time code (Telecel Cash can text one before the MoMo prompt).
// Kept in memory like sign-in tries: fine for one server. Lost on a restart, so the payment then goes on as "checking".
const OTP_TRIES = 3;
const OTP_MS = 5 * 60 * 1000;
const otpWait = new Map(); // ref -> { tries, until }
function waitForOtp(ref) {
  for (const [r, w] of otpWait) if (w.until < Date.now()) otpWait.delete(r);
  otpWait.set(ref, { tries: 0, until: Date.now() + OTP_MS });
}
// tries left when a pending payment is waiting for its code, else 0
export const otpLeft = (ref) => {
  const w = otpWait.get(ref);
  return w && w.until > Date.now() ? OTP_TRIES - w.tries : 0;
};

// what went wrong, in the words the pay screen uses
export function reasonOf(text) {
  const t = String(text || '').toLowerCase();
  if (/insufficient|not enough|balance/.test(t)) return 'low';
  if (/time ?out|expired|abandon/.test(t)) return 'timeout';
  return 'declined';
}

// start a payment: save it, then send the MoMo prompt
// Rent (purpose 'rent') goes to the landlord's own account at the provider (a subaccount); AGENTX keeps the charge plus its fee.
// Hostel fees (purpose 'fee') come from a student (no AGENTX account) and go to the hostel's account; AGENTX keeps only the charge.
export async function startPayment({
  user = null,
  purpose,
  qty,
  amount,
  network,
  phone,
  sim,
  roomId = null,
  tenantId = null,
  fee = 0,
  subaccount = null,
  hostelId = null,
  studentId = null,
  credit = 0, // already taken off this hostel bill
}) {
  const ref = 'AGXP-' + crypto.randomBytes(6).toString('hex').toUpperCase();
  const charge = chargeOf(amount);
  const total = r2(amount + charge);
  const { rows } = await query(
    `insert into payments (ref, user_id, purpose, qty, amount, charge, total, network, phone, sim, room_id, tenant_id, fee, hostel_id, student_id, credit)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16) returning *`,
    [
      ref,
      user?.id || null,
      purpose,
      qty,
      amount,
      charge,
      total,
      network,
      phone,
      !KEY && SIMS.includes(sim) ? sim : null,
      roomId,
      tenantId,
      fee,
      hostelId,
      studentId,
      credit,
    ],
  );
  if (KEY) {
    // the email is only for the provider's records; set PAY_EMAIL_DOMAIN to AGENTX's own domain before going live
    const out = await provider('/charge', {
      email: `${user ? 'user-' + user.id : 'student-' + studentId}@${process.env.PAY_EMAIL_DOMAIN || 'example.com'}`,
      amount: Math.round(total * 100),
      currency: 'GHS',
      reference: ref,
      mobile_money: { phone, provider: PROVIDER[network] },
      // rent: the landlord's subaccount gets the rest; AGENTX takes the charge and its fee, and pays the provider from it
      ...(subaccount ? { subaccount, transaction_charge: Math.round((charge + fee) * 100), bearer: 'account' } : {}),
    }).catch((e) => (console.error(`no answer for ${ref}: ${e.message}`), {})); // the prompt may have been sent: the payment stays open and is checked
    const st = out.data?.status;
    if (refused(out)) await failPayment(ref, reasonOf(out.data?.gateway_response || out.message));
    else if (st === 'success' && paidInFull(rows[0], out.data)) await settle(ref);
    else if (st === 'send_otp') waitForOtp(ref);
  } else if (sim === 'otp') waitForOtp(ref);
  return rows[0];
}

export async function failPayment(ref, reason) {
  await query("update payments set status = 'failed', fail_reason = $2 where ref = $1 and status = 'pending'", [ref, reason]);
}

// mark paid (even after Cancel: the provider confirmed the money), then add what was bought, only once
// the provider's word that money came in counts only when it is in cedis and the full amount we asked for
export function paidInFull(p, data) {
  const ok = !!p && data?.currency === 'GHS' && Number(data?.amount) === Math.round(Number(p.total) * 100);
  if (p && !ok) console.warn(`payment ${p.ref}: not settled, the provider sent ${data?.currency} ${data?.amount}`);
  return ok;
}

// the provider confirmed a payment: add what was bought, and keep the card when it was a first card payment
export async function settlePaid(p, data) {
  if (!paidInFull(p, data)) return;
  await saveCard(p, data).catch((e) => console.error(`[card] not saved for ${p.ref}:`, e.message)); // first, so 'paid' means the card is ready too
  await settle(p.ref);
}

// before charging again for a payment that failed: ask if its money came in after all (then it is added now).
// Throws when the provider gives no clear answer, so nothing is charged on a guess
export async function paidAfterAll(p) {
  if (!KEY) return false;
  const out = await verify(p.ref);
  if (out.data?.status === 'success') return (await settlePaid(p, out.data), true);
  if (!out.status && !refused(out)) throw new Error(`no clear answer about ${p.ref}`);
  return false;
}

export async function settle(ref) {
  const db = await pool.connect();
  let tell = null;
  let fee = null;
  let plan = null;
  let renewed = null;
  let back = null; // a landlord whose plan was paused until this payment
  try {
    await db.query('begin');
    // money for a renewal that was already charged again: it gets its own key, so it is still recorded
    const { rows } = await db.query(
      `update payments set status = 'success', paid_at = coalesce(paid_at, now()),
         renew_key = case when auto and status = 'failed' and exists (
           select 1 from payments o where o.id <> payments.id and o.auto and o.renew_key = payments.renew_key and o.status in ('pending', 'success')
              and o.hostel_id is not distinct from payments.hostel_id and (payments.hostel_id is not null or o.user_id = payments.user_id)) then renew_key || '-' || ref else renew_key end
        where ref = $1 returning *`,
      [ref],
    );
    const p = rows[0];
    if (p && !p.applied_at && p.purpose === 'fee' && p.student_id) {
      // a hostel fee: it goes on the student's payments for this semester, with the payment's reference
      const { rows: h } = await db.query('select cur_sem from hostels where id = $1', [p.hostel_id]);
      await db.query(
        "insert into hostel_payments (hostel_id, student_id, amount, how, by_name, sem_id, ref) values ($1, $2, $3, 'app', 'Paid in the app', $4, $5)",
        [p.hostel_id, p.student_id, Number(p.amount), h[0]?.cur_sem || null, p.ref],
      );
      await db.query('update payments set applied_at = now() where id = $1', [p.id]);
      fee = p;
    } else if (p && !p.applied_at && p.user_id) {
      if (p.purpose === 'plan') {
        const since = await pausedSince(p.user_id).catch(() => null); // never stops the payment
        if (since) back = { id: p.user_id, since };
        // new months start when the current paid time (or the free month) ends, or today if that has passed
        await db.query(
          `update users set plan_paid_until = greatest(coalesce(plan_paid_until, created_at + interval '30 days'), now()) + make_interval(days => 30 * $2)
            where id = $1`,
          [p.user_id, p.qty],
        );
      } else if (p.purpose === 'boost') {
        // added days start when the current boost ends, or now
        await db.query('update rooms set boosted_until = greatest(coalesce(boosted_until, now()), now()) + make_interval(days => $2) where id = $1', [
          p.room_id,
          p.qty,
        ]);
      } else if (p.purpose === 'rent') {
        // the months go onto the tenancy, with a receipt the tenant and landlord both see
        const { rows: t } = await db.query('select paid_months from tenants where id = $1 for update', [p.tenant_id]);
        if (t.length) {
          const rref = await newRef(db);
          await db.query(
            "insert into rent_payments (ref, tenant_id, months, from_month, amount, source, method, charge) values ($1, $2, $3, $4, $5, 'app', $6, $7)",
            [rref, p.tenant_id, p.qty, t[0].paid_months, Number(p.amount), NET_NAME[p.network] + ' ••' + p.phone.slice(-4), Number(p.charge)],
          );
          await db.query('update payments set rent_ref = $2 where id = $1', [p.id, rref]);
          await db.query('update tenants set paid_months = paid_months + $2 where id = $1', [p.tenant_id, p.qty]);
          tell = p;
        }
      } else if (p.purpose === 'hbill' || p.purpose === 'hpro' || p.purpose === 'hsms' || p.purpose === 'hcard') {
        // a hostel's plan: SMS are added, Pro starts now, or the money goes towards the semester bill (paid tools work again once it is covered)
        plan = p;
        if (p.purpose === 'hsms') await db.query('update hostels set sms_extra = sms_extra + $2 where id = $1', [p.hostel_id, p.qty]);
        else {
          const { rows: hr } = await db.query('select plan, bill, trial, sem_year, sem_no from hostels where id = $1 for update', [p.hostel_id]);
          const h = hr[0];
          if (h && p.purpose === 'hpro' && h.plan !== 'pro' && !h.trial && h.bill == null && Number(p.qty) === semKey(h))
            await db.query("update hostels set plan = 'pro', plan_next = null, sem_paid = sem_paid || jsonb_build_object($2::text, 'pro') where id = $1", [p.hostel_id, String(p.qty)]);
          else if (h) {
            // never lost: paid twice, paid late or less than the bill now, it stays as credit for this bill or the next one
            await db.query('update hostels set plan_credit = plan_credit + $2 where id = $1', [p.hostel_id, p.amount]);
            const { paid, left } = await coverBill(db, p.hostel_id);
            p.left = left;
            p.kept = !paid;
            if (p.kept) await db.query('update payments set kept = true where id = $1', [p.id]);
            else if (p.purpose === 'hbill') await db.query('update payments set qty = $2 where id = $1', [p.id, semKey(h)]);
          }
        }
      } else if (p.purpose === 'credit') {
        // old call credit (phone calls were removed): nothing to add, so it never turns into SMS
      } else {
        await db.query('update users set sms_extra = sms_extra + $2 where id = $1', [p.user_id, p.qty]);
      }
      await db.query('update payments set applied_at = now() where id = $1', [p.id]);
      // paid another way after the card failed: the failure no longer matters
      if (p.purpose === 'plan' || p.purpose === 'hbill')
        await db.query('update saved_cards set fail = null where hostel_id = $1 or (user_id = $2 and $1::bigint is null)', [p.hostel_id || null, p.user_id]);
      if (p.auto) [renewed, plan] = [p, null]; // a card renewal has its own message
    }
    await db.query('commit');
  } catch (e) {
    await db.query('rollback');
    throw e;
  } finally {
    db.release();
  }
  if (back) await landlordBack(back.id, back.since).catch((e) => console.error(e));
  if (tell) await tellLandlord(tell).catch((e) => console.error(e));
  if (fee) await feeReceipt(fee).catch((e) => console.error(e));
  if (plan) await planReceipt(plan).catch((e) => console.error(e));
  if (renewed) await tellRenewed(renewed).catch((e) => console.error(e));
}

// SMS receipt to the manager for a hostel plan or SMS payment
async function planReceipt(p) {
  const { rows } = await query('select h.name, h.semester, coalesce(u.phone, u.email) as payer from hostels h left join users u on u.id = $2 where h.id = $1', [p.hostel_id, p.user_id]);
  if (!rows[0]) return;
  const what = p.purpose === 'hcard' ? 'saving a card. It comes off your next bill' : p.kept ? `your plan. ${p.left ? cedis(p.left) + ' is left to pay for ' + rows[0].semester : 'It comes off your next bill'}` : p.purpose === 'hsms' ? p.qty + ' SMS' : p.purpose === 'hpro' ? 'Pro for ' + rows[0].semester : 'your plan for ' + rows[0].semester;
  await sendSms(p.network === 'card' ? rows[0].payer : p.phone, `AGENTX: ${rows[0].name} paid ${cedis(Number(p.total))} for ${what}. Ref ${p.ref}. Thank you.`);
}

// SMS receipt to the student for a fee paid in the app
async function feeReceipt(p) {
  // the hostel's managers and porters: a fee came in
  const { rows: who } = await query('select name from hostel_students where id = $1', [p.student_id]);
  const from = await hostelSender(p.hostel_id);
  pushHostelStaff(p.hostel_id, { from, body: `Fee received: ${who[0]?.name || 'A student'} paid ${cedis(Number(p.amount))} by MoMo.`, url: '/hostel', tag: 'fee' });
  sendPush('student', p.student_id, { from, title: 'Payment received', body: `Payment received: you paid ${cedis(Number(p.amount))} by MoMo. Ref ${p.ref}.`, url: '/hostels/student', tag: 'fee' });
  const { rows } = await query(
    `select s.phone, s.fee + s.debt as due, h.name,
            (select coalesce(sum(amount), 0) from hostel_payments x where x.student_id = s.id and x.sem_id is not distinct from h.cur_sem) as paid
       from hostel_students s join hostels h on h.id = s.hostel_id where s.id = $1`,
    [p.student_id],
  );
  const r = rows[0];
  if (r)
    await sendSms(
      r.phone,
      `AGENTX: You paid ${cedis(Number(p.amount))} to ${r.name} by MoMo. Ref ${p.ref}. You have paid ${cedis(Number(r.paid))} of ${cedis(Number(r.due))}.`,
    );
}

// SMS the landlord that rent came in (inline for now; goes on the pg-boss queue later)
async function tellLandlord(p) {
  const { rows } = await query('select t.name, coalesce(u.phone, u.email) as phone, u.id as landlord_id, u.notif_rent from tenants t join users u on u.id = t.landlord_id where t.id = $1', [
    p.tenant_id,
  ]);
  if (rows.length && rows[0].notif_rent !== false)
    sendPush('user', rows[0].landlord_id, {
      title: 'Rent received',
      body: `${rows[0].name} paid ${cedis(Number(p.amount))} rent by MoMo. It goes to your payout account.`,
      url: '/landlord',
      tag: 'rent',
    });
  if (rows.length)
    await sendSms(
      rows[0].phone,
      `${rows[0].name} paid ${cedis(Number(p.amount))} rent (${p.qty === 1 ? '1 month' : p.qty + ' months'}) by MoMo on AGENTX. It goes to your payout account.`,
    );
}

// the landlord's account at the provider that rent goes into, made from their payout MoMo or bank (made again if that changes).
// Returns the code, '' while developing without keys, or null when the landlord has no payout yet.
export const subaccountFor = (landlordId) => subaccountOf('users', landlordId);
// the same for a hostel: its fees go to the hostel's payout MoMo or bank
export const hostelSubaccount = (hostelId) => subaccountOf('hostels', hostelId);
async function subaccountOf(table, id) {
  const { rows } = await query(
    `select name, payout_kind, payout_network, payout_bank, payout_number, pay_subaccount, pay_subaccount_for from ${table} where id = $1`,
    [id],
  );
  const u = rows[0];
  if (!u?.payout_kind || !u.payout_number) return null;
  if (!KEY) return '';
  const forWhat = [u.payout_kind, u.payout_network || u.payout_bank, u.payout_number].join(':');
  if (u.pay_subaccount && u.pay_subaccount_for === forWhat) return u.pay_subaccount;
  // the provider's code for the network or bank
  let code = u.payout_kind === 'momo' ? { mtn: 'MTN', telecel: 'VOD', at: 'ATL' }[u.payout_network] : null;
  if (!code) {
    const banks = await provider('/bank?currency=GHS');
    const want = String(u.payout_bank || '')
      .toLowerCase()
      .split(/[\s(]/)[0];
    code = (banks.data || []).find((b) => b.name.toLowerCase().includes(want))?.code;
  }
  if (!code) return null;
  const out = await provider('/subaccount', { business_name: u.name, settlement_bank: code, account_number: u.payout_number, percentage_charge: 0 });
  const sub = out.data?.subaccount_code;
  if (!sub) return null;
  await query(`update ${table} set pay_subaccount = $2, pay_subaccount_for = $3 where id = $1`, [id, sub, forWhat]);
  return sub;
}

// bring a pending payment up to date: ask the provider, or let the stand-in answer
export async function refresh(p) {
  if (p.status !== 'pending') return p;
  const w = otpWait.get(p.ref);
  if (w && w.until > Date.now()) return p; // waiting for the payer's code: nothing to ask yet
  if (w) (otpWait.delete(p.ref), await failPayment(p.ref, 'timeout'));
  else if (KEY) {
    const out = await verify(p.ref);
    const st = out.data?.status;
    // a card page not finished yet says "abandoned" (and a charge that never arrived is "not found"): give it time first
    const age = Date.now() - new Date(p.created_at).getTime();
    const wait = p.network === 'card' && age < (p.auto ? (p.auth_url ? 48 : 1) : 1) * 36e5;
    if (st === 'success') await settlePaid(p, out.data);
    else if (wait && st !== 'failed') return p;
    // the provider never got it (a MoMo prompt is given 10 minutes): 'error' is not the card's fault, so a renewal is tried again
    else if ((p.network === 'card' || age > 6e5) && refused(out) && /not found/i.test(out.message)) await failPayment(p.ref, p.auto ? 'error' : 'timeout');
    else if (st === 'failed' || st === 'abandoned' || st === 'reversed') await failPayment(p.ref, reasonOf(out.data?.gateway_response || st));
  } else if (!LIVE && Date.now() - new Date(p.created_at).getTime() > 3000) {
    if (!p.sim)
      await settlePaid(p, {
        currency: 'GHS',
        amount: Math.round(Number(p.total) * 100),
        authorization: { authorization_code: 'AUTH_standin', reusable: true, brand: 'visa', last4: '4081', exp_month: '12', exp_year: '2030' },
      });
    else if (p.sim !== 'check') await failPayment(p.ref, p.sim);
  }
  const { rows } = await query('select * from payments where ref = $1', [p.ref]);
  return rows[0];
}

// the payer typed the one-time code: pass it on. Returns {} when it went through (the screen's check shows what happens next),
// or { error, status, done } when it did not (done: the payment has ended and must be started again)
export async function submitOtp(p, code) {
  const w = otpWait.get(p.ref);
  if (p.status !== 'pending' || !w) return { error: 'This payment is not waiting for a code.', status: 409, done: true };
  if (w.until <= Date.now()) {
    otpWait.delete(p.ref);
    await failPayment(p.ref, 'timeout');
    return { error: 'The code has expired. Start the payment again.', status: 410, done: true };
  }
  if (KEY) {
    const out = await provider('/charge/submit_otp', { otp: code, reference: p.ref }).catch(() => null);
    if (!out || (!out.status && !out.message)) return { error: "We couldn't reach the network. Try the code again.", status: 502 };
    const st = out.data?.status;
    if (out.status && st && st !== 'send_otp') {
      otpWait.delete(p.ref);
      if (st === 'success') {
        if (paidInFull(p, out.data)) await settle(p.ref);
      } else if (st === 'failed') await failPayment(p.ref, reasonOf(out.data?.gateway_response || out.message));
      return {}; // otherwise the MoMo prompt comes next
    }
  } else if (code === '123456') {
    otpWait.delete(p.ref);
    await settle(p.ref);
    return {};
  }
  // a wrong code
  w.tries++;
  if (w.tries >= OTP_TRIES) {
    otpWait.delete(p.ref);
    await failPayment(p.ref, 'declined');
    return { error: 'Too many wrong codes. Start the payment again.', status: 400, done: true };
  }
  const left = OTP_TRIES - w.tries;
  return { error: `That code isn't right. ${left} ${left === 1 ? 'try' : 'tries'} left.`, status: 400 };
}

// the provider's message to our server (webhook): check it really came from the provider
export function signedByProvider(raw, signature) {
  if (!KEY || !signature) return false;
  const want = crypto.createHmac('sha512', KEY).update(raw).digest('hex');
  return want.length === String(signature).length && crypto.timingSafeEqual(Buffer.from(want), Buffer.from(String(signature)));
}

export const planAmount = (months) => PLAN_PRICE * months;

// send money from the AGENTX balance to someone's MoMo (marketer payouts).
// Returns { status: 'success' | 'pending' | 'failed', transfer, reason }. With a key the provider decides, and its
// webhook confirms later; without one, while developing, the stand-in pays at once. Live without a key: refused.
export async function sendMomo({ name, phone, network, amount, ref, reason }) {
  if (!KEY) return LIVE ? { status: 'failed', reason: 'Payouts are not set up yet.' } : { status: 'success', transfer: 'SIM-' + ref };
  const rec = await provider('/transferrecipient', {
    type: 'mobile_money',
    name,
    account_number: cleanPhone(phone),
    bank_code: { mtn: 'MTN', telecel: 'VOD', at: 'ATL' }[network],
    currency: 'GHS',
  });
  const recipient = rec.data?.recipient_code;
  if (!recipient) return { status: 'failed', reason: rec.message || 'The MoMo number was not accepted.' };
  const out = await provider('/transfer', { source: 'balance', amount: Math.round(amount * 100), recipient, reference: ref, reason }).catch(() => ({}));
  const st = out.data?.status;
  // no clear answer: it may have been sent, so it stays pending and the payout check asks (never paid twice)
  if (refused(out) || st === 'reversed') return { status: 'failed', reason: out.message || 'The transfer did not go through.' };
  return { status: st === 'success' ? 'success' : 'pending', transfer: out.data?.transfer_code };
}

// a payout's final answer, from the webhook or from the check below. Only a pending payout changes,
// so when both arrive the second one does nothing. A failed payout counts as owed again.
const PAYOUT_TABLES = ['marketer_payouts', 'staff_payouts'];
export async function payoutDone(ref, ok, reason) {
  let n = 0;
  for (const table of PAYOUT_TABLES) {
    const { rows } = await query(
      `update ${table} set status = $2, paid_at = case when $2 = 'success' then now() else paid_at end, fail_reason = $3
        where ref = $1 and status = 'pending' returning *`,
      [ref, ok ? 'success' : 'failed', ok ? null : reason || 'The transfer did not go through.'],
    );
    n += rows.length;
    // a phone alert to whoever was paid
    for (const r of rows) {
      const kind = table === 'marketer_payouts' ? 'marketer' : 'staff';
      const msg = ok
        ? { title: 'Payout sent', body: `${cedis(Number(r.amount))} was sent to your MoMo.`, tag: 'payout' }
        : { title: 'Payout failed', body: `${cedis(Number(r.amount))} could not be sent. ${r.fail_reason || ''}`.trim(), tag: 'payout' };
      sendPush(kind, kind === 'marketer' ? r.marketer_id : r.staff_id, { ...msg, url: '/' });
    }
  }
  return n;
}

// what the provider's transfer statuses mean for us; others (pending, otp, received, processing) are still on the way
const TRANSFER_END = { success: true, failed: false, reversed: false, abandoned: false, blocked: false, rejected: false };
export const transferReason = (d, st) => d?.gateway_response || 'Transfer ' + st;

// ask the provider about payouts still pending after 2 minutes, in case its webhook never came.
// Runs every 15 minutes, and when a pay or Money list opens (soon: at most once a minute). Returns how many it settled.
let lastCheck = 0;
export async function checkPayouts({ soon = false } = {}) {
  if (!KEY || (soon && Date.now() - lastCheck < 60 * 1000)) return 0;
  lastCheck = Date.now();
  const { rows } = await query(
    `(select ref, created_at < now() - interval '1 hour' as old from marketer_payouts where status = 'pending' and created_at < now() - interval '2 minutes'
      union all select ref, created_at < now() - interval '1 hour' from staff_payouts where status = 'pending' and created_at < now() - interval '2 minutes')
     limit 30`,
  );
  let n = 0;
  for (const { ref, old } of rows) {
    const out = await provider('/transfer/verify/' + encodeURIComponent(ref)).catch(() => null);
    const st = out?.data?.status;
    if (st in TRANSFER_END) n += await payoutDone(ref, TRANSFER_END[st], transferReason(out.data, st));
    // the provider never got it: owed again
    else if (old && out && refused(out) && /not found/i.test(out.message)) n += await payoutDone(ref, false, 'The transfer was not sent.');
  }
  return n;
}

// before a pay list shows: check pending payouts, but never keep the list waiting more than 4 seconds
export const freshPayouts = () =>
  Promise.race([checkPayouts({ soon: true }).catch((e) => console.error('payout check:', e.message)), new Promise((ok) => setTimeout(ok, 4000))]);

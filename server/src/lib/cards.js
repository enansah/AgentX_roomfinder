import crypto from 'node:crypto';
import { query } from '../db.js';
import { planOf, PLAN_PRICE } from './plan.js';
import { netBill, semKey } from './hostelPlan.js';
import { APP_URL, cedis, dayText } from './rent.js';
import { sendSms } from './sms.js';
import { sendPush } from './push.js';
import { chargeOf, failPayment, hasKey, paidAfterAll, paidInFull, paymentsOn, provider, reasonOf, refresh, refused, settle } from './payments.js';

// Cards that renew a plan by themselves (landlords monthly, hostels each semester).
// The payer types the card on the provider's own page and pays once; the provider then gives us a code we can charge again.
const DAY = 864e5;
const TRY_DAYS = [0, 2, 5]; // the first charge, then again 2 and 5 days later
const GRACE_DAYS = 7; // a landlord's plan is paused after this, and the card is left alone
const REMIND_DAYS = 3;
const newRef = () => 'AGXP-' + crypto.randomBytes(6).toString('hex').toUpperCase();
const totalOf = (amount) => Math.round((amount + chargeOf(amount)) * 100) / 100;
export const cardName = (c) => (c.brand ? c.brand[0].toUpperCase() + c.brand.slice(1) : 'card') + ' ending ' + c.last4;

// start a first card payment: returns the provider's page to open. back: the app page they return to
export async function startCard({ user, hostelId = null, purpose, qty, amount, credit = 0, back, origin }) {
  const ref = newRef();
  const total = totalOf(amount);
  const email = `user-${user.id}@${process.env.PAY_EMAIL_DOMAIN || 'example.com'}`;
  await query(
    `insert into payments (ref, user_id, purpose, qty, amount, charge, total, network, phone, hostel_id, credit)
     values ($1, $2, $3, $4, $5, $6, $7, 'card', '', $8, $9)`,
    [ref, user.id, purpose, qty, amount, chargeOf(amount), total, hostelId, credit],
  );
  // back to the address they are using, when it is one of ours; else the app's main address
  const site = (process.env.NODE_ENV !== 'production' && /^https?:\/\/[\w.:-]+$/.test(origin || '') ? origin : APP_URL).replace(/\/$/, '');
  const url = `${site}${back}?card=${ref}`;
  if (!hasKey) return { ref, url }; // while developing without a key, the stand-in approves it
  const out = await provider('/transaction/initialize', {
    email,
    amount: Math.round(total * 100),
    currency: 'GHS',
    reference: ref,
    channels: ['card'],
    callback_url: url,
    metadata: { cancel_action: url + '&cancel=1' },
  }).catch((e) => ({ message: e.message }));
  if (!out.data?.authorization_url) {
    console.error(`[card] page not opened for ${ref}: ${out.message}`);
    await failPayment(ref, 'declined');
    return { error: "We couldn't open the card page. Please try again in a few minutes." };
  }
  return { ref, url: out.data.authorization_url };
}

// after a first card payment: keep the provider's code, once per payment (a repeated message can't bring back a removed card)
export async function saveCard(p, data) {
  const a = data?.authorization;
  if (p.network !== 'card' || p.auto || !a?.authorization_code || !a.reusable) return;
  const { rows } = await query("update payments set card_saved = true, phone = $2 where ref = $1 and not card_saved returning id", [p.ref, String(a.last4 || '')]);
  if (!rows.length) return;
  const who = p.hostel_id ? 'hostel_id' : 'user_id';
  const { rows: old } = await query(`select auth_code from saved_cards where ${who} = $1`, [p.hostel_id || p.user_id]);
  await query(
    `insert into saved_cards (${who}, auth_code, email, brand, last4, exp_month, exp_year, added_by) values ($1, $2, $3, $4, $5, $6, $7, $8)
     on conflict (${who}) do update set added_by = excluded.added_by, auth_code = excluded.auth_code, email = excluded.email, brand = excluded.brand, last4 = excluded.last4,
       exp_month = excluded.exp_month, exp_year = excluded.exp_year, auto_on = true, remind_key = null, try_key = null, tries = 0, try_from = null, fail = null, created_at = now()`,
    [
      p.hostel_id || p.user_id,
      a.authorization_code,
      data.customer?.email || `user-${p.user_id}@${process.env.PAY_EMAIL_DOMAIN || 'example.com'}`,
      String(a.brand || a.card_type || '').trim().toLowerCase(),
      String(a.last4 || ''),
      String(a.exp_month || ''),
      String(a.exp_year || ''),
      p.user_id,
    ],
  );
  forget(old.filter((c) => c.auth_code !== a.authorization_code)); // a changed card: the provider forgets the old one
}

const COL = { user: 'user_id', hostel: 'hostel_id' };
// a hostel's card counts only while the manager who added it still manages the hostel
const MINE = `(c.hostel_id is null or exists (select 1 from hostel_staff s where s.hostel_id = c.hostel_id and s.user_id = c.added_by and s.role = 'manager'))`;

// the saved card as the app shows it (never the provider's code)
export async function cardOf(kind, id) {
  const { rows } = await query(
    `select c.*, ${MINE} as mine, (select p.auth_url from payments p where p.${COL[kind]} = $1 and p.auto and p.hostel_id is not distinct from c.hostel_id and p.status = 'pending' and p.auth_url is not null order by p.id desc limit 1) as approve
       from saved_cards c where c.${COL[kind]} = $1`,
    [id],
  );
  const c = rows[0];
  if (!c) return null;
  const again = c.fail && c.tries < TRY_DAYS.length ? new Date(new Date(c.try_from).getTime() + TRY_DAYS[c.tries] * DAY).toISOString() : null;
  return { brand: c.brand, last4: c.last4, exp: c.exp_month && c.exp_year ? c.exp_month + '/' + c.exp_year.slice(-2) : '', on: c.auto_on && c.mine, fail: c.fail, again, approve: c.approve };
}

// turn renewal on or off; turning it on starts the tries again
export async function setRenew(kind, id, on) {
  const { rows } = await query(
    `update saved_cards set auto_on = $2, tries = case when $2 then 0 else tries end, try_key = case when $2 then null else try_key end, fail = case when $2 then null else fail end
      where ${COL[kind]} = $1 returning id`,
    [id, !!on],
  );
  return rows.length > 0;
}

// remove the card here, and tell the provider to forget it
const forget = (rows) => {
  for (const c of hasKey ? rows : [])
    provider('/customer/deactivate_authorization', { authorization_code: c.auth_code })
      .then((o) => o.status || console.error('[card] not removed at the provider:', o.message))
      .catch((e) => console.error('[card] not removed at the provider:', e.message));
  return rows.length > 0;
};
export const dropCard = async (kind, id) => forget((await query(`delete from saved_cards where ${COL[kind]} = $1 returning auth_code`, [id])).rows);
// a deleted account takes its cards with it, a hostel's too
export const dropCardsOf = async (userId) => forget((await query('delete from saved_cards where user_id = $1 or added_by = $1 returning auth_code', [userId])).rows);

// ---------- the renewal job ----------

// what a card has to pay for next: { key, due, amount, purpose, qty } (credit: already taken off a hostel's bill), or null when nothing is due yet (then `next` says when)
function dueOf(c) {
  if (c.hostel_id) {
    if (c.bill == null) return null;
    const key = 'sem-' + semKey(c);
    return { key, due: c.try_key === key && c.try_from ? new Date(c.try_from) : new Date(), ...netBill(c.bill, c.plan_credit), purpose: 'hbill', qty: semKey(c) };
  }
  const paidTo = new Date(planOf(c.joined, c.plan_paid_until).paidTo);
  return { key: paidTo.toISOString(), due: paidTo, end: new Date(paidTo.getTime() + GRACE_DAYS * DAY), amount: PLAN_PRICE, purpose: 'plan', qty: 1 };
}

const CARDS = `
  select c.*, u.created_at as joined, u.plan_paid_until, h.name as hostel, h.bill, h.plan_credit, h.sem_year, h.sem_no,
         m.id as to_id, coalesce(m.phone, m.email) as to_phone
    from saved_cards c
    left join users u on u.id = c.user_id
    left join hostels h on h.id = c.hostel_id
    left join lateral (
      select x.id, x.phone, x.email from users x where x.id = coalesce(c.user_id, c.added_by)) m on true`;
const oneCard = async (id) => (await query(CARDS + ' where c.id = $1', [id])).rows[0];
const cardFor = async (p) => (await query(CARDS + (p.hostel_id ? ' where c.hostel_id = $1' : ' where c.user_id = $1'), [p.hostel_id || p.user_id])).rows[0];

// a phone alert and an SMS (or email) to the landlord or the hostel's manager
async function tell(c, title, body) {
  if (!c?.to_id) return;
  sendPush('user', c.to_id, { title, body, url: c.hostel_id ? '/hostel' : '/landlord/plan', tag: 'plan' });
  await sendSms(c.to_phone, 'AGENTX: ' + (c.hostel ? c.hostel + '. ' : '') + body);
}

// a renewal went through (called once, when the months or the semester were added)
export async function tellRenewed(p) {
  const c = await cardFor(p);
  if (!c) return;
  await query('update saved_cards set fail = null where id = $1', [c.id]);
  const until = p.hostel_id ? (p.left ? `${cedis(p.left)} is left to pay for this semester.` : p.kept ? 'It comes off your next bill.' : 'Your plan for this semester is paid.') : `Your plan is paid until ${dayText(planOf(c.joined, c.plan_paid_until).paidTo)}.`;
  await tell(c, 'Plan renewed', `Your ${cardName(c)} was charged ${cedis(p.total)}. ${until} Ref ${p.ref}.`);
}

// a renewal did not go through: say why, and when we try again
async function tellFailed(p, why) {
  const c = await cardFor(p);
  if (!c) return;
  await query('update saved_cards set fail = $2 where id = $1', [c.id, why || 'declined']);
  const left = c.tries < TRY_DAYS.length;
  const again = left ? `We will try again on ${dayText(new Date(c.try_from).getTime() + TRY_DAYS[c.tries] * DAY)}.` : "We won't try this card again.";
  await tell(c, 'Card payment failed', `Your ${cardName(c)} did not pay ${cedis(p.total)}${why === 'low' ? ' (not enough money)' : ''}. ${again} You can pay by MoMo or change the card in ${c.hostel_id ? 'Plan' : 'Your plan'}.`);
}

// our own key or account has a problem: no card is charged for a few hours, instead of failing every 15 minutes
const HOLD_MS = 6 * 3600e3;
let holdUntil = 0;
// a try that never reached the card doesn't count
const giveBack = (id) => query('update saved_cards set tries = greatest(tries - 1, 0) where id = $1', [id]);

// charge one card for what is due
async function renew(c) {
  const d = dueOf(c);
  if (!d || !(d.amount > 0)) return null;
  const tries = c.try_key === d.key ? c.tries : 0;
  const from = tries ? new Date(c.try_from) : d.due; // later tries count from the day of the first one
  const now = Date.now();
  if (now < holdUntil || tries >= TRY_DAYS.length || now < from.getTime() + TRY_DAYS[tries] * DAY || (d.end && now >= d.end.getTime())) return null;
  // they are paying by hand right now: wait for that
  const own = c.hostel_id ? 'hostel_id' : 'user_id';
  const { rows: busy } = await query(`select 1 from payments where ${own} = $1 and purpose = $2 and status = 'pending' and not auto and created_at > now() - interval '30 minutes' limit 1`, [c[own], d.purpose]);
  if (busy.length) return null;
  // an earlier try failed: make sure its money really didn't come in before charging again
  const { rows: past } = await query(`select * from payments where ${own} = $1 and auto and renew_key = $2 and status = 'failed' and fail_reason is distinct from 'cancelled' order by id desc limit 1`, [c[own], d.key]);
  if (past[0] && (await paidAfterAll(past[0]))) return 'paid';

  const ref = newRef();
  let p;
  try {
    p = (
      await query(
        `insert into payments (ref, user_id, purpose, qty, amount, charge, total, network, phone, hostel_id, auto, renew_key, credit)
         values ($1, $2, $3, $4, $5, $6, $7, 'card', $8, $9, true, $10, $11) returning *`,
        [ref, c.to_id, d.purpose, d.qty, d.amount, chargeOf(d.amount), totalOf(d.amount), c.last4, c.hostel_id, d.key, d.credit || 0],
      )
    ).rows[0];
  } catch (e) {
    if (e.code === '23505') return null; // this month or semester is already paid, or being charged
    throw e;
  }
  // look again: paid by hand, turned off, changed or removed since we read it
  const { rows: ok } = await query(
    `update saved_cards set try_key = $2, tries = $3, try_from = $4 where id = $1 and auto_on and auth_code = $5 and tries = $6 returning id`,
    [c.id, d.key, tries + 1, tries ? from : new Date(), c.auth_code, c.tries],
  );
  const fresh = ok.length ? dueOf(await oneCard(c.id)) : null;
  if (!fresh || fresh.key !== d.key) {
    await failPayment(ref, 'cancelled');
    return null;
  }

  if (!hasKey) return (await settle(ref), 'paid');
  let out;
  try {
    out = await provider('/transaction/charge_authorization', { authorization_code: c.auth_code, email: c.email, amount: Math.round(Number(p.total) * 100), currency: 'GHS', reference: ref });
  } catch (e) {
    console.error(`[card] no answer for ${ref}: ${e.message}`); // it may have gone through: checked on the next run
    return 'waiting';
  }
  if (out.data?.status === 'success' && paidInFull(p, out.data)) return (await settle(ref), 'paid');
  if (out.data?.paused && out.data.authorization_url) {
    await query('update payments set auth_url = $2 where ref = $1', [ref, out.data.authorization_url]);
    await tell(c, 'Approve your card payment', `Your bank wants you to approve ${cedis(p.total)} for your plan. Open ${c.hostel_id ? 'Plan' : 'Your plan'} in the app to approve it.`);
    return 'waiting';
  }
  // our own key or account is the problem, not the card: don't count the try or bother the payer
  if (refused(out) && !out.data && (out.http === 401 || /key|merchant|business/i.test(out.message))) {
    holdUntil = Date.now() + HOLD_MS;
    console.error(`[card] ${ref} not charged, renewals wait 6 hours: ${out.message}`);
    await failPayment(ref, 'error');
    await giveBack(c.id);
    return null;
  }
  if (!refused(out)) return 'waiting'; // still going, or no clear answer: checked on the next runs
  const why = reasonOf(out.data?.gateway_response || out.message);
  await failPayment(ref, why);
  await tellFailed(p, why);
  return 'failed';
}

// a new semester started: charge the hostel's card straight away, so nothing pauses in between
export async function renewHostel(id) {
  if (!paymentsOn()) return null;
  const { rows } = await query(CARDS + ` where c.hostel_id = $1 and c.auto_on and ${MINE}`, [id]);
  return rows[0] ? renew(rows[0]) : null;
}

// every 15 minutes: finish charges we had no answer for, send the 3-day reminders, then charge the cards that are due
let running = false;
export async function runRenewals() {
  if (running || !paymentsOn()) return null;
  running = true;
  const n = { reminded: 0, paid: 0, failed: 0, waiting: 0 };
  try {
    const { rows: open } = await query("select * from payments where auto and status = 'pending' order by id");
    for (const p of open) {
      const now = await refresh(p).catch((e) => (console.error(`[card] ${p.ref}:`, e.message), p));
      if (now.status !== 'failed') continue;
      if (now.fail_reason === 'error') await giveBack((await cardFor(now))?.id || 0);
      else await tellFailed(now, now.fail_reason).catch((e) => console.error(e));
    }
    const { rows } = await query(CARDS + ` where c.auto_on and ${MINE} order by c.id`);
    for (const c of rows) {
      try {
        // landlords: a reminder 3 days before (hostels get theirs with the plan reminders)
        const d = dueOf(c);
        const left = d && !c.hostel_id ? d.due.getTime() - Date.now() : 0;
        if (left > 0 && left <= REMIND_DAYS * DAY && c.remind_key !== d.key) {
          const { rows: mine } = await query('update saved_cards set remind_key = $2 where id = $1 and remind_key is distinct from $2 returning id', [c.id, d.key]);
          if (mine.length) {
            await tell(c, 'Your plan renews soon', `Your plan renews on ${dayText(d.due)}. We will charge your ${cardName(c)} ${cedis(totalOf(d.amount))}. You can turn this off in Your plan.`);
            n.reminded++;
          }
        }
        const r = await renew(c);
        if (r) n[r]++;
      } catch (e) {
        console.error(`[card] renewal ${c.id}:`, e.message); // one card's problem never stops the others
      }
    }
  } finally {
    running = false;
  }
  return n;
}

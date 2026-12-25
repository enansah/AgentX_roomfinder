// Landlord plan: the first month is free, then GH₵49 a month. 7 days to pay, then paused: the account is read only
// (no messages, calls or texts to tenants, tenant tools view only). Their rooms stay on the map, their tenants can still
// pay rent in the app, and they are warned by SMS that their rooms may be removed from the map until they pay.
import { query } from '../db.js';
import { sendSms } from './sms.js';
import { sendPush } from './push.js';

const DAY = 864e5;
export const PLAN_PRICE = 49;
export const FREE_SMS = 20; // SMS included each month while the plan is not paused

export function planOf(createdAt, paidUntil = null, at = Date.now()) {
  const freeEnd = new Date(createdAt).getTime() + 30 * DAY;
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

// the plan of a landlord, read from the database
export async function planFor(userId) {
  const { rows } = await query('select created_at, plan_paid_until from users where id = $1', [userId]);
  return planOf(rows[0].created_at, rows[0].plan_paid_until);
}

// what a paused landlord is told when they try to reply, call or text
export const READ_ONLY = `Your plan is unpaid, so your account is read only. Pay GH₵${PLAN_PRICE} to reply, call and text again.`;

// is this landlord's plan paused (unpaid 7 days after the due date)?
export const isPaused = async (userId) => (await planFor(userId)).state === 'paused';
// since when it is paused (a Date), or null. Renters see the landlord as offline from then on (lib/realtime.js)
export const pausedSince = async (userId) => {
  const p = await planFor(userId);
  return p.state === 'paused' ? new Date(p.graceEnd) : null;
};

// stop a paused landlord from changing tenants or texting them; returns true when it answered
export async function pausedStop(req, res) {
  if (!(await isPaused(req.user.id))) return false;
  res.status(402).json({ error: READ_ONLY, code: 'plan_paused' });
  return true;
}

// when a plan is paused (7 days past the free month or the paid time), as SQL on users u
const PAUSED_AT = "greatest(u.created_at + interval '30 days', coalesce(u.plan_paid_until, u.created_at)) + interval '7 days'";
const WARN_DAYS = 3;

// SMS paused landlords who still have rooms on the map: once when the plan is paused, then every 3 days until they pay.
// Their rooms are not removed; the warning is that they may be. Needs users.plan_warned_at (migration 038).
export async function sendPlanWarnings() {
  const { rows } = await query(
    `select u.id, coalesce(u.phone, u.email) as phone from users u
      where ${PAUSED_AT} <= now()
        and exists (select 1 from rooms r where r.landlord_id = u.id and r.removed_at is null)
        and (u.plan_warned_at is null or u.plan_warned_at < ${PAUSED_AT} or u.plan_warned_at < now() - make_interval(days => $1))`,
    [WARN_DAYS],
  );
  for (const u of rows) {
    sendPush('user', u.id, { title: 'Your plan is unpaid', body: `Your account is read only. Pay GH₵${PLAN_PRICE} in Your plan to get everything back.`, url: '/landlord/plan', tag: 'plan' });
    await sendSms(
      u.phone,
      `AGENTX: your plan is unpaid, so your account is read only. You can't reply to messages, take calls or text your tenants. ` +
        `Your rooms may be removed from the map if it stays unpaid. Pay GH₵${PLAN_PRICE} in Your plan to get everything back.`,
    );
    await query('update users set plan_warned_at = now() where id = $1', [u.id]);
  }
  return rows.length;
}

// first day of this month (UTC), as YYYY-MM-DD
export const thisMonth = () => new Date().toISOString().slice(0, 8) + '01';

// SMS left: the free ones this month (none while the plan is paused) plus bought ones
export async function smsLeft(userId) {
  const paused = (await planFor(userId)).state === 'paused';
  const { rows } = await query(
    `select u.sms_extra, coalesce(s.used, 0) as used from users u
       left join sms_usage s on s.landlord_id = u.id and s.month = $2 where u.id = $1`,
    [userId, thisMonth()],
  );
  const incl = paused ? 0 : FREE_SMS;
  const used = Math.min(rows[0].used, incl);
  const extra = rows[0].sms_extra;
  return { incl, used, extra, paused, left: incl - used + extra };
}

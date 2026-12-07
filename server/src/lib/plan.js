// Landlord plan: the first month is free, then GH₵49 a month. 7 days to pay, then paused
// (rooms hidden from the map, tenant tools view only).
import { query } from '../db.js';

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

// stop a paused landlord from changing tenants; returns true when it answered
export async function pausedStop(req, res) {
  if ((await planFor(req.user.id)).state !== 'paused') return false;
  res.status(402).json({ error: 'Your plan is paused. Pay GH₵49 to use your tenant tools again.', code: 'plan_paused' });
  return true;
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

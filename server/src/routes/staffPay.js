import { Router } from 'express';
import { checkIds } from '../lib/ids.js';
import { query } from '../db.js';
import { logStaff, requireStaff } from '../lib/staffSession.js';
import { networkOf } from '../lib/marketers.js';
import { freshPayouts } from '../lib/payments.js';
import { AUTO_MIN, DEFAULT_SHARE, bonusCheck, chatStats, lastPayouts, monthKey, monthName, payRule, payStaff, shareOf } from '../lib/staffPay.js';

// Staff pay: the manager sets monthly pay, the support bonus and % shares on the Team page; Support members see theirs on Profile
const router = checkIds(Router());
const cedis2 = (n) => 'GH₵' + Number(n).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// a payout row for the screen: paid, on its way, or failed (with why)
const look = (p) => (p ? { status: p.status, amount: Number(p.amount), reason: p.fail_reason, at: p.created_at } : null);

// one Support member's pay this month: monthly pay, bonus, shares
async function payOf(s, key, rule, stats, last) {
  const st = stats.get(String(s.id)) || null;
  const share = await shareOf(s.id);
  return {
    monthly: { amount: Number(s.pay_monthly), on: s.pay_on, last: look(last(s.id, 'monthly')) },
    bonus: { amount: rule.amount, stats: st, ...bonusCheck(rule, st), last: look(last(s.id, 'bonus')) },
    share: { ...share, last: look(last(s.id, 'share')) },
  };
}

// GET /api/staff/pay (manager): the bonus rule and every Support member's pay this month.
// Any manager can look; with Money and pay off (main manager's switch) they can't change or pay anything (the routes below)
router.get('/pay', requireStaff(true), async (req, res) => {
  await freshPayouts();
  const key = monthKey();
  const [rule, stats, last] = await Promise.all([payRule(), chatStats(key), lastPayouts(key)]);
  const { rows } = await query(
    "select id, name, phone, photo_url, chat_access, coalesce((to_jsonb(staff) ->> 'id_checks')::boolean, false) as id_checks, pay_monthly, pay_on from staff where role = 'support' and active order by name",
  );
  const people = [];
  for (const s of rows)
    people.push({
      id: s.id,
      name: s.name,
      phone: s.phone,
      photo: s.photo_url,
      momo: !!networkOf(s.phone),
      chat_access: s.chat_access,
      id_checks: s.id_checks,
      ...(await payOf(s, key, rule, stats, last)),
    });
  res.json({ month: monthName(key), rule, autoMin: AUTO_MIN, people });
});

// PUT /api/staff/pay/rule {amount, stars, reply} (manager): the support bonus rule for everyone
router.put('/pay/rule', requireStaff('money'), async (req, res) => {
  const amount = Math.round(Number(req.body.amount) * 100) / 100;
  const stars = Math.round(Number(req.body.stars) * 10) / 10;
  const reply = Math.round(Number(req.body.reply));
  if (!(amount >= 0 && amount <= 10000)) return res.status(400).json({ error: 'Enter a bonus between GH₵0 and GH₵10,000.' });
  if (!(stars >= 1 && stars <= 5)) return res.status(400).json({ error: 'The rating must be between 1 and 5 stars.' });
  if (!(reply >= 1 && reply <= 240)) return res.status(400).json({ error: 'The reply time must be between 1 and 240 minutes.' });
  await query('update pay_rules set bonus = $1, bonus_stars = $2, bonus_reply = $3 where id = 1', [amount, stars, reply]);
  await logStaff(req.staff.id, amount > 0 ? `Set the support bonus to ${cedis2(amount)} (${stars} stars, ${reply} min reply)` : 'Turned the support bonus off');
  res.json({ ok: true });
});

// PUT /api/staff/pay/:id {monthly, on, pct} (manager): a Support member's monthly pay and % share
router.put('/pay/:id', requireStaff('money'), async (req, res) => {
  const { rows } = await query("select id, name, pay_monthly, pay_on from staff where id = $1 and role = 'support' and active", [req.params.id]);
  const s = rows[0];
  if (!s) return res.status(404).json({ error: 'Support member not found.' });
  const monthly = Math.round(Number(req.body.monthly) * 100) / 100;
  const pct = Math.round(Number(req.body.pct) * 100) / 100;
  if (!(monthly >= 0 && monthly <= 50000)) return res.status(400).json({ error: 'Enter monthly pay between GH₵0 and GH₵50,000.' });
  if (!(pct >= 0 && pct <= 50)) return res.status(400).json({ error: 'The share must be between 0% and 50%.' });
  const on = !!req.body.on;
  await query('update staff set pay_monthly = $2, pay_on = $3 where id = $1', [s.id, monthly, on]);
  // a new % only counts from now on
  const { rows: r } = await query('select pct from staff_share_rates where staff_id = $1 order by from_at desc limit 1', [s.id]);
  const was = Number(r[0]?.pct ?? DEFAULT_SHARE);
  if (was !== pct) await query('insert into staff_share_rates (staff_id, pct) values ($1, $2)', [s.id, pct]);
  const first = s.name.split(' ')[0];
  const bits = [];
  if (Number(s.pay_monthly) !== monthly || s.pay_on !== on) bits.push(on && monthly > 0 ? `monthly pay ${cedis2(monthly)}` : 'monthly pay off');
  if (was !== pct) bits.push(`share ${pct}%`);
  if (bits.length) await logStaff(req.staff.id, `Set ${first}'s ${bits.join(' and ')}`);
  res.json({ ok: true });
});

// POST /api/staff/pay/:id/:kind (manager): pay monthly pay, the bonus or the shares now, by MoMo
router.post('/pay/:id/:kind', requireStaff('money'), async (req, res) => {
  if (!['monthly', 'bonus', 'share'].includes(req.params.kind)) return res.status(404).json({ error: 'This is no longer here. Go back and try again.' });
  try {
    const r = await payStaff(req.params.id, req.params.kind, req.staff.id);
    if (r.status === 'failed') return res.status(502).json({ error: 'The MoMo payment did not go through. ' + (r.reason || '') });
    res.json(r);
  } catch (e) {
    if (e.status) return res.status(e.status).json({ error: e.message });
    throw e;
  }
});

// GET /api/staff/my-pay (Support): your pay this month, your shares and the payments to you (the manager has none)
router.get('/my-pay', requireStaff(), async (req, res) => {
  if (req.staff.role !== 'support') return res.json({ none: true });
  await freshPayouts();
  const key = monthKey();
  const [rule, stats, last] = await Promise.all([payRule(), chatStats(key), lastPayouts(key)]);
  const { rows } = await query('select id, pay_monthly, pay_on from staff where id = $1', [req.staff.id]);
  const { rows: pays } = await query(
    `select id, kind, month, amount, status, fail_reason, coalesce(paid_at, created_at) as at from staff_payouts
      where staff_id = $1 order by created_at desc limit 50`,
    [req.staff.id],
  );
  res.json({
    month: monthName(key),
    autoMin: AUTO_MIN,
    ...(await payOf(rows[0], key, rule, stats, last)),
    rule,
    pays: pays.map((p) => ({ ...p, amount: Number(p.amount), monthName: p.month ? monthName(p.month) : null })),
  });
});

export default router;

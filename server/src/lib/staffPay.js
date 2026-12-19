import crypto from 'node:crypto';
import { pool, query } from '../db.js';
import { sendMomo } from './payments.js';
import { EARN_SQL, PORTER_PCT, marketersNow, networkOf } from './marketers.js';
import { logStaff } from './staffSession.js';

// Paystack's smallest transfer: the Monday run waits until someone is owed this much
export const AUTO_MIN = 10;
// a Support member's share of AGENTX earnings until a manager sets their own (like the prototype)
export const DEFAULT_SHARE = 5;
const n2 = (v) => Math.round(Number(v || 0) * 100) / 100;
const cedis2 = (n) => 'GH₵' + Number(n).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const KIND_WORD = { monthly: 'monthly pay', bonus: 'support bonus', share: 'share' };

// this month as '2026-12', its name, and its first day
export const monthKey = (d = new Date()) => d.toISOString().slice(0, 7);
export const monthName = (key) => new Date(key + '-01T00:00:00Z').toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' });
const monthStart = (key) => key + '-01T00:00:00Z';

// the support bonus rule
export const payRule = async () => {
  const { rows } = await query('select bonus, bonus_stars, bonus_reply from pay_rules where id = 1');
  const r = rows[0] || { bonus: 0, bonus_stars: 4.5, bonus_reply: 5 };
  return { amount: Number(r.bonus), stars: Number(r.bonus_stars), reply: Number(r.bonus_reply) };
};

// each person's live chats this month: average stars and average first reply (minutes)
export async function chatStats(key) {
  const { rows } = await query(
    `select assignee as staff_id, count(*)::int as chats, count(stars)::int as rated, round(avg(stars), 1) as stars,
            round(extract(epoch from avg(first_reply_at - created_at)) / 60, 1) as reply
       from support_chats
      where assignee is not null and created_at >= $1::timestamptz and created_at < $1::timestamptz + interval '1 month'
      group by assignee`,
    [monthStart(key)],
  );
  return new Map(
    rows.map((r) => [
      String(r.staff_id),
      { chats: r.chats, rated: r.rated, stars: r.stars === null ? null : Number(r.stars), reply: r.reply === null ? null : Number(r.reply) },
    ]),
  );
}

// does this month's chat record meet the bonus rule? { meets, why }
export function bonusCheck(rule, st) {
  if (!(rule.amount > 0)) return { meets: false, why: 'No bonus is set' };
  if (!st || !st.rated) return { meets: false, why: 'No rated live chats this month' };
  if (st.stars < rule.stars) return { meets: false, why: `Rating ${st.stars}, needs ${rule.stars}` };
  if (st.reply === null || st.reply > rule.reply) return { meets: false, why: `Reply ${st.reply ?? '—'} min, needs ${rule.reply} or less` };
  return { meets: true, why: `Rating ${st.stars} · reply ${st.reply} min` };
}

// a Support member's shares: their % from marketers they added, and the fixed porter share from porters they added
export async function shareOf(staffId) {
  const { rows: ms } = await query(
    `select id, name, code, porter, created_at from marketers
      where (porter and share_staff_id = $1) or (not porter and added_by = $1) order by created_at desc`,
    [staffId],
  );
  const { rows: rates } = await query('select pct, from_at from staff_share_rates where staff_id = $1 order by from_at', [staffId]);
  const pctAt = (t) => Number(rates.filter((r) => new Date(r.from_at) <= new Date(t)).pop()?.pct ?? DEFAULT_SHARE);
  const { rows: earns } = ms.length ? await query(EARN_SQL) : { rows: [] };
  const from = ms.map((m) => {
    const mine = earns.filter((e) => String(e.marketer_id) === String(m.id) && !e.ended);
    const earned = n2(mine.reduce((a, e) => a + (Number(e.agx) * (m.porter ? PORTER_PCT : pctAt(e.paid_at))) / 100, 0));
    return { id: m.id, name: m.name, code: m.code, porter: m.porter, at: m.created_at, earned };
  });
  const { rows: p } = await query(
    "select coalesce(sum(amount), 0) as paid from staff_payouts where staff_id = $1 and kind = 'share' and status in ('success', 'pending')",
    [staffId],
  );
  const earned = n2(from.reduce((a, x) => a + x.earned, 0));
  const paid = n2(p[0].paid);
  return { pct: Number(rates.at(-1)?.pct ?? DEFAULT_SHARE), porterPct: PORTER_PCT, from, earned, paid, owed: Math.max(0, n2(earned - paid)) };
}

// the newest payout of each kind this month (monthly, bonus), and the newest share payout, per person
export async function lastPayouts(key) {
  const { rows } = await query(
    `select distinct on (staff_id, kind) staff_id, kind, month, amount, status, fail_reason, created_at
       from staff_payouts where month = $1 or kind = 'share' order by staff_id, kind, created_at desc`,
    [key],
  );
  return (id, kind) => rows.find((r) => String(r.staff_id) === String(id) && r.kind === kind) || null;
}

// send one staff payout: monthly pay or the bonus for this month, or what their shares owe; by = the manager, or null (Monday run)
export async function payStaff(staffId, kind, by) {
  const key = monthKey();
  const db = await pool.connect();
  let s, amount, payout;
  try {
    await db.query('begin');
    const { rows } = await db.query('select id, name, phone, role, active, pay_monthly, pay_on from staff where id = $1 for update', [staffId]);
    s = rows[0];
    const fail = (status, error) => Object.assign(new Error(error), { status });
    if (!s || !s.active || s.role !== 'support') throw fail(404, 'Support member not found.');
    if (!networkOf(s.phone)) throw fail(400, `${s.name.split(' ')[0]}'s phone is not an MTN, Telecel or AirtelTigo number.`);
    if (kind === 'monthly') {
      if (!(Number(s.pay_monthly) > 0)) throw fail(400, 'No monthly pay is set for ' + s.name.split(' ')[0] + '.');
      if (!s.pay_on) throw fail(400, 'Monthly pay is off for ' + s.name.split(' ')[0] + '.');
      amount = n2(s.pay_monthly);
    } else if (kind === 'bonus') {
      const rule = await payRule();
      const ok = bonusCheck(rule, (await chatStats(key)).get(String(s.id)));
      if (!ok.meets) throw fail(400, ok.why + '.');
      amount = rule.amount;
    } else if (kind === 'share') {
      amount = (await shareOf(s.id)).owed;
      if (!(amount > 0)) throw fail(400, 'Nothing to pay right now.');
    } else throw fail(404, 'This is no longer here. Go back and try again.');
    if (kind !== 'share') {
      const { rows: done } = await db.query("select 1 from staff_payouts where staff_id = $1 and kind = $2 and month = $3 and status <> 'failed'", [
        s.id,
        kind,
        key,
      ]);
      if (done.length) throw fail(409, `${s.name.split(' ')[0]} already has ${monthName(key)}'s ${KIND_WORD[kind]}.`);
    }
    const ref = 'STP-' + crypto.randomBytes(6).toString('hex').toUpperCase();
    const ins = await db.query(
      `insert into staff_payouts (staff_id, kind, month, ref, amount, network, phone, by_staff) values ($1, $2, $3, $4, $5, $6, $7, $8) returning id, ref`,
      [s.id, kind, kind === 'share' ? null : key, ref, amount, networkOf(s.phone), s.phone, by],
    );
    payout = ins.rows[0];
    await db.query('commit');
  } catch (e) {
    await db.query('rollback').catch(() => {});
    throw e;
  } finally {
    db.release();
  }

  // send it, then save how it went (a webhook or check that answered first wins)
  const out = await sendMomo({ name: s.name, phone: s.phone, network: networkOf(s.phone), amount, ref: payout.ref, reason: 'AGENTX ' + KIND_WORD[kind] });
  await query(
    `update staff_payouts set transfer = $3,
    status = case when status = 'pending' then $2 else status end, fail_reason = case when status = 'pending' then $4 else fail_reason end,
    paid_at = case when status = 'pending' and $2 = 'success' then now() else paid_at end where id = $1`,
    [payout.id, out.status, out.transfer || null, out.reason || null],
  );
  const what = (kind === 'share' ? 'share' : monthName(key) + ' ' + KIND_WORD[kind]) + (by ? '' : ', Monday run');
  if (out.status === 'failed') {
    await logStaff(by, `MoMo payout to ${s.name} (${what}) did not go through`);
    return { status: 'failed', amount, reason: out.reason, name: s.name };
  }
  await logStaff(by, `Paid ${s.name} ${cedis2(amount)} by MoMo (${what})`);
  return { status: out.status, amount, name: s.name };
}

// send what a marketer is owed; by = the manager, or null (Monday run)
export async function payMarketer(id, by) {
  const db = await pool.connect();
  let m, payout;
  try {
    await db.query('begin');
    const { rows: locked } = await db.query('select id from marketers where id = $1 for update', [id]);
    if (!locked.length) throw Object.assign(new Error('Marketer not found.'), { status: 404 });
    [m] = await marketersNow(id);
    if (!(m.owed > 0)) throw Object.assign(new Error('Nothing to pay right now.'), { status: 400 });
    const ref = 'MKP-' + crypto.randomBytes(6).toString('hex').toUpperCase();
    const { rows } = await db.query(
      'insert into marketer_payouts (marketer_id, ref, amount, network, phone, staff_id, auto) values ($1, $2, $3, $4, $5, $6, $7) returning id, ref',
      [m.id, ref, m.owed, m.network, m.phone, by, !by],
    );
    payout = rows[0];
    await db.query('commit');
  } catch (e) {
    await db.query('rollback').catch(() => {});
    throw e;
  } finally {
    db.release();
  }

  const out = await sendMomo({ name: m.name, phone: m.phone, network: m.network, amount: m.owed, ref: payout.ref, reason: 'AGENTX marketer earnings' });
  await query(
    `update marketer_payouts set transfer = $3,
    status = case when status = 'pending' then $2 else status end, fail_reason = case when status = 'pending' then $4 else fail_reason end,
    paid_at = case when status = 'pending' and $2 = 'success' then now() else paid_at end where id = $1`,
    [payout.id, out.status, out.transfer || null, out.reason || null],
  );
  const what = 'marketer earnings' + (by ? '' : ', Monday run');
  if (out.status === 'failed') {
    await logStaff(by, `MoMo payout to ${m.name} (${what}) did not go through`);
    return { status: 'failed', amount: m.owed, reason: out.reason, name: m.name };
  }
  await logStaff(by, `Paid ${m.name} ${cedis2(m.owed)} by MoMo (${what})`);
  return { status: out.status, amount: m.owed, name: m.name };
}

// the Monday run: everyone owed GH₵10 or more (marketers, and Support members' shares) is paid; smaller amounts wait
export async function runMondayPayouts() {
  const done = [];
  const pending = async (sql, id) => (await query(sql, [id])).rows.length > 0;
  for (const m of await marketersNow()) {
    if (m.owed < AUTO_MIN || (await pending("select 1 from marketer_payouts where marketer_id = $1 and status = 'pending'", m.id))) continue;
    done.push(await payMarketer(m.id, null).catch((e) => ({ status: 'failed', name: m.name, reason: e.message })));
  }
  const { rows: sup } = await query("select id from staff where role = 'support' and active");
  for (const s of sup) {
    const sh = await shareOf(s.id);
    if (sh.owed < AUTO_MIN || (await pending("select 1 from staff_payouts where staff_id = $1 and kind = 'share' and status = 'pending'", s.id))) continue;
    done.push(await payStaff(s.id, 'share', null).catch((e) => ({ status: 'failed', name: String(s.id), reason: e.message })));
  }
  return done;
}

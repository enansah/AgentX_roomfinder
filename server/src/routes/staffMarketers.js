import { Router } from 'express';
import crypto from 'node:crypto';
import { query, pool } from '../db.js';
import { logStaff, requireStaff } from '../lib/staffSession.js';
import { cleanPhone } from '../lib/phone.js';
import { sendMomo } from '../lib/payments.js';
import { EARN_SQL, networkOf, newCode } from '../lib/marketers.js';

const router = Router();
const n2 = (v) => Math.round(Number(v || 0) * 100) / 100;
const cedis2 = (n) => 'GH₵' + Number(n).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// what each marketer earned, was paid (or is being paid) and is owed; with the accounts they brought
async function marketersNow(onlyId) {
  const { rows: ms } = await query(
    `select m.id, m.name, m.phone, m.network, m.code, m.rate, m.asked_at, m.created_at,
            coalesce((select sum(amount) from marketer_payouts x where x.marketer_id = m.id and x.status in ('success', 'pending')), 0) as paid
       from marketers m ${onlyId ? 'where m.id = $1' : ''} order by m.created_at desc`,
    onlyId ? [onlyId] : [],
  );
  const { rows: accts } = await query(
    `select 'homes' as side, id, name, created_at, marketer_id from users where marketer_id is not null
     union all
     select 'hostels', id, name, created_at, marketer_id from hostels where marketer_id is not null
     order by created_at desc`,
  );
  const { rows: earns } = await query(EARN_SQL);
  const earnOf = (mid, side, id) =>
    n2(
      earns
        .filter((e) => String(e.marketer_id) === String(mid) && (!side || (e.side === side && String(e.acct_id) === String(id))))
        .reduce((a, e) => a + Number(e.earn), 0),
    );
  return ms.map((m) => {
    const earned = earnOf(m.id);
    const paid = n2(m.paid);
    const owed = Math.max(0, n2(earned - paid));
    return {
      id: m.id,
      name: m.name,
      phone: m.phone,
      network: m.network,
      code: m.code,
      rate: Number(m.rate),
      at: m.created_at,
      asked: !!m.asked_at && owed > 0,
      earned,
      paid,
      owed,
      accts: accts
        .filter((a) => String(a.marketer_id) === String(m.id))
        .map((a) => ({ side: a.side, id: a.id, name: a.name, at: a.created_at, earned: earnOf(m.id, a.side, a.id) })),
    };
  });
}

// GET /api/staff/marketers: totals and every marketer (whole team)
router.get('/marketers', requireStaff(), async (req, res) => {
  const list = await marketersNow();
  res.json({
    kpis: {
      marketers: list.length,
      accts: list.reduce((a, m) => a + m.accts.length, 0),
      earned: n2(list.reduce((a, m) => a + m.earned, 0)),
      owed: n2(list.reduce((a, m) => a + m.owed, 0)),
    },
    list,
  });
});

// POST /api/staff/marketers {name, phone}: anyone on the team adds a marketer; they get a code
router.post('/marketers', requireStaff(), async (req, res) => {
  const name = String(req.body.name || '')
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, 60);
  const phone = cleanPhone(req.body.phone);
  if (name.split(' ').length < 2) return res.status(400).json({ error: "Enter the marketer's first and last name." });
  if (!/^0\d{9}$/.test(phone || '')) return res.status(400).json({ error: 'Enter a 10-digit MoMo number starting with 0.' });
  const network = networkOf(phone);
  if (!network) return res.status(400).json({ error: 'That is not an MTN, Telecel or AirtelTigo number.' });
  const { rows: dup } = await query('select 1 from marketers where phone = $1', [phone]);
  if (dup.length) return res.status(409).json({ error: 'A marketer already uses this number.' });
  const code = await newCode(name);
  const { rows } = await query('insert into marketers (name, phone, network, code, added_by) values ($1, $2, $3, $4, $5) returning id', [
    name,
    phone,
    network,
    code,
    req.staff.id,
  ]);
  await logStaff(req.staff.id, `Added marketer ${name} (${code})`);
  res.status(201).json({ id: rows[0].id, code, name });
});

// POST /api/staff/marketers/:id/pay (manager): send what they are owed to their MoMo
router.post('/marketers/:id/pay', requireStaff(true), async (req, res) => {
  // one payout at a time per marketer: lock the row while the amount is worked out and saved
  const db = await pool.connect();
  let m, payout;
  try {
    await db.query('begin');
    const { rows: locked } = await db.query('select id from marketers where id = $1 for update', [req.params.id]);
    if (!locked.length) {
      await db.query('rollback');
      return res.status(404).json({ error: 'Marketer not found.' });
    }
    [m] = await marketersNow(req.params.id);
    if (!(m.owed > 0)) {
      await db.query('rollback');
      return res.status(400).json({ error: 'Nothing to pay right now.' });
    }
    const ref = 'MKP-' + crypto.randomBytes(6).toString('hex').toUpperCase();
    const { rows } = await db.query(
      'insert into marketer_payouts (marketer_id, ref, amount, network, phone, staff_id) values ($1, $2, $3, $4, $5, $6) returning id, ref',
      [m.id, ref, m.owed, m.network, m.phone, req.staff.id],
    );
    payout = rows[0];
    await db.query('commit');
  } catch (e) {
    await db.query('rollback').catch(() => {});
    throw e;
  } finally {
    db.release();
  }

  // send it, then save how it went
  const out = await sendMomo({ name: m.name, phone: m.phone, network: m.network, amount: m.owed, ref: payout.ref, reason: 'AGENTX marketer earnings' });
  await query(`update marketer_payouts set status = $2, transfer = $3, fail_reason = $4, paid_at = case when $2 = 'success' then now() end where id = $1`, [
    payout.id,
    out.status,
    out.transfer || null,
    out.reason || null,
  ]);
  if (out.status === 'failed') return res.status(502).json({ error: 'The MoMo payment did not go through. ' + (out.reason || '') });
  await query('update marketers set asked_at = null where id = $1', [m.id]);
  await logStaff(req.staff.id, `Paid ${m.name} ${cedis2(m.owed)} by MoMo (marketer earnings)`);
  res.json({ status: out.status, amount: m.owed });
});

export default router;

import { Router } from 'express';
import { checkIds } from '../lib/ids.js';
import { query, pool } from '../db.js';
import { canDo, logStaff, requireStaff } from '../lib/staffSession.js';
import { cleanPhone } from '../lib/phone.js';
import { marketersNow, networkOf, newCode } from '../lib/marketers.js';
import { payMarketer } from '../lib/staffPay.js';
import { freshPayouts } from '../lib/payments.js';
import { sendSms } from '../lib/sms.js';

// the Partners site, for the welcome SMS: its own address when PARTNERS_URL is set, else /partners on the main one
const PARTNERS = (process.env.PARTNERS_URL || (process.env.CLIENT_URL || 'http://localhost:5173') + '/partners').replace(/\/$/, '').replace(/^https?:\/\//, '');

const router = checkIds(Router());
const n2 = (v) => Math.round(Number(v || 0) * 100) / 100;

// GET /api/staff/marketers: totals and marketers. A manager (with the marketers area on) sees every marketer; others only
// their own (ones they added, or porters whose share goes to them), and the totals count only those.
router.get('/marketers', requireStaff(), async (req, res) => {
  await freshPayouts();
  let list = await marketersNow();
  if (!canDo(req.staff, 'marketers')) {
    const { rows } = await query('select id from marketers where added_by = $1 or share_staff_id = $1', [req.staff.id]);
    const mine = new Set(rows.map((r) => String(r.id)));
    list = list.filter((m) => mine.has(String(m.id)));
  }
  res.json({
    kpis: {
      marketers: list.length,
      accts: list.reduce((a, m) => a + m.accts.length, 0),
      earned: n2(list.reduce((a, m) => a + m.earned, 0)),
      owed: n2(list.reduce((a, m) => a + m.owed, 0)),
    },
    list,
    asks: await openAsks(),
  });
});

// porters asking to become marketers, oldest first
const openAsks = async () =>
  (
    await query(
      `select a.id, u.name, u.phone, h.name as hostel, a.created_at as at
         from marketer_asks a join users u on u.id = a.user_id join hostels h on h.id = a.hostel_id
        where a.status = 'pending' order by a.created_at`,
    )
  ).rows;

// POST /api/staff/marketer-asks/:id/:act (add or decline): anyone on the team; the first one to act wins
router.post('/marketer-asks/:id/:act', requireStaff(), async (req, res) => {
  const act = req.params.act;
  if (!['add', 'decline'].includes(act) || !/^\d+$/.test(req.params.id))
    return res.status(404).json({ error: 'This is no longer here. Go back and try again.' });
  const db = await pool.connect();
  let out;
  try {
    await db.query('begin');
    const { rows } = await db.query(
      `select a.id, a.status, a.user_id, u.name, u.phone, s.name as by_name
         from marketer_asks a join users u on u.id = a.user_id left join staff s on s.id = a.staff_id
        where a.id = $1 for update of a`,
      [req.params.id],
    );
    const a = rows[0];
    if (!a) throw Object.assign(new Error('That request is gone.'), { status: 404 });
    if (a.status !== 'pending') {
      const by = (a.by_name || 'Someone').split(' ')[0];
      throw Object.assign(new Error(by + (a.status === 'added' ? ' already added them.' : ' already declined this.')), { status: 409 });
    }
    if (act === 'decline') {
      await db.query("update marketer_asks set status = 'declined', staff_id = $2, handled_at = now() where id = $1", [a.id, req.staff.id]);
      out = { name: a.name };
    } else {
      const network = networkOf(a.phone);
      if (!network)
        throw Object.assign(new Error('Their number is not an MTN, Telecel or AirtelTigo number. Decline it, or ask them to change it.'), { status: 400 });
      const { rows: dup } = await db.query('select 1 from marketers where phone = $1 or user_id = $2', [a.phone, a.user_id]);
      if (dup.length) throw Object.assign(new Error('A marketer already uses this number.'), { status: 409 });
      const code = await newCode(a.name);
      // the Support member who adds earns the fixed porter share; the manager earns none
      const { rows: m } = await db.query(
        `insert into marketers (name, phone, network, code, added_by, porter, user_id, share_staff_id)
         values ($1, $2, $3, $4, $5, true, $6, $7) returning id`,
        [a.name, a.phone, network, code, req.staff.id, a.user_id, req.staff.role === 'support' ? req.staff.id : null],
      );
      await db.query("update marketer_asks set status = 'added', staff_id = $2, marketer_id = $3, handled_at = now() where id = $1", [
        a.id,
        req.staff.id,
        m[0].id,
      ]);
      out = { name: a.name, phone: a.phone, code };
    }
    await db.query('commit');
  } catch (e) {
    await db.query('rollback');
    db.release();
    if (e.status) return res.status(e.status).json({ error: e.message });
    throw e;
  }
  db.release();
  if (act === 'decline') {
    await logStaff(req.staff.id, `Declined porter ${out.name}'s marketer request`);
    return res.json({ ok: true, name: out.name });
  }
  await logStaff(req.staff.id, `Added porter ${out.name} as a marketer (${out.code})`);
  sendSms(out.phone, `You are now an AGENTX marketer. Your code is ${out.code}. See what you earn at ${PARTNERS}`).catch(() => {});
  res.status(201).json({ ok: true, name: out.name, code: out.code });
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

// POST /api/staff/marketers/:id/pay (manager): send what they are owed now (the Monday run does it on its own)
router.post('/marketers/:id/pay', requireStaff('money'), async (req, res) => {
  try {
    const r = await payMarketer(req.params.id, req.staff.id);
    if (r.status === 'failed') return res.status(502).json({ error: 'The MoMo payment did not go through. ' + (r.reason || '') });
    res.json({ status: r.status, amount: r.amount });
  } catch (e) {
    if (e.status) return res.status(e.status).json({ error: e.message });
    throw e;
  }
});

export default router;

import { Router } from 'express';
import { query } from '../db.js';
import { requireStaff } from '../lib/staffSession.js';

const router = Router();

// which side each kind of payment belongs to, and how the page groups them
const HOMES = ['rent', 'credit', 'plan', 'sms', 'boost'];
const HOSTELS = ['fee', 'hbill', 'hpro', 'hsms'];
const KIND_OF = { rent: 'rent', fee: 'fee', plan: 'plan', hbill: 'plan', hpro: 'plan', sms: 'extra', boost: 'extra', credit: 'extra', hsms: 'extra' };
const KINDS = [
  ['all', 'All types'],
  ['rent', 'Rent'],
  ['fee', 'Hostel fees'],
  ['plan', 'Plans'],
  ['extra', 'SMS, boosts and call credit'],
  ['payout', 'Marketer payouts'],
];
const NET = { mtn: 'MTN MoMo', telecel: 'Telecel Cash', at: 'AirtelTigo Money' };
// hostel plan payments store the semester as year × 10 + number (20261 = Semester 1, 2026)
const semText = (k) => 'Semester ' + (k % 10) + ', ' + Math.floor(k / 10);
const n2 = (v) => Math.round(Number(v || 0) * 100) / 100;

// one successful payment, with who paid, who received it and the split
function shape(p) {
  const amount = n2(p.amount);
  const charge = n2(p.charge);
  const total = n2(p.total);
  const method = (NET[p.network] || 'MoMo') + ' ••' + String(p.phone || '').slice(-4);
  const base = {
    id: p.id,
    ref: p.ref,
    at: p.paid_at || p.created_at,
    purpose: p.purpose,
    kind: KIND_OF[p.purpose],
    side: HOSTELS.includes(p.purpose) ? 'hostels' : 'homes',
    amount,
    charge,
    total,
    method,
  };
  const hostel = p.hostel_name || 'A hostel';
  const user = p.user_name || 'A deleted account';
  switch (p.purpose) {
    case 'rent':
      return {
        ...base,
        from: p.tenant_name || user,
        to: p.landlord_name || 'A landlord',
        place: p.tenant_room || '',
        agx: n2(p.fee),
        net: n2(amount - n2(p.fee)),
        payer: 'tenant',
      };
    case 'fee':
      return { ...base, from: p.student_name || 'A student', to: hostel, place: p.hroom ? 'Room ' + p.hroom : '', agx: 0, net: amount, payer: 'student' };
    case 'plan':
      return { ...base, from: user, to: 'AGENTX', place: p.qty + (p.qty === 1 ? ' month' : ' months'), agx: amount, net: amount, payer: 'landlord' };
    case 'sms':
      return { ...base, from: user, to: 'AGENTX', place: p.qty + ' SMS', agx: amount, net: amount, payer: 'landlord' };
    case 'boost':
      return { ...base, from: user, to: 'AGENTX', place: p.room_place || '', agx: amount, net: amount, payer: 'landlord' };
    case 'credit':
      return { ...base, from: user, to: 'AGENTX', place: p.qty + ' call minutes', agx: amount, net: amount, payer: 'tenant' };
    case 'hbill':
      return { ...base, from: hostel, to: 'AGENTX', place: semText(p.qty), agx: amount, net: amount, payer: 'hostel' };
    case 'hpro':
      return { ...base, from: hostel, to: 'AGENTX', place: 'Move to Pro · ' + semText(p.qty), agx: amount, net: amount, payer: 'hostel' };
    default: // hsms
      return { ...base, from: hostel, to: 'AGENTX', place: p.qty + ' SMS', agx: amount, net: amount, payer: 'hostel' };
  }
}

// GET /api/staff/money?side=all|homes|hostels&kind=…&q=… (manager only): totals, the types present and the payments
router.get('/money', requireStaff(true), async (req, res) => {
  const side = ['homes', 'hostels'].includes(req.query.side) ? req.query.side : 'all';
  const purposes = side === 'homes' ? HOMES : side === 'hostels' ? HOSTELS : [...HOMES, ...HOSTELS];
  const { rows } = await query(
    `select p.id, p.ref, p.purpose, p.qty, p.amount, p.charge, p.total, p.fee, p.network, p.phone, p.paid_at, p.created_at,
            u.name as user_name, t.name as tenant_name, t.room as tenant_room, l.name as landlord_name,
            h.name as hostel_name, s.name as student_name, hr.name as hroom,
            r.type || ' in ' || r.area as room_place
       from payments p
       left join users u on u.id = p.user_id
       left join tenants t on t.id = p.tenant_id
       left join users l on l.id = t.landlord_id
       left join hostels h on h.id = p.hostel_id
       left join hostel_students s on s.id = p.student_id
       left join hostel_rooms hr on hr.id = s.room_id
       left join rooms r on r.id = p.room_id
      where p.status = 'success' and p.purpose = any($1)
      order by coalesce(p.paid_at, p.created_at) desc
      limit 2000`,
    [purposes],
  );
  const all = rows.map(shape);
  const sum = (f) => n2(all.reduce((a, t) => a + f(t), 0));

  // the type list only offers types that have payments on this side
  const kinds = KINDS.filter(([k]) => k === 'all' || all.some((t) => t.kind === k)).map(([k, l]) => [k, k === 'extra' && side === 'hostels' ? 'SMS' : l]);
  const kind = kinds.some(([k]) => k === req.query.kind) ? req.query.kind : 'all';
  const q = String(req.query.q || '')
    .trim()
    .toLowerCase();
  const shown = all.filter((t) => (kind === 'all' || t.kind === kind) && (!q || [t.from, t.to, t.place, t.ref].join(' ').toLowerCase().includes(q)));

  res.json({
    side,
    kind,
    kinds,
    kpis: { paid: sum((t) => t.total), agx: sum((t) => t.agx), charge: sum((t) => t.charge), marketers: 0 },
    count: shown.length,
    rows: shown.slice(0, 300),
  });
});

export default router;

import { Router } from 'express';
import { query } from '../db.js';
import { requireUser } from '../lib/session.js';
import { sendSms } from '../lib/sms.js';
import { cedis } from '../lib/rent.js';

// My rent: the signed-in tenant's room, rent, receipts and bank transfers
const router = Router();
router.use(requireUser('tenant'));

const MONTHS = [1, 2, 3, 6];

// this tenant's current tenancy (newest if there is more than one)
async function tenancyOf(userId) {
  const { rows } = await query(
    `select t.id, t.name, t.room, t.rent, to_char(t.start_month, 'YYYY-MM-DD') as start, t.paid_months, t.room_id,
            u.name as landlord, u.phone as landlord_phone, u.verified as landlord_verified,
            r.type, r.area, r.region, r.gps_address, r.agreement_months,
            (select p.url from room_photos p where p.room_id = r.id and p.kind = 'room' order by p.position limit 1) as cover
       from tenants t join users u on u.id = t.landlord_id left join rooms r on r.id = t.room_id
      where t.user_id = $1 and t.left_at is null
      order by t.created_at desc limit 1`,
    [userId],
  );
  return rows[0] || null;
}

// GET /api/rent: the tenancy with payments (newest first) and bank transfers sent
router.get('/', async (req, res) => {
  const t = await tenancyOf(req.user.id);
  if (!t) return res.json({ tenancy: null });
  const pays = await query('select ref, months, from_month, amount, source, method, paid_at from rent_payments where tenant_id = $1 order by paid_at desc, id desc', [t.id]);
  const claims = await query('select id, months, amount, ref, status, created_at from bank_claims where tenant_id = $1 order by created_at desc', [t.id]);
  const { landlord_phone, ...tenancy } = t;
  res.json({ tenancy, payments: pays.rows, claims: claims.rows });
});

// POST /api/rent/bank: "Paid by bank transfer?" tells the landlord, who checks and confirms
router.post('/bank', async (req, res) => {
  const t = await tenancyOf(req.user.id);
  if (!t) return res.status(404).json({ error: 'You have no room in My rent yet.' });
  const months = MONTHS.includes(req.body?.months) ? req.body.months : 1;
  const ref = String(req.body?.ref || '').trim().slice(0, 30);
  if (!ref) return res.status(400).json({ error: 'Enter the bank reference or transaction ID' });
  // a slip photo must be one this tenant uploaded
  let slip = null;
  if (req.body?.slipId) {
    const { rows } = await query("select id from uploads where id = $1 and user_id = $2 and kind = 'slip'", [String(req.body.slipId).replace(/\D/g, '') || 0, req.user.id]);
    if (!rows.length) return res.status(400).json({ error: 'Add the slip photo again.' });
    slip = rows[0].id;
  }
  await query('insert into bank_claims (tenant_id, months, amount, ref, slip_id) values ($1, $2, $3, $4, $5)', [t.id, months, t.rent * months, ref, slip]);
  // tell the landlord (inline for now; goes on the pg-boss queue later)
  await sendSms(t.landlord_phone, `${t.name} says they paid ${cedis(t.rent * months)} rent by bank transfer (Ref ${ref}). Check your account, then confirm it in AGENTX.`);
  res.status(201).json({ ok: true });
});

export default router;

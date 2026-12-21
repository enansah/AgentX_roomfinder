import { Router } from 'express';
import { query } from '../db.js';
import { requireUser } from '../lib/session.js';
import { sendSms } from '../lib/sms.js';
import { cedis, firstName } from '../lib/rent.js';
import { momoOf, startPayment, subaccountFor } from '../lib/payments.js';
import { planFor } from '../lib/plan.js';

// My rent: the signed-in tenant's room, rent, receipts and bank transfers
const router = Router();
router.use(requireUser('tenant'));

const MONTHS = [1, 2, 3, 6];

// this tenant's current tenancy (newest if there is more than one)
async function tenancyOf(userId) {
  const { rows } = await query(
    `select t.id, t.landlord_id, t.payout_asked_at, t.name, t.room, t.rent, to_char(t.start_month, 'YYYY-MM-DD') as start, t.paid_months, t.room_id,
            u.name as landlord, coalesce(u.phone, u.email) as landlord_phone, u.verified as landlord_verified,
            (to_jsonb(t) ->> 'reminded_at') as reminded_at, (to_jsonb(t) ->> 'reminded_due') as reminded_due,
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
  const pays = await query('select ref, months, from_month, amount, charge, source, method, paid_at from rent_payments where tenant_id = $1 order by paid_at desc, id desc', [t.id]);
  const claims = await query('select id, months, amount, ref, status, created_at from bank_claims where tenant_id = $1 order by created_at desc', [t.id]);
  const { landlord_phone, landlord_id, payout_asked_at, ...tenancy } = t;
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

const FEE = 0.02; // AGENTX's fee on Homes rent paid in the app (none while the landlord's plan is paid)
const MAX_AHEAD = 6; // the Rent Act limits rent advance to 6 months

// months from the tenancy's first month up to and including this month
function monthsSoFar(start) {
  const s = new Date(start + 'T00:00:00Z');
  const n = new Date();
  return Math.max(0, (n.getUTCFullYear() - s.getUTCFullYear()) * 12 + n.getUTCMonth() - s.getUTCMonth() + 1);
}

// POST /api/rent/pay { months, network, phone }: pay rent by MoMo, straight to the landlord's payout account
router.post('/pay', async (req, res) => {
  const t = await tenancyOf(req.user.id);
  if (!t) return res.status(404).json({ error: 'You have no room in My rent yet.' });
  const months = Number(req.body?.months);
  if (!MONTHS.includes(months)) return res.status(400).json({ error: 'Pick how many months' });
  if (t.paid_months + months - monthsSoFar(t.start) > MAX_AHEAD) {
    return res.status(400).json({ error: 'That pays more than 6 months ahead. The Rent Act limits advance to 6 months.', code: 'too_far' });
  }
  const momo = momoOf(req.body || {}, res);
  if (!momo) return;

  // the landlord must have a payout account first; ask them (at most once a day) and point the tenant to bank transfer
  const sub = await subaccountFor(t.landlord_id);
  if (sub === null) {
    const { rowCount } = await query(
      "update tenants set payout_asked_at = now() where id = $1 and (payout_asked_at is null or payout_asked_at < now() - interval '1 day')",
      [t.id],
    );
    if (rowCount) await sendSms(t.landlord_phone, `${firstName(t.name)} wants to pay rent by MoMo on AGENTX. Add where rent goes in Account, Payout, so they can pay you.`);
    return res.status(409).json({ error: "Your landlord hasn't set up MoMo rent yet. You can pay by bank transfer below.", code: 'no_payout' });
  }

  const amount = t.rent * months;
  const fee = (await planFor(t.landlord_id)).state === 'paid' ? 0 : Math.round(amount * FEE * 100) / 100;
  const p = await startPayment({ user: req.user, purpose: 'rent', qty: months, amount, ...momo, sim: req.body.sim, tenantId: t.id, fee, subaccount: sub || null });
  res.status(201).json({ payment: { ref: p.ref, status: p.status, total: Number(p.total) } });
});

export default router;

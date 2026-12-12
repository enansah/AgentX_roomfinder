import { query } from '../db.js';

// MoMo network from the number's first three digits
const PFX = { mtn: ['024', '025', '053', '054', '055', '059'], telecel: ['020', '050'], at: ['026', '027', '056', '057'] };
export const networkOf = (phone) => Object.keys(PFX).find((k) => PFX[k].includes(String(phone).slice(0, 3))) || '';

// a new code from the first name, e.g. MK-YAW24 (two digits, tried until free)
export async function newCode(name) {
  const base =
    'MK-' +
    (
      String(name)
        .replace(/[^A-Za-z]/g, '')
        .slice(0, 3)
        .toUpperCase() || 'AGX'
    ).padEnd(3, 'X');
  for (let i = 0; i < 40; i++) {
    const code = base + String(10 + Math.floor(Math.random() * 90));
    const { rows } = await query('select 1 from marketers where code = $1', [code]);
    if (!rows.length) return code;
  }
  return base + Date.now().toString().slice(-4);
}

// a code typed at sign-up: the marketer's id, null when empty, or false when no marketer uses it
export async function marketerFor(code) {
  const c = String(code || '')
    .trim()
    .toUpperCase();
  if (!c) return null;
  const { rows } = await query('select id from marketers where code = $1', [c]);
  return rows[0]?.id || false;
}
export const BAD_CODE = 'No marketer uses that code. Check it, or leave it empty.';

// every payment a marketer earns from, one row each: AGENTX's share from a tied account, and the marketer's part
// (their rate, only in the account's first 12 months). Rent: the 2% fee. Landlord plan and hostel plans: all of it.
export const EARN_SQL = `
  with e as (
    select p.id as pay_id, p.paid_at, l.marketer_id, 'homes' as side, l.id as acct_id, l.name as acct, l.created_at as joined, coalesce(p.fee, 0) as agx
      from payments p join tenants t on t.id = p.tenant_id join users l on l.id = t.landlord_id
     where p.purpose = 'rent' and p.status = 'success' and l.marketer_id is not null
    union all
    select p.id, p.paid_at, u.marketer_id, 'homes', u.id, u.name, u.created_at, p.amount
      from payments p join users u on u.id = p.user_id
     where p.purpose = 'plan' and p.status = 'success' and u.marketer_id is not null
    union all
    select p.id, p.paid_at, h.marketer_id, 'hostels', h.id, h.name, h.created_at, p.amount
      from payments p join hostels h on h.id = p.hostel_id
     where p.purpose in ('hbill', 'hpro') and p.status = 'success' and h.marketer_id is not null
  )
  select e.*, m.name as marketer, m.rate, e.paid_at > e.joined + interval '12 months' as ended,
         case when e.paid_at > e.joined + interval '12 months' then 0 else round(e.agx * m.rate / 100, 2) end as earn
    from e join marketers m on m.id = e.marketer_id`;

// payment id → { name, earn, ended, rate } for the Money page's split
export async function earnByPayment() {
  const { rows } = await query(EARN_SQL);
  return new Map(rows.map((r) => [String(r.pay_id), { name: r.marketer, earn: Number(r.earn), ended: r.ended, rate: Number(r.rate) }]));
}

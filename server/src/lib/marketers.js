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

const n2 = (v) => Math.round(Number(v || 0) * 100) / 100;

// what each marketer earned, was paid (or is being paid) and is owed; with the accounts they brought
export async function marketersNow(onlyId) {
  const { rows: ms } = await query(
    `select m.id, m.name, m.phone, m.network, m.code, m.rate, m.asked_at, m.created_at, m.porter,
            (select s.name from staff s where s.id = m.share_staff_id) as share_by,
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
      porter: m.porter,
      shareBy: m.share_by,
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

// the fixed share a Support member earns from each porter they added
export const PORTER_PCT = 5;
const DAY = 864e5;

// a porter's marketer state for their profile: none, asked, added (with the code), or declined (ask again after 30 days)
export async function porterState(userId) {
  const { rows: mk } = await query('select code from marketers where user_id = $1', [userId]);
  if (mk[0]) return { state: 'added', code: mk[0].code };
  const { rows } = await query('select status, handled_at from marketer_asks where user_id = $1 order by created_at desc limit 1', [userId]);
  const a = rows[0];
  if (!a) return { state: 'none' };
  if (a.status === 'pending') return { state: 'asked' };
  const again = new Date(new Date(a.handled_at).getTime() + 30 * DAY);
  return a.status === 'declined' && again > new Date() ? { state: 'declined', again } : { state: 'none' };
}

// a Support member's 5% from the porters they added: each porter and what it earned them
export async function porterShare(staffId) {
  const { rows: ms } = await query('select id, name, code, created_at from marketers where share_staff_id = $1 order by created_at desc', [staffId]);
  if (!ms.length) return { pct: PORTER_PCT, total: 0, porters: [] };
  const { rows: earns } = await query(EARN_SQL);
  const porters = ms.map((m) => ({
    id: m.id,
    name: m.name,
    code: m.code,
    at: m.created_at,
    earned: n2(earns.filter((e) => String(e.marketer_id) === String(m.id) && !e.ended).reduce((a, e) => a + (Number(e.agx) * PORTER_PCT) / 100, 0)),
  }));
  return { pct: PORTER_PCT, total: n2(porters.reduce((a, p) => a + p.earned, 0)), porters };
}

import { Router } from 'express';
import { checkIds } from '../lib/ids.js';
import { tellWatchers } from '../lib/watch.js';
import { fileLink } from './files.js';
import { roomListed } from '../lib/roomAlerts.js';
import { pool, query } from '../db.js';
import { requireUser } from '../lib/session.js';
import { cleanPhone } from '../lib/phone.js';
import { sendSms } from '../lib/sms.js';
import { sendPush } from '../lib/push.js';
import { FREE_SMS, planFor, pausedStop, smsLeft } from '../lib/plan.js';
import { APP_URL, monthStart, ymd, newRef } from '../lib/rent.js';

const router = checkIds(Router());
router.use(requireUser('landlord'));
router.param('id', (req, res, next, id) => (/^\d+$/.test(id) ? next() : res.status(404).json({ error: 'Tenant not found.' })));

const AGO_MAX = 120; // "When did they move in?": up to 10 years ago, in months
const MONTHS = [1, 2, 3, 6]; // "How many months?" choices
const METHODS = ['Cash', 'MoMo outside the app', 'Bank transfer'];

const TENANT_COLS = `t.id, t.name, t.phone, t.room, t.room_id, t.rent, to_char(t.start_month, 'YYYY-MM-DD') as start, t.paid_months,
  (t.invited_at is not null or t.link_until is not null) as invited, t.user_id is not null as joined`;

// the date rent is next due: the start month plus the months paid
function dueOf(t) {
  const [y, m] = t.start.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + t.paid_months, 1));
}
const dayText = (d) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

// one of this landlord's current tenants
async function tenantOf(req) {
  const { rows } = await query(`select ${TENANT_COLS} from tenants t where t.id = $1 and t.landlord_id = $2 and t.left_at is null`, [req.params.id, req.user.id]);
  return rows[0];
}

// GET /api/landlord/tenants: current tenants, money received this month and SMS left
router.get('/', async (req, res) => {
  const { rows } = await query(`select ${TENANT_COLS} from tenants t where t.landlord_id = $1 and t.left_at is null order by t.created_at desc`, [req.user.id]);
  const got = await query(
    `select coalesce(sum(p.amount), 0)::int as sum from rent_payments p join tenants t on t.id = p.tenant_id
      where t.landlord_id = $1 and t.left_at is null and p.paid_at >= $2`,
    [req.user.id, monthStart()],
  );
  res.json({ tenants: rows, received: got.rows[0].sum, sms: await smsLeft(req.user.id) });
});

// GET /api/landlord/tenants/:id: one tenant with their payments, newest first
router.get('/:id', async (req, res) => {
  const t = await tenantOf(req);
  if (!t) return res.status(404).json({ error: 'Tenant not found.' });
  const { rows } = await query('select ref, months, from_month, amount, charge, source, method, paid_at from rent_payments where tenant_id = $1 order by paid_at desc, id desc', [t.id]);
  // bank transfers the tenant says they made, waiting for the landlord to check
  const claims = await query(
    `select c.id, c.months, c.amount, c.ref, c.created_at, u.id as slip_id, u.url as slip from bank_claims c left join uploads u on u.id = c.slip_id
      where c.tenant_id = $1 and c.status = 'waiting' order by c.created_at`,
    [t.id],
  );
  // a private slip opens through the checked address
  res.json({ tenant: t, payments: rows, claims: claims.rows.map(({ slip_id, ...c }) => ({ ...c, slip: fileLink(slip_id, c.slip) })) });
});

// POST /api/landlord/tenants/:id/claims/:cid: confirm a bank transfer (it becomes a payment) or say it was not found
router.post('/:id/claims/:cid', async (req, res) => {
  const t = await tenantOf(req);
  if (!t) return res.status(404).json({ error: 'Tenant not found.' });
  const ok = req.body?.ok === true;
  const db = await pool.connect();
  try {
    await db.query('begin');
    const { rows } = await db.query(
      "update bank_claims set status = $1, answered_at = now() where id = $2 and tenant_id = $3 and status = 'waiting' returning months, amount, ref",
      [ok ? 'ok' : 'no', String(req.params.cid).replace(/\D/g, '') || 0, t.id],
    );
    if (!rows.length) {
      await db.query('rollback');
      return res.status(404).json({ error: 'This bank payment was already answered.' });
    }
    const c = rows[0];
    let ref = null;
    if (ok) {
      ref = await newRef(db);
      await db.query(
        "insert into rent_payments (ref, tenant_id, months, from_month, amount, source, method) values ($1, $2, $3, $4, $5, 'bank', $6)",
        [ref, t.id, c.months, t.paid_months, c.amount, 'Bank transfer · Ref ' + c.ref],
      );
      await db.query('update tenants set paid_months = paid_months + $1 where id = $2', [c.months, t.id]);
    }
    await db.query('commit');
    // tell the tenant (inline for now; goes on the pg-boss queue later)
    await sendSms(
      t.phone,
      ok
        ? `${req.user.name} confirmed your bank payment of GH₵${c.amount.toLocaleString('en-GB')} (Ref ${c.ref}). Your receipt is in AGENTX.`
        : `${req.user.name} could not find your bank payment (Ref ${c.ref}). Check the reference with your bank, then send it again in AGENTX.`,
    );
    res.json({ ok: true, ref });
  } catch (e) {
    await db.query('rollback');
    throw e;
  } finally {
    db.release();
  }
});

// POST /api/landlord/tenants: add a tenant (verified landlords only)
router.post('/', async (req, res) => {
  if (!req.user.verified) return res.status(403).json({ error: 'Finish verifying before you add tenants.' });
  if (await pausedStop(req, res)) return;
  const b = req.body || {};
  const name = String(b.name || '').trim().replace(/\s+/g, ' ');
  const phone = cleanPhone(b.phone);
  const room = String(b.room || '').trim();
  const rent = Number(b.rent);
  const ago = Number.isInteger(b.ago) && b.ago >= 0 && b.ago <= AGO_MAX ? b.ago : 0;
  const paid = Math.max(0, Math.min(36, Number.parseInt(b.paid, 10) || 0));

  if (!name) return res.status(400).json({ error: "Enter the tenant's name" });
  if (name.length > 80) return res.status(400).json({ error: 'That name is too long.' });
  if (!phone) return res.status(400).json({ error: 'Enter a 10-digit phone number starting with 0' });
  if (!room) return res.status(400).json({ error: 'Say which room it is' });

  // a listed room must be this landlord's and have a free room left
  let roomId = null;
  if (b.roomId) {
    const { rows } = await query(
      `select r.id, r.rooms_count, (select count(*)::int from tenants t where t.room_id = r.id and t.left_at is null) as rented
         from rooms r where r.id = $1 and r.landlord_id = $2 and r.removed_at is null`,
      [String(b.roomId).replace(/\D/g, '') || 0, req.user.id],
    );
    if (!rows.length) return res.status(400).json({ error: 'That room was not found. Pick it again.' });
    if (rows[0].rented >= rows[0].rooms_count) return res.status(400).json({ error: 'That room is already full. If a tenant left, open them and tap Tenant moved out.' });
    roomId = rows[0].id;
  }
  if (!(rent > 0) || rent > 999999 || !Number.isInteger(rent)) return res.status(400).json({ error: 'Enter the rent per month' });

  const start = monthStart(-ago);
  const db = await pool.connect();
  try {
    await db.query('begin');
    const { rows } = await db.query(
      `insert into tenants (landlord_id, room_id, name, phone, room, rent, start_month, paid_months, invited_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9) returning id`,
      [req.user.id, roomId, name, phone, room, rent, ymd(start), paid, b.invite ? new Date() : null],
    );
    // months paid before AGENTX get one receipt
    if (paid > 0) {
      await db.query(
        "insert into rent_payments (ref, tenant_id, months, from_month, amount, source, method, paid_at) values ($1, $2, $3, 0, $4, 'before', 'Paid before AGENTX', $5)",
        [await newRef(db), rows[0].id, paid, rent * paid, start],
      );
    }
    await db.query('commit');
    if (b.invite) await sendSms(phone, `${req.user.name} added you as a tenant on AGENTX for ${room}. Pay rent and keep your receipts in the app. Join here: ${APP_URL}/join`);
    res.status(201).json({ id: rows[0].id });
  } catch (e) {
    await db.query('rollback');
    throw e;
  } finally {
    db.release();
  }
});

// POST /api/landlord/tenants/:id/payments: rent paid outside the app
router.post('/:id/payments', async (req, res) => {
  if (await pausedStop(req, res)) return;
  const t = await tenantOf(req);
  if (!t) return res.status(404).json({ error: 'Tenant not found.' });
  const months = MONTHS.includes(req.body.months) ? req.body.months : 0;
  const method = METHODS.includes(req.body.method) ? req.body.method : '';
  if (!months) return res.status(400).json({ error: 'Choose how many months.' });
  if (!method) return res.status(400).json({ error: 'Choose how they paid.' });

  const db = await pool.connect();
  try {
    await db.query('begin');
    // lock the tenant so two saves can't cover the same months
    const { rows } = await db.query('select paid_months from tenants where id = $1 for update', [t.id]);
    const ref = await newRef(db);
    await db.query("insert into rent_payments (ref, tenant_id, months, from_month, amount, source, method) values ($1, $2, $3, $4, $5, 'cash', $6)", [
      ref, t.id, months, rows[0].paid_months, t.rent * months, method,
    ]);
    await db.query('update tenants set paid_months = paid_months + $1 where id = $2', [months, t.id]);
    await db.query('commit');
    res.status(201).json({ ref });
  } catch (e) {
    await db.query('rollback');
    throw e;
  } finally {
    db.release();
  }
});

// POST /api/landlord/tenants/:id/invite: SMS invite to AGENTX
router.post('/:id/invite', async (req, res) => {
  if (await pausedStop(req, res)) return;
  const t = await tenantOf(req);
  if (!t) return res.status(404).json({ error: 'Tenant not found.' });
  if (t.joined) return res.status(400).json({ error: `${t.name.split(' ')[0]} is already on AGENTX.` });
  await sendSms(t.phone, `${req.user.name} added you as a tenant on AGENTX for ${t.room}. Pay rent and keep your receipts in the app. Join here: ${APP_URL}/join`);
  await query('update tenants set invited_at = now() where id = $1', [t.id]);
  res.json({ ok: true });
});

// POST /api/landlord/tenants/remind: rent reminder to one or more tenants, in the app or by SMS
router.post('/remind', async (req, res) => {
  if (await pausedStop(req, res)) return;
  const ids = (Array.isArray(req.body.ids) ? req.body.ids : []).map((x) => String(x).replace(/\D/g, '')).filter(Boolean);
  const { rows: ts } = await query(`select ${TENANT_COLS} from tenants t where t.id = any($1::bigint[]) and t.landlord_id = $2 and t.left_at is null`, [ids, req.user.id]);
  if (!ts.length) return res.status(400).json({ error: 'Choose who to remind.' });
  const n = ts.length;
  const firsts = ts.map((t) => t.name.split(' ')[0]);

  // each tenant on AGENTX: their Payment notices switches (Account > Notifications)
  const { rows: prefs } = await query(
    `select t.id, t.user_id, u.notif_rent is not false as alerts, (to_jsonb(u) ->> 'notice_sms') is distinct from 'false' as sms
       from tenants t join users u on u.id = t.user_id where t.id = any($1::bigint[])`,
    [ts.map((t) => t.id)],
  );
  const pref = new Map(prefs.map((p) => [String(p.id), p]));
  const textOf = (t) => {
    const due = dueOf(t);
    return { due, words: `rent of GH₵${t.rent.toLocaleString('en-GH')} for ${t.room} ${due < new Date() ? 'was' : 'is'} due on ${dayText(due)}` };
  };
  // in the app: the banner on their My rent page, and a phone alert unless they turned Payment notices off
  const inApp = async (t) => {
    const { due, words } = textOf(t);
    await query('update tenants set reminded_at = now(), reminded_due = $2 where id = $1', [t.id, ymd(due)]).catch((e) => {
      if (e.code !== '42703') throw e; // (before migration 044: the alert still goes)
    });
    const p = pref.get(String(t.id));
    if (p?.alerts) await sendPush('user', p.user_id, { title: req.user.name + ' reminded you', body: words[0].toUpperCase() + words.slice(1) + '.', url: '/rent', tag: 'rent-remind' }).catch(() => {});
  };

  if (req.body.via === 'app') {
    const joined = ts.filter((t) => t.joined);
    if (!joined.length) return res.status(400).json({ error: n === 1 ? firsts[0] + ' is not on AGENTX yet. Choose By SMS.' : 'None of them are on AGENTX yet. Choose By SMS.' });
    for (const t of joined) await inApp(t);
    return res.json({ sent: joined.length });
  }

  // by SMS, except to tenants who turned "Payment notices by SMS" off: they get it in the app, and no SMS is used
  const appOnly = ts.filter((t) => t.joined && pref.get(String(t.id))?.sms === false);
  const bySms = ts.filter((t) => !appOnly.includes(t));
  // use this month's free SMS first, then bought ones
  const paid = bySms.filter((t) => !t.phone.includes('@')).length; // a tenant with no number gets it by email, which uses no SMS
  const short = paid ? await useSms(req.user.id, paid) : 0;
  if (short) return res.status(400).json({ error: 'Not enough SMS. Buy more, or send in the app.' });
  for (const t of bySms) {
    await sendSms(t.phone, `Hello ${t.name.split(' ')[0]}, a reminder from ${req.user.name}: ${textOf(t).words}.`);
    if (t.joined) await inApp(t); // on AGENTX too: the banner and alert as well
  }
  for (const t of appOnly) await inApp(t);
  res.json({ sent: n, bySms: bySms.length, appOnly: appOnly.map((t) => t.name.split(' ')[0]), sms: await smsLeft(req.user.id) });
});

// take n SMS (free first, then bought); returns true when there are not enough
async function useSms(landlordId, n) {
  const paused = (await planFor(landlordId)).state === 'paused';
  const month = ymd(monthStart());
  const db = await pool.connect();
  try {
    await db.query('begin');
    const { rows } = await db.query('select sms_extra from users where id = $1 for update', [landlordId]);
    const s = await db.query('select used from sms_usage where landlord_id = $1 and month = $2', [landlordId, month]);
    const free = paused ? 0 : Math.max(0, FREE_SMS - (s.rows[0]?.used || 0));
    const fromFree = Math.min(n, free);
    const fromExtra = n - fromFree;
    if (fromExtra > rows[0].sms_extra) {
      await db.query('rollback');
      return true;
    }
    if (fromFree) {
      await db.query(
        `insert into sms_usage (landlord_id, month, used) values ($1, $2, $3)
         on conflict (landlord_id, month) do update set used = sms_usage.used + $3`,
        [landlordId, month, fromFree],
      );
    }
    if (fromExtra) await db.query('update users set sms_extra = sms_extra - $2 where id = $1', [landlordId, fromExtra]);
    await db.query('commit');
    return false;
  } catch (e) {
    await db.query('rollback');
    throw e;
  } finally {
    db.release();
  }
}

// POST /api/landlord/tenants/:id/move-out and DELETE /api/landlord/tenants/:id: take them off the list (receipts are kept)
async function leave(req, res) {
  const { rows } = await query('update tenants set left_at = now() where id = $1 and landlord_id = $2 and left_at is null returning room_id', [req.params.id, req.user.id]);
  if (!rows.length) return res.status(404).json({ error: 'Tenant not found.' });
  res.json({ ok: true });
  // a room freed up: tell people waiting for it
  tellWatchers(rows[0].room_id).catch((e) => console.error(e));
  if (rows[0].room_id) roomListed(rows[0].room_id); // and renters who saved this area
}
router.post('/:id/move-out', leave);
router.delete('/:id', leave);

export default router;

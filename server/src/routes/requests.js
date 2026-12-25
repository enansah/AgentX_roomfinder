import { Router } from 'express';
import { checkIds } from '../lib/ids.js';
import { pool, query } from '../db.js';
import { requireUser } from '../lib/session.js';
import { sendSms } from '../lib/sms.js';
import { pushToPhone } from '../lib/push.js';
import { isPaused, pausedStop } from '../lib/plan.js';
import { APP_URL, LINK_DAYS, monthStart, ymd, newRef, dayText, firstName } from '../lib/rent.js';

// Room requests: people who booked a landlord's room or said they moved in
const router = checkIds(Router());
router.use(requireUser('landlord'));
router.param('id', (req, res, next, id) => (/^\d+$/.test(id) ? next() : res.status(404).json({ error: 'Request not found.' })));

// requests still open: waiting for an answer, or accepted but the person has not joined yet
const OPEN = `select q.id, q.name, q.phone, q.kind, q.created_at, q.tenant_id, r.type, r.area,
       t.link_until, (t.link_until is not null and t.link_until < now()) as expired
  from room_requests q join rooms r on r.id = q.room_id left join tenants t on t.id = q.tenant_id
 where q.landlord_id = $1 and (q.tenant_id is null or (t.user_id is null and t.left_at is null))`;

// GET /api/landlord/requests: newest first. readOnly: the plan is unpaid, so they can see them but not answer
router.get('/', async (req, res) => {
  const { rows } = await query(OPEN + ' order by q.created_at desc', [req.user.id]);
  res.json({ requests: rows, readOnly: await isPaused(req.user.id) });
});

// one open request of this landlord's
async function requestOf(req) {
  const { rows } = await query(OPEN + ' and q.id = $2', [req.user.id, req.params.id]);
  return rows[0];
}

// POST /api/landlord/requests/:id/accept: add them as a tenant of the room and text a link to join
router.post('/:id/accept', async (req, res) => {
  if (await pausedStop(req, res)) return;
  const q = await requestOf(req);
  if (!q || q.tenant_id) return res.status(404).json({ error: 'This request was already answered.' });
  const db = await pool.connect();
  let until = null;
  let joined = false;
  try {
    await db.query('begin');
    const { rows: rr } = await db.query(
      `select r.id, r.type, r.area, r.price, r.rooms_count, r.advance_months, q.user_id,
              (select count(*)::int from tenants t where t.room_id = r.id and t.left_at is null) as rented
         from room_requests q join rooms r on r.id = q.room_id where q.id = $1 for update of q`,
      [q.id],
    );
    const r = rr[0];
    if (r.rented >= r.rooms_count) {
      await db.query('rollback');
      return res.status(400).json({ error: 'This room is already full. If a tenant left, open them and tap Tenant moved out.' });
    }
    // booked: rent starts next month. Moved in: started this month, with the advance already paid.
    const movein = q.kind === 'movein';
    const start = monthStart(movein ? 0 : 1);
    const paid = movein ? Math.min(r.advance_months || 0, 6) : 0;
    joined = !!r.user_id;
    until = joined ? null : new Date(Date.now() + LINK_DAYS * 864e5);
    const { rows: t } = await db.query(
      `insert into tenants (landlord_id, room_id, name, phone, room, rent, start_month, paid_months, user_id, link_until)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) returning id`,
      [req.user.id, r.id, q.name, q.phone, r.type + ' · ' + r.area, r.price, ymd(start), paid, r.user_id, until],
    );
    if (paid > 0) {
      await db.query(
        "insert into rent_payments (ref, tenant_id, months, from_month, amount, source, method, paid_at) values ($1, $2, $3, 0, $4, 'before', 'Paid before AGENTX', $5)",
        [await newRef(db), t[0].id, paid, r.price * paid, start],
      );
    }
    // signed in when they asked: they are on AGENTX already (a landlord gets the tenant side too)
    if (joined) await db.query("update users set role = 'both' where id = $1 and role = 'landlord'", [r.user_id]);
    await db.query('update room_requests set tenant_id = $1, accepted_at = now() where id = $2', [t[0].id, q.id]);
    await db.query('commit');
  } catch (e) {
    await db.query('rollback');
    throw e;
  } finally {
    db.release();
  }
  // tell them (inline for now; goes on the pg-boss queue later)
  if (joined)
    pushToPhone(q.phone, { title: 'You got the room', body: `${req.user.name} accepted you as a tenant for ${q.type} · ${q.area}.`, url: '/rent' }, { students: false });
  await sendSms(
    q.phone,
    joined
      ? `${req.user.name} accepted you as a tenant for ${q.type} · ${q.area}. Your rent and receipts are in My rent on AGENTX.`
      : `${req.user.name} accepted your request for ${q.type} · ${q.area}. Join AGENTX to see your rent and receipts: ${APP_URL}/join (works until ${dayText(until)}).`,
  );
  res.json({ ok: true, joined, until });
});

// POST /api/landlord/requests/:id/decline: remove the request and tell them
router.post('/:id/decline', async (req, res) => {
  if (await pausedStop(req, res)) return;
  const q = await requestOf(req);
  if (!q || q.tenant_id) return res.status(404).json({ error: 'This request was already answered.' });
  await query('delete from room_requests where id = $1', [q.id]);
  await sendSms(q.phone, `${req.user.name} declined your request for ${q.type} · ${q.area}. Find more rooms on AGENTX: ${APP_URL}/rooms`);
  res.json({ ok: true });
});

// POST /api/landlord/requests/:id/resend: a new link that works for another 30 days
router.post('/:id/resend', async (req, res) => {
  if (await pausedStop(req, res)) return;
  const q = await requestOf(req);
  if (!q || !q.tenant_id) return res.status(404).json({ error: 'Accept this request first.' });
  const until = new Date(Date.now() + LINK_DAYS * 864e5);
  await query('update tenants set link_until = $1 where id = $2', [until, q.tenant_id]);
  await sendSms(q.phone, `${req.user.name} sent you a new link to join AGENTX for ${q.type} · ${q.area}: ${APP_URL}/join (works until ${dayText(until)}).`);
  res.json({ ok: true, until, first: firstName(q.name) });
});

export default router;

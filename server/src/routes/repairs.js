import { Router } from 'express';
import { query } from '../db.js';
import { requireUser } from '../lib/session.js';
import { sendPush } from '../lib/push.js';
import { firstName } from '../lib/rent.js';

// Repair requests: a landlord tenant asks for a repair, the landlord moves it along (Sent → Seen → In progress → Fixed),
// the tenant confirms it is fixed, reopens it or cancels it. Tenants see only their own; landlords only their tenants'.
const router = Router();
router.use(requireUser());

export const CATEGORIES = { water: 'Water', power: 'Power', plumbing: 'Plumbing', doors: 'Doors & locks', roof: 'Roof & leaks', pests: 'Pests', other: 'Other' };
export const STATUS = { sent: 'Sent', seen: 'Seen', doing: 'In progress', fixed: 'Fixed', closed: 'Fixed · confirmed', cancelled: 'Cancelled' };
const OPEN = ['sent', 'seen', 'doing', 'fixed'];
const MAX_PHOTOS = 3;
const MAX_OPEN = 10;

// before migration 050 has run there are no repair tables: lists are empty and asking says so
const noTable = (e) => e?.code === '42P01' || e?.code === '42703';
const notReady = (res) => res.status(503).json({ error: 'Repairs are not switched on yet. Try again later.' });
const text = (v, max) =>
  String(v ?? '')
    .trim()
    .slice(0, max);

// a repair with its notes; its photos open through the private file address
const LIST = `
  select q.id, q.tenant_id, q.landlord_id, q.category, q.body, q.urgent, q.photos, q.status, q.reopened, q.created_at, q.updated_at, q.seen_at, q.fixed_at, q.closed_at,
         t.name as tenant, t.phone as tenant_phone, t.room, t.room_id, t.user_id as tenant_user, u.name as landlord,
         coalesce((select json_agg(json_build_object('byLandlord', n.by_landlord, 'status', n.status, 'body', n.body, 'at', n.created_at) order by n.created_at, n.id)
                     from repair_notes n where n.repair_id = q.id), '[]') as notes
    from repair_requests q join tenants t on t.id = q.tenant_id join users u on u.id = q.landlord_id`;
const ORDER = ` order by (q.status in ('sent', 'seen', 'doing', 'fixed')) desc, q.urgent desc, q.updated_at desc limit 100`;
const shape = (r, forLandlord) => ({
  id: String(r.id),
  tenantId: String(r.tenant_id),
  category: r.category,
  body: r.body,
  urgent: r.urgent,
  photos: (r.photos || []).map((id) => '/api/files/' + id),
  status: r.status,
  reopened: r.reopened,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  notes: r.notes,
  ...(forLandlord ? { tenant: r.tenant, phone: r.tenant_phone, room: r.room, canChat: !!(r.room_id && r.tenant_user) } : { landlord: r.landlord, canChat: !!(r.room_id && r.tenant_user) }),
});

// the signed-in tenant's current tenancy
async function tenancyOf(userId) {
  const { rows } = await query(
    `select t.id, t.landlord_id, t.name, t.room, u.name as landlord from tenants t join users u on u.id = t.landlord_id
      where t.user_id = $1 and t.left_at is null order by t.created_at desc limit 1`,
    [userId],
  );
  return rows[0] || null;
}

// a repair the signed-in person may act on: as its tenant ('tenant') or as its landlord ('landlord'); none before migration 050
const find = (req, side) => repairFor(req.params.id, req.user, side).catch((e) => (noTable(e) ? null : Promise.reject(e)));
async function repairFor(id, user, side) {
  if (!/^\d+$/.test(String(id))) return null;
  const who = side === 'tenant' ? 't.user_id = $2' : 'q.landlord_id = $2';
  const { rows } = await query(LIST + ` where q.id = $1 and ${who}`, [id, user.id]);
  return rows[0] || null;
}

// a note in the request's story, and the request's time moved on
const addNote = (id, byLandlord, status, body) =>
  query('insert into repair_notes (repair_id, by_landlord, status, body) values ($1, $2, $3, $4)', [id, byLandlord, status, body || null]);

// tell the other side (never waits for the push)
const tellLandlord = (r, title, body) => sendPush('user', r.landlord_id, { title, body, url: '/landlord/repairs?open=' + r.id, tag: 'repair-' + r.id }).catch(() => {});
const tellTenant = (r, title, body) => r.tenant_user && sendPush('user', r.tenant_user, { title, body, url: '/repairs?open=' + r.id, tag: 'repair-' + r.id }).catch(() => {});

// ---------- tenants ----------

// GET /api/repairs/mine: my tenancy and my repair requests (open ones first)
router.get('/mine', async (req, res) => {
  const t = await tenancyOf(req.user.id);
  if (!t) return res.json({ tenancy: null, repairs: [] });
  try {
    const { rows } = await query(LIST + ' where q.tenant_id = $1 and t.user_id = $2' + ORDER, [t.id, req.user.id]);
    res.json({ tenancy: { id: String(t.id), landlord: t.landlord, room: t.room }, repairs: rows.map((r) => shape(r, false)) });
  } catch (e) {
    if (noTable(e)) return res.json({ tenancy: { id: String(t.id), landlord: t.landlord, room: t.room }, repairs: [], ready: false });
    throw e;
  }
});

// POST /api/repairs { category, body, urgent, photos: [upload ids] }: ask my landlord for a repair
router.post('/', async (req, res) => {
  const t = await tenancyOf(req.user.id);
  if (!t) return res.status(404).json({ error: 'You have no current tenancy on AGENTX.' });
  const b = req.body || {};
  const category = CATEGORIES[b.category] ? b.category : 'other';
  const body = text(b.body, 600);
  if (!body) return res.status(400).json({ error: 'Say what needs fixing.' });
  const ids = [...new Set((Array.isArray(b.photos) ? b.photos : []).map(String))].filter((x) => /^\d+$/.test(x));
  if (ids.length > MAX_PHOTOS) return res.status(400).json({ error: `Add at most ${MAX_PHOTOS} photos.` });
  try {
    // only my own repair photos
    if (ids.length) {
      const { rows } = await query("select id from uploads where id = any($1::bigint[]) and user_id = $2 and kind = 'repair'", [ids, req.user.id]);
      if (rows.length !== ids.length) return res.status(400).json({ error: 'A photo could not be added. Take it again.' });
    }
    const { rows: n } = await query("select count(*)::int as n from repair_requests where tenant_id = $1 and status in ('sent', 'seen', 'doing', 'fixed')", [t.id]);
    if (n[0].n >= MAX_OPEN) return res.status(429).json({ error: `You have ${MAX_OPEN} repairs open. Wait for some to be fixed first.` });
    const { rows } = await query(
      `insert into repair_requests (tenant_id, landlord_id, author_id, category, body, urgent, photos) values ($1, $2, $3, $4, $5, $6, $7::bigint[]) returning id`,
      [t.id, t.landlord_id, req.user.id, category, body, !!b.urgent, ids],
    );
    const id = rows[0].id;
    await addNote(id, false, 'sent', null);
    tellLandlord({ id, landlord_id: t.landlord_id }, (b.urgent ? 'Urgent repair: ' : 'Repair request: ') + CATEGORIES[category], `${t.name} (${t.room}): ${body.slice(0, 140)}`);
    res.status(201).json({ id: String(id) });
  } catch (e) {
    if (noTable(e)) return notReady(res);
    throw e;
  }
});

// POST /api/repairs/:id/confirm: it is fixed (closes it)
router.post('/:id/confirm', async (req, res) => {
  const r = await find(req, 'tenant');
  if (!r) return res.status(404).json({ error: 'Repair not found.' });
  if (r.status !== 'fixed') return res.status(400).json({ error: 'Only a repair marked Fixed can be confirmed.' });
  await query("update repair_requests set status = 'closed', closed_at = now(), updated_at = now() where id = $1", [r.id]);
  await addNote(r.id, false, 'closed', text(req.body?.note, 500));
  tellLandlord(r, 'Repair confirmed fixed', `${r.tenant} says the ${CATEGORIES[r.category].toLowerCase()} repair is fixed. Thank you!`);
  res.json({ ok: true });
});

// POST /api/repairs/:id/reopen { note }: it isn't fixed after all
router.post('/:id/reopen', async (req, res) => {
  const r = await find(req, 'tenant');
  if (!r) return res.status(404).json({ error: 'Repair not found.' });
  if (!['fixed', 'closed'].includes(r.status)) return res.status(400).json({ error: 'This repair is still open.' });
  const note = text(req.body?.note, 500);
  if (!note) return res.status(400).json({ error: 'Say what is still wrong.' });
  await query("update repair_requests set status = 'sent', reopened = reopened + 1, seen_at = null, fixed_at = null, closed_at = null, updated_at = now() where id = $1", [r.id]);
  await addNote(r.id, false, 'sent', note);
  tellLandlord(r, 'Repair reopened: ' + CATEGORIES[r.category], `${r.tenant}: ${note.slice(0, 140)}`);
  res.json({ ok: true });
});

// POST /api/repairs/:id/cancel: I don't need it any more
router.post('/:id/cancel', async (req, res) => {
  const r = await find(req, 'tenant');
  if (!r) return res.status(404).json({ error: 'Repair not found.' });
  if (!['sent', 'seen', 'doing'].includes(r.status)) return res.status(400).json({ error: 'This repair can no longer be cancelled.' });
  await query("update repair_requests set status = 'cancelled', closed_at = now(), updated_at = now() where id = $1", [r.id]);
  await addNote(r.id, false, 'cancelled', null);
  res.json({ ok: true });
});

// ---------- landlords ----------

// GET /api/repairs/landlord?tenant=ID: repairs from my current tenants (one tenant's with ?tenant), and how many are new
router.get('/landlord', async (req, res) => {
  const one = /^\d+$/.test(String(req.query.tenant || '')) ? String(req.query.tenant) : null;
  try {
    const { rows } = await query(LIST + ' where q.landlord_id = $1 and t.left_at is null and ($2::bigint is null or q.tenant_id = $2)' + ORDER, [req.user.id, one]);
    res.json({ repairs: rows.map((r) => shape(r, true)), fresh: rows.filter((r) => r.status === 'sent').length, open: rows.filter((r) => OPEN.includes(r.status)).length });
  } catch (e) {
    if (noTable(e)) return res.json({ repairs: [], fresh: 0, open: 0, ready: false });
    throw e;
  }
});

// POST /api/repairs/:id/status { status: seen | doing | fixed, note }: move a repair along (a note alone keeps the status)
router.post('/:id/status', async (req, res) => {
  const r = await find(req, 'landlord');
  if (!r) return res.status(404).json({ error: 'Repair not found.' });
  if (!OPEN.includes(r.status)) return res.status(400).json({ error: 'This repair is closed.' });
  const want = req.body?.status || r.status;
  if (!['seen', 'doing', 'fixed', r.status].includes(want)) return res.status(400).json({ error: 'Pick Seen, In progress or Fixed.' });
  const note = text(req.body?.note, 500);
  const moved = want !== r.status;
  if (!moved && !note) return res.json({ ok: true });
  // opening a new one marks it seen without a note in the story when nothing else changes
  if (moved)
    await query(
      `update repair_requests set status = $2, updated_at = now(), seen_at = coalesce(seen_at, now()),
              fixed_at = case when $2 = 'fixed' then now() else null end where id = $1`,
      [r.id, want],
    );
  else await query('update repair_requests set updated_at = now() where id = $1', [r.id]);
  await addNote(r.id, true, moved ? want : null, note);
  const who = firstName(r.landlord);
  const title = moved ? `Repair ${STATUS[want].toLowerCase()}: ${CATEGORIES[r.category]}` : `${who} added a note on your repair`;
  const body = note || (want === 'fixed' ? `${who} says it is fixed. Check it and confirm in AGENTX.` : want === 'doing' ? `${who} is working on it.` : `${who} has seen your request.`);
  tellTenant(r, title, body);
  res.json({ ok: true });
});

// ---------- both ----------

// POST /api/repairs/:id/chat: the chat between the tenant and landlord about the room (made if needed)
router.post('/:id/chat', async (req, res) => {
  const r =
    (await find(req, 'tenant')) || (await find(req, 'landlord'));
  if (!r) return res.status(404).json({ error: 'Repair not found.' });
  if (!r.room_id || !r.tenant_user) return res.status(400).json({ error: 'Chat works when the room is listed on AGENTX and the tenant has joined. Call instead.' });
  const { rows } = await query(
    `insert into chats (room_id, renter_id, landlord_id) values ($1, $2, $3)
     on conflict (room_id, renter_id) do update set room_id = excluded.room_id returning id`,
    [r.room_id, r.tenant_user, r.landlord_id],
  );
  res.json({ id: String(rows[0].id) });
});

export default router;

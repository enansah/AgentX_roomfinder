import { Router } from 'express';
import { query, pool } from '../db.js';
import { sendSms } from '../lib/sms.js';
import { logStaff, requireStaff } from '../lib/staffSession.js';
import { countsChanged } from '../lib/helpLive.js';
import { scanDupes } from '../lib/photoDupes.js';

// Staff site: Reports (check reported rooms, hide them or mark them fine) and Ratings (Rate AGENTX)
const router = Router();
router.param('roomId', (req, res, next, id) => (/^\d+$/.test(id) ? next() : res.status(404).json({ error: 'Room not found.' })));
router.param('id', (req, res, next, id) => (/^\d+$/.test(id) ? next() : res.status(404).json({ error: 'Report not found.' })));

const roomName = (r) => `${r.type} in ${r.area}`;
const ROLE = { tenant: 'Tenant', landlord: 'Landlord', both: 'Tenant and landlord', hostel: 'Hostel manager' };

// GET /api/staff/reports: every report, grouped by room, newest first. Opening the page marks new reports as being checked.
router.get('/reports', requireStaff(), async (req, res) => {
  const { rows } = await query(
    `select p.id, p.room_id, p.user_id, p.reason, p.note, p.status, p.outcome, p.created_at, p.done_at,
            u.name as who, rm.type, rm.area, rm.region, rm.price, rm.hidden_at, rm.hidden_reason, rm.removed_at, l.name as landlord,
            (select f.url from room_photos f where f.room_id = rm.id and f.kind = 'room' order by f.position limit 1) as cover
       from reports p
       left join users u on u.id = p.user_id
       left join rooms rm on rm.id = p.room_id
       left join users l on l.id = rm.landlord_id
      order by p.created_at desc limit 500`,
  );
  // one card per room; a report about a room that is gone gets its own card
  const groups = new Map();
  for (const r of rows) {
    const gone = !r.room_id || !!r.removed_at;
    const key = gone ? 'p' + r.id : 'r' + r.room_id;
    if (!groups.has(key))
      groups.set(key, {
        key,
        roomId: gone ? null : r.room_id,
        gone,
        hidden: !gone && !!r.hidden_at,
        hiddenReason: gone ? null : r.hidden_reason,
        type: r.type,
        area: r.area,
        region: r.region,
        price: r.price,
        landlord: r.landlord,
        cover: r.cover,
        at: r.created_at,
        reports: [],
      });
    groups
      .get(key)
      .reports.push({
        id: r.id,
        userId: r.user_id,
        reason: r.reason,
        note: r.note,
        who: r.who,
        at: r.created_at,
        status: r.status,
        outcome: r.outcome,
        doneAt: r.done_at,
      });
  }
  const list = [...groups.values()].map((g) => {
    const open = g.reports.some((r) => r.status !== 'done');
    return { ...g, state: g.hidden ? 'hidden' : open ? 'open' : 'done', fine: g.reports.some((r) => r.outcome === 'fine') };
  });
  const { rowCount: seen } = await query("update reports set status = 'checking' where status = 'open'");
  if (seen) countsChanged();
  res.json({ groups: list });
});

// the room's open reports, for the actions below
async function roomOf(roomId) {
  const { rows } = await query(
    `select r.id, r.type, r.area, r.hidden_at, coalesce(u.phone, u.email) as landlord_phone,
            (select p.reason from reports p where p.room_id = r.id and p.status <> 'done' order by p.created_at limit 1) as reason
       from rooms r join users u on u.id = r.landlord_id where r.id = $1 and r.removed_at is null`,
    [roomId],
  );
  return rows[0];
}

// POST /api/staff/reports/:roomId/hide: take the room off the map and search; the reporter and landlord are told
router.post('/reports/:roomId/hide', requireStaff(), async (req, res) => {
  const room = await roomOf(req.params.roomId);
  if (!room) return res.status(404).json({ error: 'This room is no longer on AGENTX.' });
  if (room.hidden_at) return res.status(400).json({ error: 'This room is already hidden.' });
  if (!room.reason) return res.status(400).json({ error: 'This room has no open reports.' });
  const reason = room.reason;
  const c = await pool.connect();
  try {
    await c.query('begin');
    await c.query('update rooms set hidden_at = now(), hidden_by = $2, hidden_reason = $3 where id = $1', [room.id, req.staff.id, reason]);
    await c.query("update reports set status = 'done', outcome = 'hidden', done_by = $2, done_at = now() where room_id = $1 and status <> 'done'", [
      room.id,
      req.staff.id,
    ]);
    await c.query('commit');
  } catch (e) {
    await c.query('rollback');
    throw e;
  } finally {
    c.release();
  }
  // inline for now; goes on the pg-boss queue later
  await sendSms(
    room.landlord_phone,
    `Your ${roomName(room)} on AGENTX was hidden after a report (${reason.toLowerCase()}). Chat with us and send proof to get it back.`,
  );
  await logStaff(req.staff.id, `Hid a ${roomName(room)}. Reporter and landlord told.`);
  countsChanged();
  res.json({ ok: true });
});

// POST /api/staff/reports/:roomId/fine: the room looks real; its open reports are done and the reporter is told
router.post('/reports/:roomId/fine', requireStaff(), async (req, res) => {
  const room = await roomOf(req.params.roomId);
  if (!room) return res.status(404).json({ error: 'This room is no longer on AGENTX.' });
  const { rowCount } = await query(
    "update reports set status = 'done', outcome = 'fine', done_by = $2, done_at = now() where room_id = $1 and status <> 'done'",
    [room.id, req.staff.id],
  );
  if (!rowCount) return res.status(400).json({ error: 'These reports were already checked.' });
  await logStaff(req.staff.id, `Marked a ${roomName(room)} as fine. Reporter told.`);
  countsChanged();
  res.json({ ok: true });
});

// POST /api/staff/reports/:roomId/restore: put a hidden room back on the map; the landlord is told
router.post('/reports/:roomId/restore', requireStaff(), async (req, res) => {
  const room = await roomOf(req.params.roomId);
  if (!room) return res.status(404).json({ error: 'This room is no longer on AGENTX.' });
  if (!room.hidden_at) return res.status(400).json({ error: 'This room is already on the map.' });
  await query('update rooms set hidden_at = null, hidden_by = null, hidden_reason = null where id = $1', [room.id]);
  await sendSms(room.landlord_phone, `Your ${roomName(room)} is back on the AGENTX map.`);
  await logStaff(req.staff.id, `Put a ${roomName(room)} back on the map. Landlord told.`);
  res.json({ ok: true });
});

// POST /api/staff/reports/one/:id/close: a report about a room that is no longer on AGENTX
router.post('/reports/one/:id/close', requireStaff(), async (req, res) => {
  const { rowCount } = await query("update reports set status = 'done', done_by = $2, done_at = now() where id = $1 and status <> 'done'", [
    req.params.id,
    req.staff.id,
  ]);
  if (!rowCount) return res.status(400).json({ error: 'This report was already checked.' });
  await logStaff(req.staff.id, 'Closed a report about a room no longer on AGENTX. Reporter told.');
  countsChanged();
  res.json({ ok: true });
});

// GET /api/staff/ratings: every Rate AGENTX rating, newest first, with who sent it and from which side
router.get('/ratings', requireStaff(), async (req, res) => {
  const { rows } = await query(
    `select f.id, f.stars, f.tags, f.note, f.created_at as at, u.name as user_name, u.role, s.name as student_name
       from feedback f left join users u on u.id = f.user_id left join hostel_students s on s.id = f.student_id
      order by f.created_at desc limit 500`,
  );
  res.json({
    ratings: rows.map((r) => ({
      id: r.id,
      stars: r.stars,
      tags: r.tags || [],
      note: r.note,
      at: r.at,
      who: r.student_name || r.user_name || 'Someone who left AGENTX',
      role: r.student_name ? 'Student' : ROLE[r.role] || 'AGENTX user',
      side: r.student_name || r.role === 'hostel' ? 'hostels' : 'homes',
    })),
  });
});

// ---- duplicate photos: the same picture on listings of two different accounts (migration 048) ----

// where an uploaded photo is used: a live room (with its landlord) or a hostel
const PHOTO_PLACE = (u) => `
  (select json_build_object('roomId', r.id, 'type', r.type, 'area', r.area, 'hidden', r.hidden_at is not null, 'owner', l.name)
     from room_photos p join rooms r on r.id = p.room_id and r.removed_at is null join users l on l.id = r.landlord_id
    where p.url = ${u}.url order by r.id limit 1) as room_${u},
  (select json_build_object('hostelId', h.id, 'name', h.name, 'slug', h.slug)
     from hostel_photos p join hostels h on h.id = p.hostel_id where p.url = ${u}.url order by h.id limit 1) as hostel_${u}`;

// GET /api/staff/photos: matching photo pairs, open ones first
router.get('/photos', requireStaff(), async (req, res, next) => {
  try {
    if (await scanDupes()) countsChanged();
    const { rows } = await query(
      `select d.id, d.dist, d.status, d.created_at, d.done_at, st.name as done_by, a.url as a_url, a.created_at as a_at, b.url as b_url, b.created_at as b_at,
              ${PHOTO_PLACE('a')}, ${PHOTO_PLACE('b')}
         from photo_dupes d join uploads a on a.id = d.a_upload join uploads b on b.id = d.b_upload left join staff st on st.id = d.done_by
        order by d.status = 'open' desc, d.created_at desc limit 200`,
    );
    const side = (r, u) => ({ url: r[u + '_url'], at: r[u + '_at'], room: r['room_' + u], hostel: r['hostel_' + u] });
    res.json({
      pairs: rows
        .map((r) => ({ id: r.id, dist: r.dist, status: r.status, at: r.created_at, doneAt: r.done_at, doneBy: r.done_by, a: side(r, 'a'), b: side(r, 'b') }))
        // a pair whose listing is gone needs nothing more
        .filter((p) => (p.a.room || p.a.hostel) && (p.b.room || p.b.hostel)),
    });
  } catch (e) {
    if (e.code === '42P01' || e.code === '42703') return res.json({ pairs: [] });
    next(e);
  }
});

const pairNum = (req, res, next) => (/^\d+$/.test(req.params.pid) ? next() : res.status(404).json({ error: 'Not found.' }));

// POST /api/staff/photos/:pid/fine: the photos match but it's fine (the same owner, or allowed to use them)
router.post('/photos/:pid/fine', pairNum, requireStaff(), async (req, res) => {
  const { rows } = await query("update photo_dupes set status = 'fine', done_by = $2, done_at = now() where id = $1 and status = 'open' returning id", [
    req.params.pid,
    req.staff.id,
  ]);
  if (!rows.length) return res.status(400).json({ error: 'This was already checked.' });
  await logStaff(req.staff.id, `Marked matching photos #${rows[0].id} as fine.`);
  countsChanged();
  res.json({ ok: true });
});

// POST /api/staff/photos/:pid/hide: hide the room with the newer copy of the photo; its landlord is told by SMS
router.post('/photos/:pid/hide', pairNum, requireStaff(), async (req, res) => {
  const { rows } = await query(
    `select d.id, r.id as room_id, r.type, r.area, r.hidden_at, coalesce(l.phone, l.email) as phone
       from photo_dupes d join uploads a on a.id = d.a_upload
       join room_photos p on p.url = a.url join rooms r on r.id = p.room_id and r.removed_at is null join users l on l.id = r.landlord_id
      where d.id = $1 and d.status = 'open' order by r.id limit 1`,
    [req.params.pid],
  );
  const d = rows[0];
  if (!d) return res.status(400).json({ error: 'There is no room to hide here. It may be a hostel picture, or already checked.' });
  const reason = 'Uses photos from another listing';
  if (!d.hidden_at) await query('update rooms set hidden_at = now(), hidden_by = $2, hidden_reason = $3 where id = $1', [d.room_id, req.staff.id, reason]);
  await query("update photo_dupes set status = 'hidden', done_by = $2, done_at = now() where id = $1", [d.id, req.staff.id]);
  if (!d.hidden_at) await sendSms(d.phone, `Your ${roomName(d)} on AGENTX was hidden: its photos match another listing. Chat with us and send your own photos to get it back.`);
  await logStaff(req.staff.id, `Hid a ${roomName(d)}: its photos match another listing. Landlord told.`);
  countsChanged();
  res.json({ ok: true, roomId: d.room_id });
});

// ---- reviews of landlords and hostels (migration 047) ----
const REVIEW_REASON = { abusive: 'Rude or abusive', false: 'Not true', personal: 'Shares personal details' };
const noReviews = (e) => e.code === '42P01' || e.code === '42703';

// GET /api/staff/reviews: reviews a landlord or manager reported, and ones hidden (by the staff or for a phone number)
router.get('/reviews', requireStaff(), async (req, res, next) => {
  try {
    const { rows } = await query(
      `select v.*, coalesce(l.name, h.name) as about, h.slug, st.name as hidden_by_name
         from reviews v left join users l on l.id = v.landlord_id left join hostels h on h.id = v.hostel_id left join staff st on st.id = v.hidden_by
        where v.reported_at is not null or v.hidden_at is not null
        order by (v.reported_at is not null and v.report_done_at is null) desc, coalesce(v.reported_at, v.hidden_at) desc limit 300`,
    );
    res.json({
      reviews: rows.map((v) => ({
        id: v.id,
        kind: v.kind,
        about: v.about || 'Gone from AGENTX',
        stars: v.stars,
        body: v.body,
        name: v.author_name,
        stay: v.stay,
        at: v.created_at,
        reply: v.reply,
        reason: v.report_reason ? REVIEW_REASON[v.report_reason] : null,
        note: v.report_note,
        reportedAt: v.reported_at,
        open: !!v.reported_at && !v.report_done_at,
        hidden: !!v.hidden_at,
        hiddenReason: v.hidden_reason,
        hiddenBy: v.hidden_by_name || (v.hidden_at ? 'AGENTX (phone number or email)' : null),
      })),
    });
  } catch (e) {
    if (noReviews(e)) return res.json({ reviews: [] });
    next(e);
  }
});

const reviewNum = (req, res, next) => (/^\d+$/.test(req.params.rid) ? next() : res.status(404).json({ error: 'Review not found.' }));
const reviewLabel = (v) => `${v.author_name}'s review (${v.stars} stars)`;

// POST /api/staff/reviews/:rid/hide: hide a review from everyone but its author, with a reason
router.post('/reviews/:rid/hide', reviewNum, requireStaff(), async (req, res) => {
  const reason = String(req.body?.reason || '').trim().slice(0, 200);
  if (!reason) return res.status(400).json({ error: 'Say why it is hidden.' });
  const { rows } = await query(
    'update reviews set hidden_at = now(), hidden_by = $2, hidden_reason = $3, report_done_at = case when reported_at is not null then now() end where id = $1 returning *',
    [req.params.rid, req.staff.id, reason],
  );
  if (!rows.length) return res.status(404).json({ error: 'Review not found.' });
  await logStaff(req.staff.id, `Hid ${reviewLabel(rows[0])}: ${reason}`);
  countsChanged();
  res.json({ ok: true });
});

// POST /api/staff/reviews/:rid/restore: show a hidden review again
router.post('/reviews/:rid/restore', reviewNum, requireStaff(), async (req, res) => {
  const { rows } = await query(
    'update reviews set hidden_at = null, hidden_by = null, hidden_reason = null, report_done_at = case when reported_at is not null then now() end where id = $1 returning *',
    [req.params.rid],
  );
  if (!rows.length) return res.status(404).json({ error: 'Review not found.' });
  await logStaff(req.staff.id, `Showed ${reviewLabel(rows[0])} again`);
  countsChanged();
  res.json({ ok: true });
});

// POST /api/staff/reviews/:rid/fine: the report was checked and the review stays
router.post('/reviews/:rid/fine', reviewNum, requireStaff(), async (req, res) => {
  const { rows } = await query('update reviews set report_done_at = now() where id = $1 and reported_at is not null returning *', [req.params.rid]);
  if (!rows.length) return res.status(404).json({ error: 'Review not found.' });
  await logStaff(req.staff.id, `Kept ${reviewLabel(rows[0])} after a report`);
  countsChanged();
  res.json({ ok: true });
});

export default router;

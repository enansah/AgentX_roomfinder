import { Router } from 'express';
import { query, pool } from '../db.js';
import { sendSms } from '../lib/sms.js';
import { logStaff, requireStaff } from '../lib/staffSession.js';
import { countsChanged } from '../lib/helpLive.js';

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
    `select r.id, r.type, r.area, r.hidden_at, u.phone as landlord_phone,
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

export default router;

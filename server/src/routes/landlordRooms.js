import { Router } from 'express';
import { checkIds, isId } from '../lib/ids.js';
import { closeAsk } from '../lib/roomAsks.js';
import { roomListed } from '../lib/roomAlerts.js';
import { fileLink } from './files.js';
import { pool, query } from '../db.js';
import { requireUser } from '../lib/session.js';
import { tellWatchers } from '../lib/watch.js';
import { checkRoom } from '../lib/roomRules.js';
import { areaFor } from '../lib/area.js';
import { fillNear } from '../lib/near.js';
import { pausedStop } from '../lib/plan.js';
import { startPayment, momoOf, BOOSTS } from '../lib/payments.js';

const router = checkIds(Router());
router.use(requireUser('landlord'));

// room ids are numbers; anything else is "not found" rather than a database error
router.param('id', (req, res, next, id) => (/^\d+$/.test(id) ? next() : res.status(404).json({ error: 'Room not found.' })));

// check that every photo and the agreement in the form are files this landlord uploaded; returns the problem or the files
export async function ownFiles(userId, body) {
  const ph = body.photos || {};
  const photoList = [
    ...ph.room.slice(0, 3).map((id, i) => ({ kind: 'room', id, position: i })),
    ...['kitchen', 'washroom', 'compound'].filter((k) => ph[k]).map((k) => ({ kind: k, id: ph[k], position: 0 })),
  ];
  const ids = [...photoList.map((p) => p.id), ...(body.agreement ? [body.agreement] : [])].map(String).filter((id) => /^\d+$/.test(id));
  const { rows: mine } = await query('select id, kind, url from uploads where user_id = $1 and id = any($2::bigint[])', [userId, ids]);
  const byId = new Map(mine.map((u) => [String(u.id), u]));
  if (photoList.some((p) => byId.get(String(p.id))?.kind !== 'photo')) return { error: 'A photo did not upload. Add it again.' };
  const agreement = body.agreement ? byId.get(String(body.agreement)) : null;
  if (body.agreement && agreement?.kind !== 'agreement') return { error: 'The tenancy agreement did not upload. Add it again.' };
  return { photos: photoList.map((p) => ({ ...p, url: byId.get(String(p.id)).url })), agreement };
}

// save a room's photos (after clearing the old ones when editing)
async function savePhotos(db, roomId, photos) {
  await db.query('delete from room_photos where room_id = $1', [roomId]);
  for (const p of photos) {
    await db.query('insert into room_photos (room_id, kind, url, position, upload_id) values ($1, $2, $3, $4, $5)', [roomId, p.kind, p.url, p.position, p.id]);
  }
}

// GET /api/landlord/rooms: the signed-in landlord's rooms, newest first, with a cover photo
router.get('/', async (req, res) => {
  const { rows } = await query(
    `select r.id, r.region, r.area, r.type, r.price, r.rooms_count, r.water, r.meter, r.washroom, r.created_at, r.boosted_until, r.hidden_at, r.hidden_reason,
            (select p.url from room_photos p where p.room_id = r.id and p.kind = 'room' order by p.position limit 1) as cover_url,
            (select count(*)::int from tenants t where t.room_id = r.id and t.left_at is null) as rented
       from rooms r
      where r.landlord_id = $1 and r.removed_at is null
      order by r.created_at desc`,
    [req.user.id],
  );

  // top: true while a boost is running
  res.json({ rooms: rows.map((r) => ({ ...r, top: !!r.boosted_until && new Date(r.boosted_until) > new Date() })) });
});

// GET /api/landlord/rooms/:id: one room with all its details, photos and agreement (Room page, Edit room, "Add a different room here")
router.get('/:id', async (req, res) => {
  const { rows } = await query('select * from rooms where id = $1 and landlord_id = $2 and removed_at is null', [req.params.id, req.user.id]);
  if (!rows.length) return res.status(404).json({ error: 'Room not found.' });
  const room = rows[0];
  const photos = await query("select kind, url, upload_id from room_photos where room_id = $1 order by array_position(array['room','kitchen','washroom','compound'], kind), position", [room.id]);
  const agr = room.agreement_url
    ? (await query("select id, url, mime from uploads where user_id = $1 and url = $2 and kind = 'agreement' limit 1", [req.user.id, room.agreement_url])).rows[0]
    : null;
  // a private agreement opens through the checked address
  if (agr) agr.url = fileLink(agr.id, agr.url);
  room.agreement_url = agr?.url || null;
  const rented = await query('select count(*)::int as n from tenants where room_id = $1 and left_at is null', [room.id]);
  res.json({ room: { ...room, photos: photos.rows, agreement: agr || null, landlord: req.user.name, rented: rented.rows[0].n } });
});

// POST /api/landlord/rooms: publish a new room from the Add room form
router.post('/', async (req, res) => {
  if (!req.user.verified) return res.status(403).json({ error: 'Finish verifying before you list a room. Tenants trust verified landlords.' });

  const { problems, room } = checkRoom(req.body);
  if (problems.length) return res.status(400).json({ error: problems[0], problems });
  const files = await ownFiles(req.user.id, req.body);
  if (files.error) return res.status(400).json({ error: files.error });

  const area = await areaFor(room.lat, room.lng, room.region);

  // save the room and its photos together, or neither
  const db = await pool.connect();
  try {
    await db.query('begin');
    const { rows } = await db.query(
      `insert into rooms (landlord_id, region, area, lat, lng, gps_address, type, size, price, advance_months, agreement_months, rooms_count,
                          water, meter, washroom, kitchen, landlord_on_site, road, phone, agreement_url)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20) returning id`,
      [req.user.id, room.region, area, room.lat, room.lng, room.gps, room.type, room.size, room.price, room.adv, room.agr, room.rooms,
        room.water, room.meter, room.washroom, room.kitchen, room.onSite, room.road, room.phone, files.agreement?.url || null],
    );
    await savePhotos(db, rows[0].id, files.photos);
    // it waited for someone at the house: that link and what was kept for it are done
    if (isId(req.body.ask)) await closeAsk(db, req.body.ask, req.user.id);
    await db.query('commit');
    res.status(201).json({ id: rows[0].id, area });
    fillNear(rows[0].id, room.lat, room.lng);
    roomListed(rows[0].id); // "New rooms" alerts for renters who saved this area
  } catch (e) {
    await db.query('rollback');
    throw e;
  } finally {
    db.release();
  }
});

// PUT /api/landlord/rooms/:id: save changes from Edit room (same checks as publishing)
router.put('/:id', async (req, res) => {
  const { rows: found } = await query('select lat, lng, region, area, near from rooms where id = $1 and landlord_id = $2 and removed_at is null', [req.params.id, req.user.id]);
  if (!found.length) return res.status(404).json({ error: 'Room not found.' });

  const { problems, room } = checkRoom(req.body);
  if (problems.length) return res.status(400).json({ error: problems[0], problems });
  const files = await ownFiles(req.user.id, req.body);
  if (files.error) return res.status(400).json({ error: files.error });

  // only look the area up again when the pin or region changed
  const old = found[0];
  const moved = old.lat !== room.lat || old.lng !== room.lng || old.region !== room.region;
  const area = moved ? await areaFor(room.lat, room.lng, room.region) : old.area;

  const db = await pool.connect();
  try {
    await db.query('begin');
    await db.query(
      `update rooms set region=$3, area=$4, lat=$5, lng=$6, gps_address=$7, type=$8, size=$9, price=$10, advance_months=$11, agreement_months=$12,
                        rooms_count=$13, water=$14, meter=$15, washroom=$16, kitchen=$17, landlord_on_site=$18, road=$19, phone=$20, agreement_url=$21,
                        updated_at=now()
        where id = $1 and landlord_id = $2`,
      [req.params.id, req.user.id, room.region, area, room.lat, room.lng, room.gps, room.type, room.size, room.price, room.adv, room.agr,
        room.rooms, room.water, room.meter, room.washroom, room.kitchen, room.onSite, room.road, room.phone, files.agreement?.url || null],
    );
    await savePhotos(db, req.params.id, files.photos);
    await db.query('commit');
    res.json({ id: Number(req.params.id), area });
    if (moved || !old.near) fillNear(req.params.id, room.lat, room.lng);
    // more rooms (or an edit) may have freed one up: tell people waiting
    tellWatchers(req.params.id).catch((e) => console.error(e));
    roomListed(req.params.id);
  } catch (e) {
    await db.query('rollback');
    throw e;
  } finally {
    db.release();
  }
});

// DELETE /api/landlord/rooms/:id: take a room off the map (kept in the database for records)
router.delete('/:id', async (req, res) => {
  const { rowCount } = await query(
    'update rooms set removed_at = now(), updated_at = now() where id = $1 and landlord_id = $2 and removed_at is null',
    [req.params.id, req.user.id],
  );
  if (!rowCount) return res.status(404).json({ error: 'Room not found.' });
  res.json({ ok: true });
});

// POST /api/landlord/rooms/:id/boost: pay by MoMo to show a room near the top for 7, 14 or 30 days
router.post('/:id/boost', async (req, res) => {
  if (await pausedStop(req, res)) return;
  const b = req.body || {};
  const days = Number(b.days);
  if (!BOOSTS[days]) return res.status(400).json({ error: 'Pick how long' });
  const { rows } = await query('select id, hidden_at from rooms where id = $1 and landlord_id = $2 and removed_at is null', [req.params.id, req.user.id]);
  if (!rows.length) return res.status(404).json({ error: 'Room not found.' });
  if (rows[0].hidden_at) return res.status(400).json({ error: "This room is hidden after a report, so it can't be boosted." });
  const momo = momoOf(b, res);
  if (!momo) return;
  const p = await startPayment({ user: req.user, purpose: 'boost', qty: days, amount: BOOSTS[days], ...momo, sim: b.sim, roomId: rows[0].id });
  res.status(201).json({ payment: { ref: p.ref, status: p.status, total: Number(p.total) } });
});

export default router;

import { Router } from 'express';
import { pool, query } from '../db.js';
import { requireUser } from '../lib/session.js';
import { checkRoom } from '../lib/roomRules.js';
import { areaFor } from '../lib/area.js';

const router = Router();
router.use(requireUser('landlord'));

// room ids are numbers; anything else is "not found" rather than a database error
router.param('id', (req, res, next, id) => (/^\d+$/.test(id) ? next() : res.status(404).json({ error: 'Room not found.' })));

// GET /api/landlord/rooms: the signed-in landlord's rooms, newest first, with a cover photo
router.get('/', async (req, res) => {
  const { rows } = await query(
    `select r.id, r.region, r.area, r.type, r.price, r.rooms_count, r.water, r.meter, r.washroom, r.created_at,
            (select p.url from room_photos p where p.room_id = r.id and p.kind = 'room' order by p.position limit 1) as cover_url
       from rooms r
      where r.landlord_id = $1 and r.removed_at is null
      order by r.created_at desc`,
    [req.user.id],
  );

  // rented: counted from tenants once the Tenants pages exist
  // top: true while a boost is running, once Boost exists
  res.json({ rooms: rows.map((r) => ({ ...r, rented: 0, top: false })) });
});

// GET /api/landlord/rooms/:id: one room with all its details and photos (used by "Add a different room here")
router.get('/:id', async (req, res) => {
  const { rows } = await query('select * from rooms where id = $1 and landlord_id = $2 and removed_at is null', [req.params.id, req.user.id]);
  if (!rows.length) return res.status(404).json({ error: 'Room not found.' });
  const photos = await query('select kind, url, upload_id from room_photos where room_id = $1 order by kind, position', [req.params.id]);
  res.json({ room: { ...rows[0], photos: photos.rows } });
});

// POST /api/landlord/rooms: publish a new room from the Add room form
router.post('/', async (req, res) => {
  if (!req.user.verified) return res.status(403).json({ error: 'Finish verifying before you list a room. Tenants trust verified landlords.' });

  const { problems, room } = checkRoom(req.body);
  if (problems.length) return res.status(400).json({ error: problems[0], problems });

  // every photo and the agreement must be files this landlord uploaded
  const ph = req.body.photos || {};
  const photoList = [
    ...ph.room.slice(0, 3).map((id, i) => ({ kind: 'room', id, position: i })),
    ...['kitchen', 'washroom', 'compound'].filter((k) => ph[k]).map((k) => ({ kind: k, id: ph[k], position: 0 })),
  ];
  const ids = [...photoList.map((p) => p.id), ...(req.body.agreement ? [req.body.agreement] : [])].map(String).filter((id) => /^\d+$/.test(id));
  const { rows: mine } = await query('select id, kind, url from uploads where user_id = $1 and id = any($2::bigint[])', [req.user.id, ids]);
  const byId = new Map(mine.map((u) => [String(u.id), u]));
  if (photoList.some((p) => byId.get(String(p.id))?.kind !== 'photo')) return res.status(400).json({ error: 'A photo did not upload. Add it again.' });
  const agreement = req.body.agreement ? byId.get(String(req.body.agreement)) : null;
  if (req.body.agreement && agreement?.kind !== 'agreement') return res.status(400).json({ error: 'The tenancy agreement did not upload. Add it again.' });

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
        room.water, room.meter, room.washroom, room.kitchen, room.onSite, room.road, room.phone, agreement?.url || null],
    );
    for (const p of photoList) {
      await db.query('insert into room_photos (room_id, kind, url, position, upload_id) values ($1, $2, $3, $4, $5)', [rows[0].id, p.kind, byId.get(String(p.id)).url, p.position, p.id]);
    }
    await db.query('commit');
    res.status(201).json({ id: rows[0].id, area });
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

export default router;

import { Router } from 'express';
import { query } from '../db.js';
import { requireUser } from '../lib/session.js';

const router = Router();
router.use(requireUser('landlord'));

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

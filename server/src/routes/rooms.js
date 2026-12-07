import { Router } from 'express';
import { query } from '../db.js';

// Find a room: the public map and room pages. No sign-in needed.
const router = Router();

// room ids are numbers; anything else is "not found"
router.param('id', (req, res, next, id) => (/^\d+$/.test(id) ? next() : res.status(404).json({ error: 'Room not found.' })));

// rooms tenants can see: not removed, and the landlord's plan is not paused
// (paused = 7 days past the end of the free month or the paid time)
const LIVE = `r.removed_at is null and r.lat is not null
  and greatest(u.created_at + interval '30 days', coalesce(u.plan_paid_until, u.created_at)) + interval '7 days' > now()`;

// GET /api/rooms: every live room with what the map, list and room card need
router.get('/', async (req, res) => {
  const { rows } = await query(
    `select r.id, r.region, r.area, r.lat, r.lng, r.gps_address, r.type, r.price, r.rooms_count, r.advance_months,
            r.water, r.meter, r.washroom, r.kitchen, r.landlord_on_site, r.near, r.created_at,
            (r.boosted_until is not null and r.boosted_until > now()) as boosted,
            array(select p.url from room_photos p where p.room_id = r.id and p.kind = 'room' order by p.position limit 3) as pics,
            (select count(*)::int from tenants t where t.room_id = r.id and t.left_at is null) as rented
       from rooms r join users u on u.id = r.landlord_id
      where ${LIVE}
      order by r.created_at desc`,
  );
  res.set('Cache-Control', 'public, max-age=30');
  res.json({ rooms: rows });
});

// GET /api/rooms/:id: one live room with photos, landlord and agreement (the tenant room page)
router.get('/:id', async (req, res) => {
  const { rows } = await query(
    `select r.id, r.region, r.area, r.lat, r.lng, r.gps_address, r.type, r.size, r.price, r.advance_months, r.agreement_months, r.rooms_count,
            r.water, r.meter, r.washroom, r.kitchen, r.landlord_on_site, r.road, r.agreement_url, r.near,
            (r.boosted_until is not null and r.boosted_until > now()) as boosted,
            u.name as landlord, u.verified as landlord_verified, r.landlord_id
       from rooms r join users u on u.id = r.landlord_id
      where r.id = $1 and ${LIVE}`,
    [req.params.id],
  );
  if (!rows.length) return res.status(404).json({ error: 'This room is no longer on AGENTX.' });
  const { landlord_id, ...room } = rows[0];
  const photos = await query(
    "select kind, url from room_photos where room_id = $1 order by array_position(array['room','kitchen','washroom','compound'], kind), position",
    [room.id],
  );
  const agr = room.agreement_url
    ? (await query("select url, mime from uploads where user_id = $1 and url = $2 and kind = 'agreement' limit 1", [landlord_id, room.agreement_url])).rows[0]
    : null;
  const rented = await query('select count(*)::int as n from tenants where room_id = $1 and left_at is null', [room.id]);
  res.json({ room: { ...room, photos: photos.rows, agreement: agr || null, rented: rented.rows[0].n } });
});

export default router;

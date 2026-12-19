import { query } from '../db.js';
import { sendPush } from './push.js';

// "New rooms" alerts: a renter saves an area on Find a room (at most 3), and hears when matching rooms are listed.
// A room counts when it's in that area (same name, or within 3 km of the place), in the budget and of the type
// saved. At most one phone alert a day for each saved area: more rooms that day are summed up in the next one.
// Tables from migration 045; until it has run, nothing is saved or sent.
export const MAX_AREAS = 3;
const NEAR_KM = 3;
const missing = (e) => e.code === '42P01' || e.code === '42703'; // tables not made yet

// a room was listed or became free: note it for every matching saved area (not the landlord's own), then send what is due.
// Each room is told to each saved area once.
export async function roomListed(roomId) {
  try {
    await query(
      `insert into saved_area_hits (saved_area_id, room_id)
       select s.id, r.id
         from rooms r join saved_areas s on s.region = r.region
         join users u on u.id = s.user_id
        where r.id = $1 and r.removed_at is null and r.hidden_at is null
          and (select count(*) from tenants t where t.room_id = r.id and t.left_at is null) < r.rooms_count
          and s.user_id <> r.landlord_id and u.notif_rooms is not false
          and (s.max_price is null or r.price <= s.max_price)
          and (s.room_type is null or s.room_type = r.type)
          and (s.area is null or lower(s.area) = lower(r.area)
               or (s.lat is not null and r.lat is not null
                   and 111.32 * sqrt(power(r.lat - s.lat, 2) + power((r.lng - s.lng) * cos(radians(s.lat)), 2)) <= ${NEAR_KM}))
       on conflict do nothing`,
      [roomId],
    );
    await sendDue();
  } catch (e) {
    if (!missing(e)) console.error('[room alerts]', e.message);
  }
}

// one alert for each saved area with new rooms waiting, if none was sent to it in the last day (also run by the job queue)
export async function sendDue() {
  let n = 0;
  try {
    const { rows } = await query(
      `select s.id, s.user_id, coalesce(s.area, s.region || ' Region') as place,
              json_agg(json_build_object('id', r.id, 'type', r.type, 'price', r.price, 'area', r.area) order by r.id) as rooms
         from saved_areas s
         join saved_area_hits h on h.saved_area_id = s.id and h.sent_at is null
         join rooms r on r.id = h.room_id and r.removed_at is null and r.hidden_at is null
         join users u on u.id = s.user_id and u.notif_rooms is not false
        where s.last_sent_at is null or s.last_sent_at < now() - interval '1 day'
        group by s.id`,
    );
    for (const s of rows) {
      const one = s.rooms.length === 1 ? s.rooms[0] : null;
      await sendPush('user', s.user_id, {
        title: one ? `New ${one.type.toLowerCase()} in ${one.area}` : `${s.rooms.length} new rooms in ${s.place}`,
        body: one ? `GH₵${Number(one.price).toLocaleString('en-GB')} a month. Tap to see it.` : 'Rooms you saved this area for. Tap to see them.',
        url: one ? '/rooms/' + one.id : '/rooms',
        tag: 'new-rooms-' + s.id,
      }).catch(() => {});
      await query('update saved_area_hits set sent_at = now() where saved_area_id = $1 and sent_at is null', [s.id]);
      await query('update saved_areas set last_sent_at = now() where id = $1', [s.id]);
      n++;
    }
  } catch (e) {
    if (!missing(e)) throw e;
  }
  return n;
}

import { query } from '../db.js';
import { sendSms } from './sms.js';
import { APP_URL } from './rent.js';

// "Tell me when it's free": when a room in a full listing frees up, text everyone waiting once, then drop their alerts.
// Call it after a tenant moves out or a landlord adds rooms. (Inline for now; goes on the pg-boss queue later.)
export async function tellWatchers(roomId) {
  if (!roomId) return;
  const { rows } = await query(
    `select r.id, r.type, r.area, r.rooms_count,
            (select count(*)::int from tenants t where t.room_id = r.id and t.left_at is null) as rented
       from rooms r where r.id = $1 and r.removed_at is null and r.hidden_at is null`,
    [roomId],
  );
  const r = rows[0];
  if (!r || r.rented >= r.rooms_count) return;
  const { rows: who } = await query(
    'delete from room_watches w using users u where w.room_id = $1 and u.id = w.user_id returning coalesce(u.phone, u.email) as phone',
    [roomId],
  );
  for (const w of who) {
    await sendSms(w.phone, `A room is free: ${r.type} in ${r.area}. See it and book on AGENTX: ${APP_URL}/rooms/${r.id}`).catch((e) => console.error(e));
  }
}

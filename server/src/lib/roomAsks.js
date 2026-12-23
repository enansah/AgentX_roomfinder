import { query } from '../db.js';

// Rooms waiting for someone at the house to add the location (and photos): see routes/roomAsks.js

// a link ends when the person sends, when the landlord publishes or cancels, or after this many days
export const LINK_DAYS = 3;
export const MAX_SMS = 3; // for each room
export const MAX_SMS_DAY = 10; // for each landlord, so links can't be used to text strangers

// waiting: the link is open; ended: nobody sent in time; ready: the landlord can check it and publish
export const askState = (a) => (a.sent_at ? 'ready' : new Date(a.expires_at) < new Date() ? 'ended' : 'waiting');

// the room was published or the landlord cancelled: the link stops, and the number and answers are forgotten
export async function closeAsk(db, id, landlordId) {
  const { rowCount } = await db.query(
    "update room_asks set closed_at = now(), helper_phone = null, form = '{}', photos = '{}', lat = null, lng = null, gps = null where id = $1 and landlord_id = $2 and closed_at is null",
    [id, landlordId],
  );
  return rowCount > 0;
}

// every hour: forget numbers whose link ran out; drop closed ones after 2 days (kept that long to count the day's texts)
export async function tidyAsks() {
  await query('update room_asks set helper_phone = null where helper_phone is not null and expires_at < now()');
  await query("delete from room_asks where closed_at < now() - interval '2 days' or updated_at < now() - interval '90 days'");
}

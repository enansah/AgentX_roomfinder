import { query } from '../db.js';

// Duplicate photos: the same picture on listings of two different accounts (tables from migration 048).
// Each photo has a 64-bit fingerprint; two photos "match" when at most MAX_DIST of the bits differ.

export const MAX_DIST = 6;
const HEX16 = /^[0-9a-f]{16}$/;
export const validHash = (h) => typeof h === 'string' && HEX16.test(h);

// how many bits differ between two fingerprints
export function hamming(a, b) {
  let x = BigInt('0x' + a) ^ BigInt('0x' + b);
  let n = 0;
  while (x) {
    n += Number(x & 1n);
    x >>= 1n;
  }
  return n;
}

// a and b are listing photos: { uploadId, phash, src, userId, roomId, landlordId, hostelId }.
// They are a duplicate when the fingerprints were made the same way and match, and they belong to different accounts:
// not the same uploader, not two rooms of one landlord, not two pictures of one hostel.
export function isDupe(a, b) {
  if (!validHash(a.phash) || !validHash(b.phash) || a.src !== b.src) return false;
  if (String(a.uploadId) === String(b.uploadId)) return false;
  if (a.userId && b.userId && String(a.userId) === String(b.userId)) return false;
  if (a.landlordId && b.landlordId && String(a.landlordId) === String(b.landlordId)) return false;
  if (a.hostelId && b.hostelId && String(a.hostelId) === String(b.hostelId)) return false;
  return hamming(a.phash, b.phash) <= MAX_DIST;
}

// every photo on a live room or a hostel page that has a fingerprint
const LISTING_PHOTOS = `
  select u.id as upload_id, u.phash, u.phash_src, u.user_id, u.dupe_checked_at, u.created_at,
         r.id as room_id, r.landlord_id, null::bigint as hostel_id
    from room_photos p join rooms r on r.id = p.room_id and r.removed_at is null
    join uploads u on u.url = p.url and u.kind = 'photo' and u.phash is not null
  union all
  select u.id, u.phash, u.phash_src, u.user_id, u.dupe_checked_at, u.created_at, null, null, h.id
    from hostel_photos p join hostels h on h.id = p.hostel_id
    join uploads u on u.url = p.url and u.kind = 'photo' and u.phash is not null`;

const asPhoto = (r) => ({
  uploadId: r.upload_id,
  phash: r.phash,
  src: r.phash_src,
  userId: r.user_id,
  roomId: r.room_id,
  landlordId: r.landlord_id,
  hostelId: r.hostel_id,
  checked: !!r.dupe_checked_at,
  at: new Date(r.created_at).getTime(),
});

// the new pairs among photos: each photo not checked yet against all the others. Returns [{ a, b, dist }], a the newer.
export function newPairs(photos) {
  const out = [];
  const seen = new Set();
  for (const p of photos) {
    if (p.checked) continue;
    for (const q of photos) {
      if (!isDupe(p, q)) continue;
      const [a, b] = p.at > q.at || (p.at === q.at && Number(p.uploadId) > Number(q.uploadId)) ? [p, q] : [q, p];
      const key = a.uploadId + '-' + b.uploadId;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ a, b, dist: hamming(a.phash, b.phash) });
    }
  }
  return out;
}

// compare photos added since the last look (at most once a minute); saves new pairs for the staff. Never throws.
let lastScan = 0;
export async function scanDupes({ force = false } = {}) {
  if (!force && Date.now() - lastScan < 60000) return 0;
  lastScan = Date.now();
  try {
    const { rows } = await query(LISTING_PHOTOS);
    const photos = rows.map(asPhoto);
    const pairs = newPairs(photos);
    for (const p of pairs)
      await query('insert into photo_dupes (a_upload, b_upload, dist) values ($1, $2, $3) on conflict do nothing', [p.a.uploadId, p.b.uploadId, p.dist]);
    const fresh = [...new Set(photos.filter((p) => !p.checked).map((p) => p.uploadId))];
    if (fresh.length) await query('update uploads set dupe_checked_at = now() where id = any($1)', [fresh]);
    return pairs.length;
  } catch (e) {
    if (e.code !== '42P01' && e.code !== '42703') console.error('[photo dupes]', e.message); // tables not made yet (migration 048)
    return 0;
  }
}

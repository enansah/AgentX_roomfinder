// Gives old listing photos (on rooms and hostel pages) their fingerprint for the duplicate photo check (migration 048).
// Cloudinary photos only: photos on this computer's disk are skipped. It asks Cloudinary once per photo, slowly,
// to stay inside the free plan's hourly limit of admin calls.
//   npm run fill-photo-hashes -w server              shows how many photos would be done (changes nothing)
//   npm run fill-photo-hashes -w server -- --go      fills them (at most 300 per run; run again for more)
import { pool, query } from '../src/db.js';
import { cloudPhash } from '../src/lib/storage.js';
import { validHash } from '../src/lib/photoDupes.js';

const go = process.argv.includes('--go');
const LIMIT = 300;
const WAIT_MS = 8000; // about 450 calls an hour at most

const { rows } = await query(
  `select distinct u.id, u.url from uploads u
    where u.kind = 'photo' and u.phash is null and u.url like 'https://res.cloudinary.com/%'
      and (exists(select 1 from room_photos p where p.url = u.url) or exists(select 1 from hostel_photos p where p.url = u.url))
    order by u.id limit ${LIMIT}`,
);
console.log(`${rows.length} listing photos without a fingerprint${rows.length === LIMIT ? ' (the first ' + LIMIT + ')' : ''}`);
if (!go) console.log('Nothing changed. Add -- --go to fill them.');
else {
  let done = 0;
  for (const u of rows) {
    try {
      const h = await cloudPhash(u.url);
      if (validHash(h)) {
        await query("update uploads set phash = $2, phash_src = 'cld', dupe_checked_at = null where id = $1", [u.id, h]);
        done++;
      }
      console.log(`photo ${u.id}: ${validHash(h) ? 'done' : 'no fingerprint from Cloudinary'}`);
    } catch (e) {
      console.log(`photo ${u.id}: failed (${e?.error?.message || e.message}). Try again later.`);
    }
    await new Promise((ok) => setTimeout(ok, WAIT_MS));
  }
  console.log(`${done} done. The staff site compares them the next time Reports is opened.`);
}
await pool.end();

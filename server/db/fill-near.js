// Fills "What's nearby" for rooms that don't have it yet (rooms listed before it existed,
// or when the lookup failed). Run with: npm run fill-near
import { pool, query } from '../src/db.js';
import { nearFor } from '../src/lib/near.js';

const { rows } = await query('select id, lat, lng from rooms where near is null and removed_at is null and lat is not null order by id');
console.log(`${rows.length} rooms to fill`);
for (const r of rows) {
  const near = await nearFor(r.lat, r.lng);
  if (near) await query('update rooms set near = $2 where id = $1', [r.id, near]);
  console.log(`room ${r.id}: ${near ? 'done' : 'lookup failed, try again later'}`);
  await new Promise((ok) => setTimeout(ok, 1500)); // be gentle with the free Overpass server
}
await pool.end();

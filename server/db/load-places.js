// Loads the hostels that are not on AGENTX yet into hostel_places, from data/<campus>/hostels.csv
// (made by scripts/hostel-sources.py, with the owner's fixes). Only rows marked "hostel" are used.
// A place near two schools is kept once, with both schools. Run again after the data changes: npm run load-places
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool } from '../src/db.js';

const DATA = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../data');

// read a CSV file into objects (quoted fields may hold commas and doubled quotes)
const readCsv = (file) => {
  const text = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [],
    cell = '',
    q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') ((cell += '"'), i++);
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') (row.push(cell), (cell = ''));
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      (row.push(cell), rows.push(row), (row = []), (cell = ''));
    } else cell += ch;
  }
  if (cell || row.length) (row.push(cell), rows.push(row));
  const [head, ...body] = rows.filter((r) => r.length > 1);
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
};

// "Name (5.64, -0.18) | Name 2 (5.65, -0.18)" -> [[name, lat, lng], ...]
const buildingsOf = (s) =>
  String(s || '')
    .split(' | ')
    .map((b) => b.match(/^(.*) \((-?[\d.]+), (-?[\d.]+)\)$/))
    .filter(Boolean)
    .map((m) => [m[1], Number(m[2]), Number(m[3])]);

const campuses = readCsv(path.join(DATA, 'campuses.csv'));
const places = new Map();
for (const c of campuses) {
  const file = path.join(DATA, c.folder, 'hostels.csv');
  if (!fs.existsSync(file)) continue;
  for (const r of readCsv(file)) {
    if (r.kind !== 'hostel') continue;
    const lat = Number(r.lat),
      lng = Number(r.lon);
    if (!r.name || !Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    // the same place keeps the same key: its first map source, or the owner's name and pin
    const key = r.source_ids.split(' ')[0] || 'owner:' + r.name.toLowerCase() + '@' + lat.toFixed(4) + ',' + lng.toFixed(4);
    const p = places.get(key);
    if (p) {
      if (!p.campuses.includes(c.name)) p.campuses.push(c.name);
    } else
      places.set(key, { key, name: r.name, lat, lng, campuses: [c.name], buildings: buildingsOf(r.buildings), sources: r.sources, source_ids: r.source_ids });
  }
}

const db = await pool.connect();
try {
  await db.query('begin');
  for (const p of places.values())
    await db.query(
      `insert into hostel_places (key, name, lat, lng, campuses, buildings, sources, source_ids) values ($1, $2, $3, $4, $5, $6, $7, $8)
       on conflict (key) do update set name = $2, lat = $3, lng = $4, campuses = $5, buildings = $6, sources = $7, source_ids = $8, updated_at = now()`,
      [p.key, p.name, p.lat, p.lng, p.campuses, JSON.stringify(p.buildings), p.sources, p.source_ids],
    );
  // places dropped from the data go too, unless a manager already claimed them
  const { rowCount } = await db.query(
    'delete from hostel_places where not (key = any($1)) and id not in (select place_id from hostels where place_id is not null)',
    [[...places.keys()]],
  );
  await db.query('commit');
  console.log(`${places.size} places loaded, ${rowCount} old ones removed`);
} catch (e) {
  await db.query('rollback');
  throw e;
} finally {
  db.release();
  await pool.end();
}

// Exports sample rooms, region shapes and sample photos for the design prototype.
// Usage: node scripts/export-prototype-data.mjs <outDir>
import fs from 'node:fs';
import path from 'node:path';
import { makeSampleListings, sampleLandlord } from '../src/data/listings.js';
import { REGIONS } from '../src/data/regions.js';
import { nearestOfKind } from '../src/lib/geo.js';
import { samplePhoto } from '../src/lib/photo.js';

const out = process.argv[2];
fs.mkdirSync(path.join(out, 'photos'), { recursive: true });

const X = (lng) => +((lng + 3.3) * 100).toFixed(1);
const Y = (lat) => +((11.2 - lat) * 100).toFixed(1);

// Region outlines, thinned to keep the file small.
const geo = JSON.parse(fs.readFileSync(new URL('../src/data/regions.geo.json', import.meta.url), 'utf8'));
const regions = geo.features.map((f) => {
  const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
  let d = '';
  for (const poly of polys) {
    const ring = poly[0];
    let last = null;
    const pts = [];
    for (const [lng, lat] of ring) {
      if (last && Math.hypot(lng - last[0], lat - last[1]) < 0.03) continue;
      pts.push([X(lng), Y(lat)]);
      last = [lng, lat];
    }
    if (pts.length < 4) continue;
    d += 'M' + pts.map((p) => p.join(' ')).join('L') + 'Z';
  }
  const r = REGIONS.find((x) => x.name === f.properties.name);
  const lats = r.areas.map((a) => a[1]);
  const lngs = r.areas.map((a) => a[2]);
  return {
    name: r.name,
    capital: r.capital,
    d,
    cx: X(lngs.reduce((s, v) => s + v, 0) / lngs.length),
    cy: Y(lats.reduce((s, v) => s + v, 0) / lats.length),
  };
});

const listings = makeSampleListings().map((l) => {
  const near = {};
  for (const k of ['hospital', 'school', 'station', 'market']) {
    const n = nearestOfKind(l, k, 15);
    near[k] = n ? { name: n.name, km: +n.km.toFixed(1) } : null;
  }
  return {
    id: l.id, type: l.type, price: l.price, adv: l.advanceMonths, agr: l.agreementMonths, size: l.size,
    rooms: l.roomsAvailable, water: l.water, meter: l.meter, washroom: l.washroom, kitchen: l.kitchen,
    onSite: l.landlordOnSite, road: l.road, region: l.region, area: l.area, gps: l.gps,
    x: X(l.lng), y: Y(l.lat), landlord: sampleLandlord(l.id), near,
  };
});

const slug = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
for (const type of ['Single room', 'Chamber & hall', 'Self-contained', '2-bedroom']) {
  for (const kind of ['room', 'kitchen', 'washroom', 'compound']) {
    const uri = samplePhoto(kind, type);
    const svg = decodeURIComponent(uri.slice(uri.indexOf(',') + 1));
    fs.writeFileSync(path.join(out, 'photos', `${kind}-${slug(type)}.svg`), svg);
  }
}

fs.writeFileSync(path.join(out, 'data.json'), JSON.stringify({ regions, listings }));
console.log('regions', regions.length, 'listings', listings.length, 'bytes', fs.statSync(path.join(out, 'data.json')).size);

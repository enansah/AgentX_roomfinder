// "What's nearby" for a room: the closest hospital, school, trotro station and market within 15 km,
// found in OpenStreetMap through the Overpass API. Saved on the room so the map never waits for it.
// Later: move this onto the job queue with the other background work.
import { query } from '../db.js';

// the free public servers are often busy, so try the next one (and again after a wait)
const OVERPASS = process.env.OVERPASS_URL ? [process.env.OVERPASS_URL] : ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
const RADIUS = 15000; // metres

// which OpenStreetMap places count for each kind
const KINDS = {
  hospital: (t) => t.amenity === 'hospital',
  school: (t) => t.amenity === 'university' || t.amenity === 'college' || t.amenity === 'school',
  station: (t) => t.amenity === 'bus_station' || (t.public_transport === 'station' && t.bus === 'yes'),
  market: (t) => t.amenity === 'marketplace',
};

// straight-line distance in km between two points
export function kmBetween(a, b) {
  const r = (d) => (d * Math.PI) / 180;
  const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}

// look up the four places for a point; returns null if the lookup failed (try again later)
export async function nearFor(lat, lng) {
  const at = `(around:${RADIUS},${lat},${lng})`;
  const q = `[out:json][timeout:25];(
    nwr["amenity"="hospital"]${at};
    nwr["amenity"~"^(university|college)$"]${at};
    nwr["amenity"="school"]["name"]${at};
    nwr["amenity"="bus_station"]${at};
    nwr["public_transport"="station"]["bus"="yes"]${at};
    nwr["amenity"="marketplace"]${at};
  );out center tags;`;
  try {
    let els = null;
    for (const [i, url] of [...OVERPASS, ...OVERPASS].entries()) {
      if (i === OVERPASS.length) await new Promise((ok) => setTimeout(ok, 5000));
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': process.env.GEOCODE_UA || 'AGENTX/0.1 (room listings)' },
        body: 'data=' + encodeURIComponent(q),
        signal: AbortSignal.timeout(30000),
      }).catch(() => null);
      // a busy server can answer 200 with an error page instead of JSON, so check
      const data = res?.ok ? await res.json().catch(() => null) : null;
      if (data?.elements) {
        els = data.elements;
        break;
      }
    }
    if (!els) return null;
    const out = {};
    for (const [kind, fits] of Object.entries(KINDS)) {
      let best = null;
      for (const e of els) {
        const t = e.tags || {};
        const p = e.center ? { lat: e.center.lat, lng: e.center.lon } : { lat: e.lat, lng: e.lon };
        if (!t.name || p.lat == null || !fits(t)) continue;
        // universities and colleges first for "school", since tenants mostly mean those
        const km = kmBetween({ lat, lng }, p);
        const score = km + (kind === 'school' && t.amenity === 'school' ? 0.5 : 0);
        if (!best || score < best.score) best = { name: t.name, km, score };
      }
      out[kind] = best && best.km <= RADIUS / 1000 ? { name: best.name, km: Math.round(best.km * 10) / 10 } : null;
    }
    return out;
  } catch {
    return null;
  }
}

// fill in a room's nearby places without making the landlord wait
export function fillNear(roomId, lat, lng) {
  if (lat == null || lng == null) return;
  nearFor(lat, lng)
    .then((near) => near && query('update rooms set near = $2 where id = $1', [roomId, near]))
    .catch((e) => console.error('nearby places', e.message));
}

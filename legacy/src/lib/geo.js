import { AREAS, LANDMARKS, REGIONS } from '../data/regions.js';

// Distance in km between two points.
export function distanceKm(a, b) {
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function formatDistance(km) {
  if (km < 1) return `${Math.round(km * 1000 / 10) * 10} m`;
  if (km < 10) return `${km.toFixed(1)} km`;
  return `${Math.round(km)} km`;
}

const PLACES = [
  ...LANDMARKS.map(([name, lat, lng]) => ({ name, lat, lng, kind: 'landmark' })),
  ...AREAS.map((a) => ({ ...a, kind: 'area' })),
];

// Closest landmark or town to a point, e.g. "Madina Zongo Junction, 400 m".
export function nearestPlace(point) {
  let best = null;
  for (const p of PLACES) {
    const d = distanceKm(point, p);
    if (!best || d < best.km) best = { name: p.name, km: d };
  }
  return best;
}

// Which region a pin is in (by its nearest town).
export function regionFor(point) {
  let best = null;
  for (const a of AREAS) {
    const d = distanceKm(point, a);
    if (!best || d < best.d) best = { d, area: a };
  }
  return best.area;
}

// Ghana Post GPS digital address, e.g. GA-123-4567 or AK-0390-6587.
export function normaliseGps(text) {
  return text.toUpperCase().replace(/\s+/g, '-').replace(/[^A-Z0-9-]/g, '');
}

export function checkGps(text, regionName) {
  const code = normaliseGps(text);
  if (!code) return { ok: true, code: '' };
  if (!/^[A-Z]{2}-\d{3,4}-\d{4}$/.test(code)) {
    return { ok: false, code, message: 'Use the format GA-123-4567' };
  }
  const region = REGIONS.find((r) => r.name === regionName);
  if (region && code[0] !== region.gps) {
    return {
      ok: true,
      code,
      warning: `Addresses in ${region.name} usually start with "${region.gps}". Please double-check.`,
    };
  }
  return { ok: true, code };
}

export function directionsUrl(lat, lng) {
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
}

export function money(n) {
  return `GH₵${Math.round(n).toLocaleString('en-GH')}`;
}

// Closest landmark of one kind (hospital, school, station, market), if it's within maxKm.
export function nearestOfKind(point, kind, maxKm = 15) {
  let best = null;
  for (const [name, lat, lng, k] of LANDMARKS) {
    if (k !== kind) continue;
    const km = distanceKm(point, { lat, lng });
    if (km <= maxKm && (!best || km < best.km)) best = { name, km };
  }
  return best;
}

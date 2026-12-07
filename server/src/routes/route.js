import { Router } from 'express';

// Directions: the road route from the tenant to a room, from OSRM (OpenStreetMap routing).
// Before going live, OSRM_URL points at our own OSRM server with Ghana's map; the public demo
// server used while developing is for testing only.
const router = Router();
const OSRM = (process.env.OSRM_URL || 'https://router.project-osrm.org').replace(/\/$/, '');

// "5.6037,-0.187" → [lat, lng] inside Ghana's box, or null
function pointOf(s) {
  const m = /^(-?\d{1,2}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)$/.exec(String(s || ''));
  if (!m) return null;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  return lat > 4 && lat < 11.5 && lng > -3.6 && lng < 1.5 ? [lat, lng] : null;
}

// GET /api/route?from=lat,lng&to=lat,lng → { km, min, line: [[lat, lng], ...] }
router.get('/', async (req, res) => {
  const from = pointOf(req.query.from);
  const to = pointOf(req.query.to);
  if (!from || !to) return res.status(400).json({ error: 'Directions work inside Ghana only.' });
  try {
    const url = `${OSRM}/route/v1/driving/${from[1]},${from[0]};${to[1]},${to[0]}?overview=full&geometries=geojson`;
    const r = await fetch(url, { headers: { 'User-Agent': process.env.GEOCODE_UA || 'AGENTX/0.1 (directions)' }, signal: AbortSignal.timeout(8000) });
    const d = await r.json();
    const best = d.routes?.[0];
    if (!r.ok || !best) return res.status(404).json({ error: 'No road route found to this room.' });
    res.json({
      km: Math.round(best.distance / 100) / 10,
      min: Math.max(1, Math.round(best.duration / 60)),
      line: best.geometry.coordinates.map(([lng, lat]) => [lat, lng]),
    });
  } catch {
    res.status(503).json({ error: 'Directions are not available right now. Try again.' });
  }
});

export default router;

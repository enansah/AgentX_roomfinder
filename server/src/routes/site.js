import { Router } from 'express';
import { query } from '../db.js';
import { inGhana } from '../lib/ghana.js';

const router = Router();

// GET /api/site/ratings: the Rate AGENTX score for the About page. Only the count and the average, never anyone's
// name or words (people rated AGENTX privately). Nothing is shown until 5 people have rated.
let cache = { at: 0, body: null };
router.get('/ratings', async (req, res) => {
  if (!cache.body || Date.now() - cache.at > 10 * 60 * 1000) {
    const { rows } = await query('select count(*)::int as n, round(avg(stars)::numeric, 1)::float as avg from feedback');
    const { n, avg } = rows[0];
    const stars = [0, 0, 0, 0, 0]; // how many gave 5, 4, 3, 2 and 1 stars
    if (n >= 5) {
      const by = await query('select stars, count(*)::int as n from feedback group by stars');
      by.rows.forEach((r) => (stars[5 - r.stars] = r.n));
    }
    cache = { at: Date.now(), body: n >= 5 ? { count: n, avg, stars } : { count: 0 } };
  }
  res.set('Cache-Control', 'public, max-age=600').json(cache.body);
});

// POST /api/site/in-ghana { lat, lng }: is this pin in Ghana? Asked as soon as a room or hostel form places one
router.post('/in-ghana', (req, res) => res.json({ ok: inGhana(req.body?.lat, req.body?.lng) }));

export default router;

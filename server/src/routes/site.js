import { Router } from 'express';
import { query } from '../db.js';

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

export default router;

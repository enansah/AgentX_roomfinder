import { Router } from 'express';
import { dbIsUp } from '../db.js';

const router = Router();

// the database answers within 3 seconds
const dbAnswers = () => Promise.race([dbIsUp(), new Promise((r) => setTimeout(() => r(false), 3000))]);

// GET /api/health: is the server running (Render's own check uses this, so it answers 200 even while the database is slow)
router.get('/', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ ok: true, db: await dbAnswers(), time: new Date().toISOString() });
});

// GET /api/health/full: for uptime checks (UptimeRobot): 200 when the server and the database both answer, 503 when not.
// No secrets or details in the answer.
router.get('/full', async (req, res) => {
  const db = await dbAnswers();
  res.set('Cache-Control', 'no-store');
  res.status(db ? 200 : 503).json({ ok: db, db });
});

export default router;

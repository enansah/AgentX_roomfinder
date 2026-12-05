import { Router } from 'express';
import { dbIsUp } from '../db.js';

const router = Router();

// GET /api/health: is the server running, and can it reach the database?
router.get('/', async (req, res) => {
  res.json({ ok: true, db: await dbIsUp(), time: new Date().toISOString() });
});

export default router;

import { query, pool } from '../db.js';

// call credit packs: minutes -> price in cedis
export const CALL_PACKS = { 10: 5, 30: 12, 60: 20 };

// minutes of call credit the user has left (packs not yet expired)
export async function creditLeft(userId) {
  const { rows } = await query('select coalesce(sum(minutes - used), 0)::int as left from call_credits where user_id = $1 and expires_at > now()', [userId]);
  return rows[0].left;
}

// take minutes off the oldest packs first; returns how many were taken
export async function useCredit(userId, minutes) {
  const db = await pool.connect();
  let taken = 0;
  try {
    await db.query('begin');
    const { rows } = await db.query(
      'select id, minutes - used as left from call_credits where user_id = $1 and expires_at > now() and used < minutes order by expires_at, id for update',
      [userId],
    );
    for (const p of rows) {
      if (taken >= minutes) break;
      const n = Math.min(p.left, minutes - taken);
      await db.query('update call_credits set used = used + $2 where id = $1', [p.id, n]);
      taken += n;
    }
    await db.query('commit');
  } catch (e) {
    await db.query('rollback');
    throw e;
  } finally {
    db.release();
  }
  return taken;
}

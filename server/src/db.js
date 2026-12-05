import pg from 'pg';

// One shared pool for the whole server. Set DATABASE_URL in server/.env
// (see .env.example), e.g. postgres://postgres:yourpassword@localhost:5432/agentx
export const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  max: 10,
  idleTimeoutMillis: 30_000,
});

export const query = (text, params) => pool.query(text, params);

// true when the database answers, false when it is down or not set up yet
export async function dbIsUp() {
  if (!process.env.DATABASE_URL) return false;
  try {
    await pool.query('select 1');
    return true;
  } catch {
    return false;
  }
}

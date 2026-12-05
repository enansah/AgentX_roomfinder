// Runs every .sql file in db/migrations that has not run yet, in name order.
// Usage: npm run migrate (from the server folder) or npm run migrate -w server (from the root)
import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { pool } from '../src/db.js';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'migrations');

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is not set. Copy server/.env.example to server/.env and fill it in.');
  process.exit(1);
}

const client = await pool.connect();
try {
  // remember which files already ran
  await client.query('create table if not exists schema_migrations (name text primary key, ran_at timestamptz not null default now())');
  const done = new Set((await client.query('select name from schema_migrations')).rows.map((r) => r.name));
  const files = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort();
  // run each new file inside a transaction, so a failed file changes nothing
  for (const f of files) {
    if (done.has(f)) continue;
    const sql = await readFile(path.join(dir, f), 'utf8');
    await client.query('begin');
    try {
      await client.query(sql);
      await client.query('insert into schema_migrations (name) values ($1)', [f]);
      await client.query('commit');
      console.log('ran', f);
    } catch (e) {
      await client.query('rollback');
      throw e;
    }
  }
  console.log('Database is up to date.');
} finally {
  client.release();
  await pool.end();
}

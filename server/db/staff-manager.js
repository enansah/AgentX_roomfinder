// Makes the first staff manager (invites need a manager, so the first one is made here).
// Usage: npm run staff:manager (from the server folder). It asks for the details; the password is not shown or saved anywhere else.
import readline from 'node:readline';
import { pool } from '../src/db.js';
import { cleanPhone } from '../src/lib/phone.js';
import { hashPw, pwProblem } from '../src/lib/staffSession.js';

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is not set. Copy server/.env.example to server/.env and fill it in.');
  process.exit(1);
}

// ask one question; hidden answers (the password) are not echoed on a real terminal
const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY });
const lines = rl[Symbol.asyncIterator]();
async function ask(q, hidden) {
  process.stdout.write(q);
  if (hidden && process.stdin.isTTY) rl._writeToOutput = () => {};
  const { value } = await lines.next();
  rl._writeToOutput = (s) => process.stdout.write(s);
  if (hidden && process.stdin.isTTY) process.stdout.write('\n');
  return String(value || '').trim();
}

try {
  // up to two managers; add more people from the Team page
  const { rows: m } = await pool.query("select name, email from staff where role = 'manager' and active");
  if (m.length >= 2) throw new Error(`AGENTX already has two managers: ${m.map((x) => `${x.name} (${x.email})`).join(' and ')}.`);

  const email = (await ask('Work email: ')).toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error('That email is not right.');
  const name = (await ask('Full name: ')).replace(/\s+/g, ' ');
  if (name.split(' ').length < 2) throw new Error('Enter a first name and surname.');
  const phone = cleanPhone(await ask('Phone number (sign-in codes go here): '));
  if (!phone) throw new Error('Enter a 10-digit phone number starting with 0.');
  const pw = await ask('Password (8 or more characters): ', true);
  const pw2 = await ask('Type the password again: ', true);
  const bad = pwProblem(pw, pw2);
  if (bad) throw new Error(bad + '.');

  const { rows } = await pool.query("insert into staff (email, name, phone, role, pw_hash) values ($1, $2, $3, 'manager', $4) returning id", [
    email,
    name,
    phone,
    await hashPw(pw),
  ]);
  await pool.query('insert into staff_log (staff_id, what) values ($1, $2)', [rows[0].id, 'Was made the first manager from the server']);
  console.log(`Done. ${name} is the staff manager. Sign in at /staff.`);
} catch (e) {
  console.error(e.code === '23505' ? 'That email or phone already has a staff account.' : e.message);
  process.exitCode = 1;
} finally {
  rl.close();
  await pool.end();
}

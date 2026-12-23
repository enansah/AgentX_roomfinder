import crypto from 'node:crypto';
import { query } from '../db.js';
import { sendPush } from './push.js';
import { dropSockets, emitTo } from './realtime.js';

// The devices an account is signed in on: their names, spotting a new one, telling the others, and signing one out.
// Accounts, hostel students and marketers each have their own sign-ins table.
const KINDS = {
  user: { table: 'sessions', col: 'user_id' },
  student: { table: 'hostel_student_sessions', col: 'student_id' },
  marketer: { table: 'marketer_sessions', col: 'marketer_id' },
};
const COOKIE = 'agx_dev'; // a random id this browser keeps, so AGENTX knows it next time
const isProd = process.env.NODE_ENV === 'production';
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');

// "Chrome on Android" from what the browser says it is
export function deviceName(ua) {
  const s = String(ua || '');
  const pick = (list) => list.find(([re]) => re.test(s))?.[1] || '';
  const os = pick([
    [/iPhone|iPod/, 'iPhone'],
    [/iPad/, 'iPad'],
    [/Android/, 'Android'],
    [/Windows/, 'Windows'],
    [/CrOS/, 'Chromebook'],
    [/Macintosh|Mac OS X/, 'Mac'],
    [/Linux/, 'Linux'],
  ]);
  const app = pick([
    [/EdgA?\/|EdgiOS\//, 'Edge'],
    [/Opera Mini/, 'Opera Mini'],
    [/OPR\/|OPiOS\/|OPT\/|Opera/, 'Opera'],
    [/SamsungBrowser\//, 'Samsung Internet'],
    [/UCBrowser\//, 'UC Browser'],
    [/Firefox\/|FxiOS\//, 'Firefox'],
    [/Chrome\/|CriOS\//, 'Chrome'],
    [/Version\/.*Safari\//, 'Safari'],
  ]);
  return app && os ? app + ' on ' + os : app || os || 'Unknown device';
}

// this browser's id as saved in the database (null when it has none yet)
export function deviceOf(req) {
  const m = /(?:^|;\s*)agx_dev=([\w-]{20,64})/.exec(req?.headers?.cookie || '');
  return m ? sha(m[1]) : null;
}
// the same, giving the browser an id when it has none
function markDevice(req, res) {
  const has = deviceOf(req);
  if (has) return has;
  const id = crypto.randomBytes(24).toString('base64url');
  res.cookie(COOKIE, id, { httpOnly: true, sameSite: 'lax', secure: isProd, maxAge: 400 * 864e5, path: '/' }); // 400 days: the longest browsers allow
  return sha(id);
}

// every id this person has: a student has one for each hostel they have been in, all with the same number
async function idsOf(kind, id) {
  if (kind !== 'student') return [id];
  const { rows } = await query('select id from hostel_students where phone = (select phone from hostel_students where id = $1)', [id]);
  return rows.map((r) => r.id);
}

// Someone is signing in: remember the device, and when the account was used before but never here, tell its other
// devices. Older sign-ins left behind in this same browser end. Returns { hash, name } to save with the new sign-in.
export async function signInDevice(kind, id, req, res) {
  const { table, col } = KINDS[kind];
  const hash = markDevice(req, res);
  const name = deviceName(req?.headers?.['user-agent']);
  const ids = await idsOf(kind, id);
  const { rows } = await query(
    `insert into known_devices (${col}, device_hash, name, told)
     select $1, $2, $3, not exists (select 1 from known_devices where ${col} = any($4) and device_hash = $2)
        and (exists (select 1 from known_devices where ${col} = any($4)) or exists (select 1 from ${table} where ${col} = any($4) and expires_at > now()))
     on conflict (${col}, device_hash) do update set name = excluded.name
     returning told and xmax = 0 as fresh`,
    [id, hash, name, ids],
  );
  await query(`delete from ${table} where ${col} = any($1) and device_hash = $2`, [ids, hash]);
  if (rows[0]?.fresh) tellOthers(kind, id, name).catch((e) => console.error('[devices]', e.message)); // not waited for: signing in stays quick
  return { hash, name };
}

// "New sign-in": at once on open pages, and as an alert on phones that have them on
async function tellOthers(kind, id, name) {
  if (kind === 'user') emitTo(id, 'newdevice', {});
  let url = { student: '/hostels/student?devices=1', marketer: '/partners/home?devices=1' }[kind];
  if (!url) {
    const { rows } = await query('select role from users where id = $1', [id]);
    url = { hostel: '/hostel?devices=1', tenant: '/account?devices=1' }[rows[0]?.role] || '/landlord/account?devices=1';
  }
  const at = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Accra' });
  await sendPush(kind, id, { title: 'New sign-in', body: `${name}, today at ${at}. Not you? Tap to sign it out.`, url, tag: 'newdevice' });
}

// The app is being used: note when, every 10 minutes at most, and name a sign-in made before devices were saved.
// s: { device_hash, seen_old } from the sign-in's row; not waited for, so pages stay quick.
export const SEEN = `s.device_hash, (s.seen_at is null or s.seen_at < now() - interval '10 minutes') as seen_old`;
export function touchDevice(kind, id, tokenHash, s, req, res) {
  const { table, col } = KINDS[kind];
  const hash = res && !res.headersSent ? markDevice(req, res) : s.device_hash;
  if (!s.seen_old && hash === s.device_hash) return;
  const name = deviceName(req.headers['user-agent']);
  const save = async () => {
    await query(`update ${table} set seen_at = now(), device = $2, device_hash = $3 where token_hash = $1`, [tokenHash, name, hash]);
    if (hash !== s.device_hash) await query(`insert into known_devices (${col}, device_hash, name) values ($1, $2, $3) on conflict do nothing`, [id, hash, name]);
  };
  save().catch((e) => console.error('[devices]', e.message));
}

// the devices signed in now, this one first
export async function listDevices(kind, id, tokenHash) {
  const { table, col } = KINDS[kind];
  const { rows } = await query(
    `select pid as id, coalesce(device, 'Unknown device') as name, token_hash = $2 as here, coalesce(seen_at, created_at) as at
       from ${table} where ${col} = any($1) and expires_at > now() order by here desc, at desc`,
    [await idsOf(kind, id), tokenHash],
  );
  return rows;
}

// sign one other device out: its sign-in ends, its open pages close and its alerts stop. false when it is already out
export async function endDevice(kind, id, pid, tokenHash) {
  const { table, col } = KINDS[kind];
  const ids = await idsOf(kind, id);
  const { rows } = await query(`delete from ${table} where pid = $1 and ${col} = any($2) and token_hash <> $3 returning token_hash, device_hash`, [pid, ids, tokenHash]);
  if (!rows.length) return false;
  // alert addresses saved before devices were have no device: they turn back on by themselves when that phone opens AGENTX
  await query('delete from push_subscriptions where kind = $1 and owner_id = any($2) and device_hash is not distinct from $3', [kind, ids, rows[0].device_hash]);
  // forgotten too: if it signs in again, that is a new sign-in
  await query(`delete from known_devices where ${col} = any($1) and device_hash = $2`, [ids, rows[0].device_hash]);
  if (kind === 'user') dropSockets(id, (h) => h === rows[0].token_hash);
  return true;
}
// signed out everywhere: only this browser stays known
export async function forgetOthers(kind, id, req) {
  await query(`delete from known_devices where ${KINDS[kind].col} = any($1) and device_hash is distinct from $2`, [await idsOf(kind, id), deviceOf(req)]);
}

// new sign-ins this device hasn't been told about yet, oldest first; out: the sign-in to end, null when it has ended
export async function newDevices(kind, id, tokenHash) {
  const { table, col } = KINDS[kind];
  const { rows } = await query(
    `select k.id, k.name, k.first_at as at,
            (select o.pid from ${table} o where o.${col} = any($1) and o.device_hash = k.device_hash and o.expires_at > now() order by o.created_at desc limit 1) as out
       from ${table} s join known_devices k on k.${col} = any($1) and k.told and k.first_at > s.noted_at and k.device_hash is distinct from s.device_hash
      where s.token_hash = $2 order by k.first_at limit 10`,
    [await idsOf(kind, id), tokenHash],
  );
  return rows;
}
// this device has seen that one
export const seenNew = (kind, tokenHash, knownId) =>
  query(`update ${KINDS[kind].table} set noted_at = greatest(noted_at, (select first_at from known_devices where id = $2)) where token_hash = $1 and exists (select 1 from known_devices where id = $2)`, [
    tokenHash,
    knownId,
  ]);

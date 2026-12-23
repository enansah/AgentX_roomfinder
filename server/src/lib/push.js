import { sendNotification, setVapidDetails } from 'web-push';
import { query } from '../db.js';
import { isOurFile } from './storage.js';

// Phone alerts (web push): a short message that shows on the phone even when AGENTX is closed.
// Needs VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY (made once with: npx web-push generate-vapid-keys) and the
// push_subscriptions table (migration 039). Without them, alerts stay off quietly and nothing else changes.
const PUB = process.env.VAPID_PUBLIC_KEY || '';
const PRIV = process.env.VAPID_PRIVATE_KEY || '';
const SUBJECT = process.env.VAPID_SUBJECT || 'mailto:support@myagentxrent.com';

export let pushOn = false;
if (PUB && PRIV) {
  try {
    setVapidDetails(SUBJECT, PUB, PRIV);
    pushOn = true;
  } catch (e) {
    console.warn('[push] The VAPID keys are not right, so phone alerts are off:', e.message);
  }
}
export const pushKey = () => (pushOn ? PUB : null);

export const KINDS = ['user', 'student', 'staff', 'marketer', 'guest'];

// A hostel as the sender of an alert: its name goes before AGENTX in the title, and its logo is the picture,
// or (no logo) a card with its initials in its colour, drawn by the worker. h: a hostels row.
export function fromHostel(h) {
  if (!h?.name) return undefined;
  const hex = (x) => (/^#[0-9a-f]{6}$/i.test(x || '') ? x : '');
  const g = String(h.grad || '').match(/#[0-9a-f]{6}/gi) || [];
  const color = hex(h.color) || hex(g[0]) || '#6b3fa0';
  return {
    name: String(h.name).slice(0, 60),
    logo: isOurFile(h.logo_url) ? h.logo_url : null,
    color,
    color2: hex(g[1]) || null, // the gradient's second colour, if it has one
  };
}
// the same, found by the hostel's id
export async function hostelSender(id) {
  try {
    const { rows } = await query('select name, logo_url, color, grad from hostels where id = $1', [id]);
    return fromHostel(rows[0]);
  } catch {
    return undefined;
  }
}
let warned = false;
const noTable = (e) => {
  if (e.code === '42P01') {
    if (!warned) console.warn('[push] No push_subscriptions table yet (run the migrations), so phone alerts are off.');
    warned = true;
    return true;
  }
  return false;
};

// save this phone's alert address for its owner (the same address moves to whoever turns alerts on last)
export async function savePush(kind, ownerId, sub, userAgent, device = null) {
  const endpoint = String(sub?.endpoint || '');
  const p256dh = String(sub?.keys?.p256dh || '');
  const auth = String(sub?.keys?.auth || '');
  if (!/^https:\/\//.test(endpoint) || endpoint.length > 1000 || !p256dh || !auth || p256dh.length > 200 || auth.length > 100) return false;
  await query(
    `insert into push_subscriptions (kind, owner_id, endpoint, p256dh, auth, user_agent, device_hash) values ($1, $2, $3, $4, $5, $6, $7)
     on conflict (endpoint) do update set kind = excluded.kind, owner_id = excluded.owner_id, p256dh = excluded.p256dh,
       auth = excluded.auth, user_agent = excluded.user_agent, device_hash = excluded.device_hash`,
    [kind, ownerId, endpoint, p256dh, auth, String(userAgent || '').slice(0, 300), device],
  );
  return true;
}

// stop alerts on this phone
export async function dropPush(endpoint) {
  await query('delete from push_subscriptions where endpoint = $1', [String(endpoint || '')]).catch((e) => noTable(e) || Promise.reject(e));
}

// stop alerts on every phone of this owner (their account was deleted)
export async function dropPushOf(kind, ownerId) {
  await query('delete from push_subscriptions where kind = $1 and owner_id = $2', [kind, ownerId]).catch((e) => noTable(e) || Promise.reject(e));
}

// is alerts on for this phone, for this owner? (also notes which device the address is on)
export async function hasPush(kind, ownerId, endpoint, device = null) {
  try {
    const { rows } = await query('select id, device_hash from push_subscriptions where kind = $1 and owner_id = $2 and endpoint = $3', [kind, ownerId, String(endpoint || '')]);
    if (rows[0] && device && rows[0].device_hash !== device) await query('update push_subscriptions set device_hash = $2 where id = $1', [rows[0].id, device]);
    return rows.length > 0;
  } catch (e) {
    if (noTable(e)) return false;
    throw e;
  }
}

// Send one alert to every phone of this owner: { title, body, url, tag, from }. With from (fromHostel), the title
// is "Hostel name · AGENTX" and the hostel's logo or name card is the picture. Phones whose address is gone (404 or 410)
// are removed. Never throws: an alert that can't go out must not break what caused it. Returns how many went out.
export async function sendPush(kind, ownerId, msg) {
  if (!pushOn || !ownerId) return 0;
  let subs;
  try {
    ({ rows: subs } = await query('select id, endpoint, p256dh, auth from push_subscriptions where kind = $1 and owner_id = $2', [kind, ownerId]));
  } catch (e) {
    if (!noTable(e)) console.error('[push]', e.message);
    return 0;
  }
  const from = msg.from?.name ? msg.from : null;
  const payload = JSON.stringify({
    title: (from ? from.name + ' · AGENTX' : String(msg.title || 'AGENTX')).slice(0, 80),
    body: String(msg.body || '').slice(0, 240),
    url: msg.url || '/',
    tag: msg.tag || undefined,
    from: from || undefined,
    as: kind, // the worker uses it to open the staff or Partners pages where they live (their own address, or /staff and /partners)
  });
  let sent = 0;
  for (const s of subs) {
    try {
      await sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 60 * 60 * 24, timeout: 10000 });
      sent++;
      query('update push_subscriptions set last_ok_at = now() where id = $1', [s.id]).catch(() => {});
    } catch (e) {
      if (e.statusCode === 404 || e.statusCode === 410) await query('delete from push_subscriptions where id = $1', [s.id]).catch(() => {});
      else console.error(`[push] Not sent (${e.statusCode || e.message})`);
    }
  }
  return sent;
}

// the same, found by phone number: their AGENTX account and, for hostel students, their student sign-in.
// For events that are already texted to a number, so the person also gets the alert on their phone.
export async function pushToPhone(phone, msg, { students = true } = {}) {
  if (!pushOn || !phone) return 0;
  try {
    const { rows: u } = await query('select id from users where phone = $1 or lower(email) = $1', [phone]);
    const { rows: s } = students ? await query('select id from hostel_students where phone = $1 and left_at is null', [phone]) : { rows: [] };
    let n = 0;
    for (const x of u) n += await sendPush('user', x.id, msg);
    for (const x of s) n += await sendPush('student', x.id, msg);
    return n;
  } catch (e) {
    console.error('[push]', e.message);
    return 0;
  }
}

// every manager and porter of a hostel (their AGENTX accounts), from the hostel (its name and logo)
export async function pushHostelStaff(hostelId, msg) {
  if (!pushOn || !hostelId) return 0;
  try {
    const { rows } = await query('select user_id from hostel_staff where hostel_id = $1', [hostelId]);
    if (!rows.length) return 0;
    msg = { ...msg, from: msg.from || (await hostelSender(hostelId)) };
    let n = 0;
    for (const r of rows) n += await sendPush('user', r.user_id, msg);
    return n;
  } catch (e) {
    console.error('[push]', e.message);
    return 0;
  }
}

// every active staff member who is not Away (a new report: everyone on the team can check reports)
export async function pushAllStaff(msg) {
  if (!pushOn) return 0;
  try {
    const { rows } = await query('select id from staff where active and deleted_at is null and not away');
    let n = 0;
    for (const r of rows) n += await sendPush('staff', r.id, msg);
    return n;
  } catch (e) {
    console.error('[push]', e.message);
    return 0;
  }
}

// staff who can take help chats and are not Away (a new chat is waiting and nobody has the staff site open)
export async function pushChatStaff(msg) {
  if (!pushOn) return 0;
  try {
    const { rows } = await query("select id from staff where active and deleted_at is null and not away and (chat_access or role = 'manager')");
    let n = 0;
    for (const r of rows) n += await sendPush('staff', r.id, msg);
    return n;
  } catch (e) {
    console.error('[push]', e.message);
    return 0;
  }
}

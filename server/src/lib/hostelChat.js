import crypto from 'node:crypto';
import { query } from '../db.js';
import { hash, readCookie } from './session.js';

// Guest chats between students and hostels (no student account).
// A guest is a phone or browser: a private key in a cookie, its hash in hostel_guests. Clearing the browser starts afresh.

const COOKIE = 'agx_hg';
const DAYS = 365;
const isProd = process.env.NODE_ENV === 'production';

// limits that keep chat fair without an account
export const LIMITS = { chatsPerDay: 5, msgsPerHour: 30, callsPerHour: 3, newPerIpDay: 10 };

// the guest this request comes from, or null
export async function currentGuest(req) {
  const token = readCookie(req, COOKIE);
  if (!token) return null;
  const { rows } = await query('select id from hostel_guests where token_hash = $1', [hash(token)]);
  return rows[0] || null;
}

// the guest, made now if this phone or browser has none yet
export async function ensureGuest(req, res) {
  const have = await currentGuest(req);
  if (have) return have;
  const token = crypto.randomBytes(24).toString('base64url');
  const { rows } = await query('insert into hostel_guests (token_hash) values ($1) returning id', [hash(token)]);
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: isProd, maxAge: DAYS * 864e5, path: '/' });
  return rows[0];
}

// the people at a hostel who see students' chats: the manager (to read and block), and porters with Messages and calls on
export async function chatStaffIds(hostelId) {
  const { rows } = await query("select user_id from hostel_staff where hostel_id = $1 and (role = 'manager' or can_chat)", [hostelId]);
  return rows.map((r) => String(r.user_id));
}

// the people who answer students (reply, get calls and alerts): porters with Messages and calls on;
// while the hostel has none, the manager
export async function answerIds(hostelId) {
  const { rows } = await query(
    `select user_id, role from hostel_staff where hostel_id = $1 and (role = 'manager' or (role = 'porter' and can_chat and joined_at is not null))`,
    [hostelId],
  );
  const porters = rows.filter((r) => r.role === 'porter');
  return (porters.length ? porters : rows).map((r) => String(r.user_id));
}

// a guest chat with its hostel's name
export async function guestChat(chatId) {
  const { rows } = await query('select c.*, h.name as hostel_name, h.slug from hostel_chats c join hostels h on h.id = c.hostel_id where c.id = $1', [chatId]);
  return rows[0] || null;
}

// phone numbers and long account numbers are hidden: nobody needs them to chat, and they are how most scams start
export const maskText = (t) => String(t).replace(/\+?\d[\d\s-]{7,}\d/g, (m) => (m.replace(/\D/g, '').length >= 9 ? '••• (number hidden)' : m));

// the columns a message is sent with
export const HMSG = 'id, chat_id, from_guest, staff_id, kind, body, call_secs, created_at, read_at, edited_at, deleted_at';

// put a line in a guest chat (a message or a call line); returns it
export async function addLine(chatId, { fromGuest, staffId = null, kind = 'text', body = '', secs = null }) {
  const { rows } = await query(
    `insert into hostel_chat_msgs (chat_id, from_guest, staff_id, kind, body, call_secs) values ($1, $2, $3, $4, $5, $6) returning ${HMSG}`,
    [chatId, fromGuest, staffId, kind, body, secs],
  );
  await query('update hostel_chats set last_at = now() where id = $1', [chatId]);
  return rows[0];
}

// calls a guest made to this chat in the last hour (missed ones too)
export async function callsLastHour(chatId) {
  const { rows } = await query("select count(*)::int as n from hostel_chat_msgs where chat_id = $1 and kind = 'call' and created_at > now() - interval '1 hour'", [chatId]);
  return rows[0].n;
}

// every day: chats with no new line for 90 days go, and guests left with no chat
export async function dropOldGuestChats() {
  const { rowCount } = await query("delete from hostel_chats where last_at < now() - interval '90 days'");
  await query("delete from hostel_guests g where g.created_at < now() - interval '90 days' and not exists (select 1 from hostel_chats c where c.guest_id = g.id)");
  return rowCount;
}

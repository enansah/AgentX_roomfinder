import { Router } from 'express';
import { query } from '../db.js';
import { requireUser } from '../lib/session.js';
import { HMSG, LIMITS, addLine, chatStaffIds, currentGuest, ensureGuest, maskText } from '../lib/hostelChat.js';
import { emitGuest, emitTo, isGuestOnline, isOnline, sayHostelLine } from '../lib/realtime.js';
import { sendPush } from '../lib/push.js';

// Chat between students and hostels with no student account (lib/hostelChat.js).
// /g/:slug: the student (a guest of this phone or browser). /h/:hid: the hostel's manager and porters allowed to answer.
const router = Router();

const clean = (t, n) => String(t || '').replace(/\s+/g, ' ').trim().slice(0, n);
const msgText = (req) => maskText(String(req.body?.text || '').trim().slice(0, 1000));
const BLOCKED = 'This hostel is not taking your messages or calls.';

// new chats from one internet address in a day (a guest who clears the browser is a new guest)
const ipNew = new Map(); // ip -> { day, n }
const ipOk = (ip) => {
  const day = new Date().toDateString();
  const r = ipNew.get(ip);
  if (!r || r.day !== day) return ipNew.set(ip, { day, n: 1 }), true;
  return r.n++ < LIMITS.newPerIpDay;
};

// ---------- the student (guest) ----------

// the hostel from the address, if it takes chats (on AGENTX and approved by its owner)
async function hostelOf(req, res) {
  const { rows } = await query('select id, name, slug, logo_url, pending from hostels where slug = $1', [String(req.params.slug || '').toLowerCase()]);
  const h = rows[0];
  if (!h) return res.status(404).json({ error: 'This hostel page does not exist.' }), null;
  if (h.pending) return res.status(409).json({ error: 'This hostel is waiting for the owner to approve it.' }), null;
  return h;
}
// this guest's chat with the hostel, or null
async function myChat(req, h) {
  const g = await currentGuest(req);
  if (!g) return null;
  const { rows } = await query('select * from hostel_chats where hostel_id = $1 and guest_id = $2', [h.id, g.id]);
  return rows[0] || null;
}
const chatOut = (c, h) => c && { id: String(c.id), name: c.name, blocked: !!c.blocked_at, hostel: h.name };

// GET /api/hostel-chat/g/:slug: my chat with this hostel and its messages (none yet: chat is null)
router.get('/g/:slug', async (req, res) => {
  const h = await hostelOf(req, res);
  if (!h) return;
  const c = await myChat(req, h);
  const { rows: staff } = await query("select 1 from hostel_staff where hostel_id = $1 and (role = 'manager' or can_chat) limit 1", [h.id]);
  const hostel = { name: h.name, logo: h.logo_url || null, online: (await chatStaffIds(h.id)).some(isOnline), takes: staff.length > 0 };
  if (!c) return res.json({ chat: null, hostel, messages: [] });
  // opening it marks the hostel's replies as read
  const { rows: read } = await query('update hostel_chat_msgs set read_at = now() where chat_id = $1 and not from_guest and read_at is null returning id', [c.id]);
  if (read.length) for (const uid of await chatStaffIds(h.id)) emitTo(uid, 'hticks', { chatId: String(c.id), ids: read.map((m) => String(m.id)) });
  const { rows } = await query(`select ${HMSG} from hostel_chat_msgs where chat_id = $1 order by id desc limit 200`, [c.id]);
  res.json({ chat: chatOut(c, h), hostel, messages: rows.reverse() });
});

// POST /api/hostel-chat/g/:slug/start { name }: start my chat with this hostel (asks only what to call me)
router.post('/g/:slug/start', async (req, res) => {
  const h = await hostelOf(req, res);
  if (!h) return;
  const name = clean(req.body?.name, 40);
  if (!name) return res.status(400).json({ error: 'Type what the hostel should call you.' });
  const have = await myChat(req, h);
  if (have) {
    if (have.name !== name) await query('update hostel_chats set name = $2 where id = $1', [have.id, name]);
    return res.json({ chat: chatOut({ ...have, name }, h) });
  }
  const g = await currentGuest(req);
  if (g) {
    const { rows } = await query("select count(*)::int as n from hostel_chats where guest_id = $1 and created_at > now() - interval '1 day'", [g.id]);
    if (rows[0].n >= LIMITS.chatsPerDay) return res.status(429).json({ error: 'You started chats with a few hostels today. Try again tomorrow.' });
  }
  if (!ipOk(req.ip)) return res.status(429).json({ error: 'Too many new chats from this network today. Try again tomorrow.' });
  const guest = await ensureGuest(req, res);
  const { rows } = await query(
    `insert into hostel_chats (hostel_id, guest_id, name) values ($1, $2, $3)
     on conflict (hostel_id, guest_id) do update set name = excluded.name returning *`,
    [h.id, guest.id, name],
  );
  res.status(201).json({ chat: chatOut(rows[0], h) });
});

// POST /api/hostel-chat/g/:slug/messages { text }: send the hostel a message
router.post('/g/:slug/messages', async (req, res) => {
  const h = await hostelOf(req, res);
  if (!h) return;
  const c = await myChat(req, h);
  if (!c) return res.status(400).json({ error: 'Start the chat first.' });
  if (c.blocked_at) return res.status(403).json({ error: BLOCKED });
  const text = msgText(req);
  if (!text) return res.status(400).json({ error: 'Type a message first.' });
  const { rows: n } = await query(
    `select count(*)::int as n from hostel_chat_msgs m join hostel_chats c on c.id = m.chat_id
      where c.guest_id = $1 and m.from_guest and m.kind = 'text' and m.created_at > now() - interval '1 hour'`,
    [c.guest_id],
  );
  if (n[0].n >= LIMITS.msgsPerHour) return res.status(429).json({ error: 'You sent a lot of messages this hour. Wait a little, then try again.' });
  const msg = await addLine(c.id, { fromGuest: true, body: text });
  await sayHostelLine(c, msg);
  // chat staff not in AGENTX now: a phone alert
  for (const uid of await chatStaffIds(h.id))
    if (!isOnline(uid)) sendPush('user', uid, { title: c.name + ' · ' + h.name, body: text.slice(0, 140), url: '/hostel/messages/' + c.id, tag: 'hchat-' + c.id });
  res.status(201).json({ message: msg });
});

// POST /api/hostel-chat/g/:slug/read: the chat is open and the hostel replied
router.post('/g/:slug/read', async (req, res) => {
  const h = await hostelOf(req, res);
  if (!h) return;
  const c = await myChat(req, h);
  if (!c) return res.json({ ok: true });
  const { rows } = await query('update hostel_chat_msgs set read_at = now() where chat_id = $1 and not from_guest and read_at is null returning id', [c.id]);
  if (rows.length) for (const uid of await chatStaffIds(h.id)) emitTo(uid, 'hticks', { chatId: String(c.id), ids: rows.map((m) => String(m.id)) });
  res.json({ ok: true });
});

// ---------- the hostel ----------

// people who answer this hostel's chats get past this (the manager, and porters allowed); req.hostel is set
async function chatStaff(req, res, next) {
  const { rows } = await query(
    "select s.role, s.can_chat, h.name, h.slug from hostel_staff s join hostels h on h.id = s.hostel_id where s.hostel_id = $1 and s.user_id = $2",
    [req.params.hid, req.user.id],
  );
  const r = rows[0];
  if (!r) return res.status(404).json({ error: 'Hostel not found' });
  if (r.role !== 'manager' && !r.can_chat) return res.status(403).json({ error: 'Your manager has turned off messages and calls for you' });
  req.hostel = { id: String(req.params.hid), name: r.name, slug: r.slug };
  next();
}
const staff = [requireUser(), (req, res, next) => (/^\d+$/.test(req.params.hid) ? next() : res.status(404).json({ error: 'Hostel not found' })), chatStaff];
// one chat of this hostel, or a 404
async function oneChat(req, res) {
  const { rows } = /^\d+$/.test(req.params.cid) ? await query('select * from hostel_chats where id = $1 and hostel_id = $2', [req.params.cid, req.hostel.id]) : { rows: [] };
  if (!rows.length) res.status(404).json({ error: 'This chat is not on AGENTX.' });
  return rows[0];
}
// read the student's messages: their page shows two blue ticks
async function markRead(c) {
  const { rows } = await query('update hostel_chat_msgs set read_at = now() where chat_id = $1 and from_guest and read_at is null returning id', [c.id]);
  if (rows.length) {
    emitGuest(c.guest_id, 'ticks', { chatId: String(c.id), ids: rows.map((m) => String(m.id)) });
    for (const uid of await chatStaffIds(c.hostel_id)) emitTo(uid, 'hread', { chatId: String(c.id) });
  }
}

// GET /api/hostel-chat/h/:hid/chats: the hostel's chats with students, newest first
router.get('/h/:hid/chats', ...staff, async (req, res) => {
  const { rows } = await query(
    `select c.id, c.name, c.last_at, c.blocked_at, c.guest_id, lm.body as last_body, lm.kind as last_kind, lm.call_secs as last_secs, (not lm.from_guest) as last_mine,
            (select count(*)::int from hostel_chat_msgs m where m.chat_id = c.id and m.from_guest and m.read_at is null) as unread
       from hostel_chats c
       join lateral (select body, kind, call_secs, from_guest from hostel_chat_msgs m where m.chat_id = c.id order by m.id desc limit 1) lm on true
      where c.hostel_id = $1 order by c.last_at desc limit 100`,
    [req.hostel.id],
  );
  res.json({ chats: rows.map(({ guest_id, ...c }) => ({ ...c, id: String(c.id), online: isGuestOnline(guest_id) })) });
});

// GET /api/hostel-chat/h/:hid/unread: how many students' messages nobody at the hostel has read
router.get('/h/:hid/unread', ...staff, async (req, res) => {
  const { rows } = await query(
    'select count(*)::int as n from hostel_chat_msgs m join hostel_chats c on c.id = m.chat_id where c.hostel_id = $1 and m.from_guest and m.read_at is null',
    [req.hostel.id],
  );
  res.json({ unread: rows[0].n });
});

// GET /api/hostel-chat/h/:hid/chats/:cid: one chat and its messages; the student's messages become read
router.get('/h/:hid/chats/:cid', ...staff, async (req, res) => {
  const c = await oneChat(req, res);
  if (!c) return;
  await markRead(c);
  const { rows } = await query(`select ${HMSG} from hostel_chat_msgs where chat_id = $1 order by id desc limit 200`, [c.id]);
  res.json({ chat: { id: String(c.id), name: c.name, blocked: !!c.blocked_at, online: isGuestOnline(c.guest_id), hostel: req.hostel.name }, messages: rows.reverse() });
});

// POST /api/hostel-chat/h/:hid/chats/:cid/messages { text }: reply to a student
router.post('/h/:hid/chats/:cid/messages', ...staff, async (req, res) => {
  const c = await oneChat(req, res);
  if (!c) return;
  if (c.blocked_at) return res.status(400).json({ error: 'You blocked this student. Unblock them to reply.' });
  const text = msgText(req);
  if (!text) return res.status(400).json({ error: 'Type a message first.' });
  const msg = await addLine(c.id, { fromGuest: false, staffId: req.user.id, body: text });
  await sayHostelLine(c, msg);
  // the student isn't on the chat page now: a phone alert, if they turned alerts on
  if (!isGuestOnline(c.guest_id)) sendPush('guest', c.guest_id, { title: req.hostel.name, body: text.slice(0, 140), url: '/h/' + req.hostel.slug + '?chat=1', tag: 'hchat-' + c.id });
  res.status(201).json({ message: msg });
});

// POST /api/hostel-chat/h/:hid/chats/:cid/read: the chat is open and the student wrote
router.post('/h/:hid/chats/:cid/read', ...staff, async (req, res) => {
  const c = await oneChat(req, res);
  if (c) await markRead(c), res.json({ ok: true });
});

// PUT and DELETE /api/hostel-chat/h/:hid/chats/:cid/block: block the student (no more messages or calls) or unblock
const setBlock = (on) => async (req, res) => {
  const c = await oneChat(req, res);
  if (!c) return;
  await query('update hostel_chats set blocked_at = ' + (on ? 'now()' : 'null') + ' where id = $1', [c.id]);
  emitGuest(c.guest_id, 'blocked', { chatId: String(c.id), on });
  res.json({ blocked: on });
};
router.put('/h/:hid/chats/:cid/block', ...staff, setBlock(true));
router.delete('/h/:hid/chats/:cid/block', ...staff, setBlock(false));

export default router;

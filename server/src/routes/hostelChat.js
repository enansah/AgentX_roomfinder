import { Router } from 'express';
import { query } from '../db.js';
import { NEED_HOSTELS, onSide, requireUser } from '../lib/session.js';
import { HMSG, LIMITS, addLine, answerIds, chatStaffIds, currentGuest, ensureGuest, maskText } from '../lib/hostelChat.js';
import { DELETED, EDIT_MINS } from '../lib/msgEdit.js';
import { emitGuest, emitHostel, isGuestOnline, isHostelOnline, sayHostelLine } from '../lib/realtime.js';
import { sendPush } from '../lib/push.js';

// Chat between students and hostels with no student account (lib/hostelChat.js).
// /g/:slug: the student (a guest of this phone or browser). /h/:hid: the hostel's manager and porters allowed to answer.
const router = Router();

const clean = (t, n) => String(t || '').replace(/\s+/g, ' ').trim().slice(0, n);
const msgText = (req) => maskText(String(req.body?.text || '').trim().slice(0, 1000));
const BLOCKED = 'This hostel is not taking your messages or calls.';

// edit (text) or delete (text null) one of my own messages in chat c; mine: SQL true only for the sender's own
// (values from $3 on, in args). Sends the change live to both sides and answers with the message.
async function changeLine(req, res, c, mine, args, text) {
  const id = String(req.params.mid || '');
  const { rows } = /^\d+$/.test(id)
    ? await query(`select id, kind, created_at, deleted_at from hostel_chat_msgs where id = $1 and chat_id = $2 and ${mine}`, [id, c.id, ...args])
    : { rows: [] };
  const m = rows[0];
  if (!m || m.kind !== 'text') return res.status(404).json({ error: 'You can only change your own messages.' });
  if (m.deleted_at) return res.status(400).json({ error: 'This message was already deleted.' });
  if (text != null && Date.now() - new Date(m.created_at) > EDIT_MINS * 60e3)
    return res.status(400).json({ error: `You can edit a message for ${EDIT_MINS} minutes after sending it.` });
  const { rows: out } = await query(
    text != null
      ? `update hostel_chat_msgs set body = $2, edited_at = now() where id = $1 returning ${HMSG}`
      : `update hostel_chat_msgs set body = '', deleted_at = now() where id = $1 returning ${HMSG}`,
    text != null ? [m.id, text] : [m.id],
  );
  await sayHostelLine(c, out[0], 'mchange');
  res.json({ message: out[0] });
}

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
  const answer = await answerIds(h.id);
  const hostel = { name: h.name, logo: h.logo_url || null, online: answer.some(isHostelOnline), takes: answer.length > 0 };
  if (!c) return res.json({ chat: null, hostel, messages: [] });
  // opening it marks the hostel's replies as read
  const { rows: read } = await query('update hostel_chat_msgs set read_at = now() where chat_id = $1 and not from_guest and read_at is null returning id', [c.id]);
  if (read.length) for (const uid of await chatStaffIds(h.id)) emitHostel(uid, 'hticks', { chatId: String(c.id), ids: read.map((m) => String(m.id)) });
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
  for (const uid of await answerIds(h.id))
    if (!isHostelOnline(uid)) sendPush('user', uid, { title: c.name + ' · ' + h.name, body: text.slice(0, 140), url: '/hostel/messages/' + c.id, tag: 'hchat-' + c.id });
  res.status(201).json({ message: msg });
});

// PATCH and DELETE /api/hostel-chat/g/:slug/messages/:mid: the student edits or deletes their own message
const guestChange = (del) => async (req, res) => {
  const h = await hostelOf(req, res);
  if (!h) return;
  const c = await myChat(req, h);
  if (!c) return res.status(404).json({ error: 'You can only change your own messages.' });
  if (c.blocked_at) return res.status(403).json({ error: BLOCKED });
  const text = del ? null : msgText(req);
  if (!del && !text) return res.status(400).json({ error: 'Type a message first.' });
  await changeLine(req, res, c, 'from_guest', [], text);
};
router.patch('/g/:slug/messages/:mid', guestChange(false));
router.delete('/g/:slug/messages/:mid', guestChange(true));

// POST /api/hostel-chat/g/:slug/read: the chat is open and the hostel replied
router.post('/g/:slug/read', async (req, res) => {
  const h = await hostelOf(req, res);
  if (!h) return;
  const c = await myChat(req, h);
  if (!c) return res.json({ ok: true });
  const { rows } = await query('update hostel_chat_msgs set read_at = now() where chat_id = $1 and not from_guest and read_at is null returning id', [c.id]);
  if (rows.length) for (const uid of await chatStaffIds(h.id)) emitHostel(uid, 'hticks', { chatId: String(c.id), ids: rows.map((m) => String(m.id)) });
  res.json({ ok: true });
});

// ---------- the hostel ----------

// people who answer this hostel's chats get past this (the manager, and porters allowed); req.hostel is set
async function chatStaff(req, res, next) {
  if (!onSide(req.user, 'hostels')) return res.status(403).json(NEED_HOSTELS);
  const { rows } = await query(
    "select s.role, s.can_chat, h.name, h.slug from hostel_staff s join hostels h on h.id = s.hostel_id where s.hostel_id = $1 and s.user_id = $2",
    [req.params.hid, req.user.id],
  );
  const r = rows[0];
  if (!r) return res.status(404).json({ error: 'Hostel not found' });
  if (r.role !== 'manager' && !r.can_chat) return res.status(403).json({ error: 'Your manager has turned off messages and calls for you' });
  // the manager reads and blocks; they reply only while no porter answers students
  req.hostel = { id: String(req.params.hid), name: r.name, slug: r.slug, canReply: (await answerIds(req.params.hid)).includes(String(req.user.id)) };
  next();
}
const staff = [requireUser(), (req, res, next) => (/^\d+$/.test(req.params.hid) ? next() : res.status(404).json({ error: 'Hostel not found' })), chatStaff];
// replying and changing replies: only people who answer students (the manager only reads while porters answer)
const READ_ONLY = 'Your porters answer students. You can read chats and block a student.';
const answers = (req, res, next) => (req.hostel.canReply ? next() : res.status(403).json({ error: READ_ONLY, code: 'read_only' }));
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
    for (const uid of await chatStaffIds(c.hostel_id)) emitHostel(uid, 'hread', { chatId: String(c.id) });
  }
}

// GET /api/hostel-chat/h/:hid/chats: the hostel's chats with students, newest first
router.get('/h/:hid/chats', ...staff, async (req, res) => {
  const { rows } = await query(
    `select c.id, c.name, c.last_at, c.blocked_at, c.guest_id, lm.body as last_body, lm.kind as last_kind, lm.call_secs as last_secs,
            (not lm.from_guest and lm.staff_id = $2) as last_mine, case when not lm.from_guest then split_part(lu.name, ' ', 1) end as last_by,
            (select count(*)::int from hostel_chat_msgs m where m.chat_id = c.id and m.from_guest and m.read_at is null) as unread
       from hostel_chats c
       join lateral (select case when m.deleted_at is not null then '${DELETED}' else m.body end as body, kind, call_secs, from_guest, staff_id from hostel_chat_msgs m where m.chat_id = c.id order by m.id desc limit 1) lm on true
       left join users lu on lu.id = lm.staff_id
      where c.hostel_id = $1 order by c.last_at desc limit 100`,
    [req.hostel.id, req.user.id],
  );
  res.json({ canReply: req.hostel.canReply, chats: rows.map(({ guest_id, ...c }) => ({ ...c, id: String(c.id), online: isGuestOnline(guest_id) })) });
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
  if (req.hostel.canReply) await markRead(c); // the manager reading doesn't show the student blue ticks
  const { rows } = await query(`select ${HMSG} from hostel_chat_msgs where chat_id = $1 order by id desc limit 200`, [c.id]);
  // who replied: the hostel's staff now, and anyone who replied in this chat and has since left
  const { rows: who } = await query(
    `select u.id, u.name, s.role from users u left join hostel_staff s on s.user_id = u.id and s.hostel_id = $1
      where u.id in (select user_id from hostel_staff where hostel_id = $1 union select staff_id from hostel_chat_msgs where chat_id = $2 and staff_id is not null)`,
    [req.hostel.id, c.id],
  );
  const staffNames = Object.fromEntries(who.map((u) => [String(u.id), { name: u.name, role: u.role || 'left' }]));
  res.json({
    chat: { id: String(c.id), name: c.name, blocked: !!c.blocked_at, online: isGuestOnline(c.guest_id), hostel: req.hostel.name, canReply: req.hostel.canReply, staff: staffNames },
    messages: rows.reverse(),
  });
});

// PATCH and DELETE /api/hostel-chat/h/:hid/chats/:cid/messages/:mid: hostel staff edit or delete their own reply
const staffChange = (del) => async (req, res) => {
  const c = await oneChat(req, res);
  if (!c) return;
  const text = del ? null : msgText(req);
  if (!del && !text) return res.status(400).json({ error: 'Type a message first.' });
  await changeLine(req, res, c, 'not from_guest and staff_id = $3', [req.user.id], text);
};
router.patch('/h/:hid/chats/:cid/messages/:mid', ...staff, answers, staffChange(false));
router.delete('/h/:hid/chats/:cid/messages/:mid', ...staff, answers, staffChange(true));

// POST /api/hostel-chat/h/:hid/chats/:cid/messages { text }: reply to a student
router.post('/h/:hid/chats/:cid/messages', ...staff, answers, async (req, res) => {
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
router.post('/h/:hid/chats/:cid/read', ...staff, answers, async (req, res) => {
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

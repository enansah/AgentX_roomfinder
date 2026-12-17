import { Router } from 'express';
import { query } from '../db.js';
import { requireUser } from '../lib/session.js';
import { chatFor, emitTo, isOnline, otherIn } from '../lib/realtime.js';
import { isPaused, READ_ONLY } from '../lib/plan.js';
import { sendPush } from '../lib/push.js';

// Chats between renters and landlords about a room (signed-in users only).
const router = Router();
router.use(requireUser());

const MSG = 'id, chat_id, sender_id, kind, body, call_secs, created_at, delivered_at, read_at';

// GET /api/chats: my chats, newest first, with the other person, the room, the last message and unread count
router.get('/', async (req, res) => {
  const me = req.user.id;
  const { rows } = await query(
    `select c.id, c.room_id, c.renter_id, c.landlord_id, c.last_at, r.type, r.area,
            o.id as other_id, o.name as other_name, o.last_seen,
            (c.landlord_id = $1) as about_my_room,
            lm.body as last_body, lm.kind as last_kind, lm.call_secs as last_secs, (lm.sender_id = $1) as last_mine,
            (select count(*)::int from messages m where m.chat_id = c.id and m.sender_id <> $1 and m.read_at is null) as unread
       from chats c
       join rooms r on r.id = c.room_id
       join users o on o.id = case when c.renter_id = $1 then c.landlord_id else c.renter_id end
       left join lateral (select body, kind, call_secs, sender_id from messages m where m.chat_id = c.id order by m.id desc limit 1) lm on true
      where (c.renter_id = $1 or c.landlord_id = $1) and lm.kind is not null
      order by c.last_at desc limit 100`,
    [me],
  );
  res.json({ chats: rows.map((c) => ({ ...c, online: isOnline(c.other_id) })) });
});

// POST /api/chats/start { roomId }: open (or reopen) my chat with this room's landlord
router.post('/start', async (req, res) => {
  const { rows } = await query("select id, landlord_id from rooms where id = $1 and removed_at is null and hidden_at is null", [req.body?.roomId]);
  if (!rows.length) return res.status(404).json({ error: 'This room is no longer on AGENTX.' });
  if (String(rows[0].landlord_id) === String(req.user.id)) return res.status(400).json({ error: 'This is your own room.' });
  const { rows: c } = await query(
    `insert into chats (room_id, renter_id, landlord_id) values ($1, $2, $3)
     on conflict (room_id, renter_id) do update set room_id = excluded.room_id returning id`,
    [rows[0].id, req.user.id, rows[0].landlord_id],
  );
  res.json({ id: String(c[0].id) });
});

// GET /api/chats/:id: the chat page (other person, room, messages); my unread messages become read
router.get('/:id', async (req, res) => {
  const me = req.user.id;
  const chat = await chatFor(req.params.id, me);
  if (!chat) return res.status(404).json({ error: 'This chat is not on AGENTX.' });
  const otherId = otherIn(chat, me);
  const { rows: o } = await query('select name, last_seen from users where id = $1', [otherId]);
  const { rows: cover } = await query(
    "select url from room_photos where room_id = $1 order by array_position(array['room','kitchen','washroom','compound'], kind), position limit 1",
    [chat.room_id],
  );
  const { rows: read } = await query(
    `update messages set read_at = now(), delivered_at = coalesce(delivered_at, now())
      where chat_id = $1 and sender_id <> $2 and read_at is null returning id`,
    [chat.id, me],
  );
  if (read.length) emitTo(otherId, 'ticks', { chatId: String(chat.id), ids: read.map((m) => String(m.id)), state: 'read' });
  // the landlord of the room, with an unpaid plan: can read but not reply or call
  const mine = String(chat.landlord_id) === String(me);
  const readOnly = mine && (await isPaused(me));
  const { rows: msgs } = await query(`select ${MSG} from messages where chat_id = $1 order by id desc limit 200`, [chat.id]);
  res.json({
    chat: {
      id: String(chat.id), room_id: chat.room_id, type: chat.type, area: chat.area, price: chat.price, cover: cover[0]?.url || null,
      mine,
      readOnly,
      other: { id: String(otherId), name: o[0]?.name || 'AGENTX user', online: isOnline(otherId), last_seen: o[0]?.last_seen || null },
    },
    messages: msgs.reverse(),
  });
});

// POST /api/chats/:id/messages { text }: send a message; it shows on the other person's pages at once
router.post('/:id/messages', async (req, res) => {
  const me = req.user.id;
  const chat = await chatFor(req.params.id, me);
  if (!chat) return res.status(404).json({ error: 'This chat is not on AGENTX.' });
  const text = String(req.body?.text || '').trim().slice(0, 2000);
  if (!text) return res.status(400).json({ error: 'Type a message first.' });
  // a landlord with an unpaid plan can't reply (renters' messages to them still arrive)
  if (String(chat.landlord_id) === String(me) && (await isPaused(me))) return res.status(403).json({ error: READ_ONLY, code: 'plan_paused' });
  const other = otherIn(chat, me);
  const { rows } = await query(
    `insert into messages (chat_id, sender_id, body, delivered_at) values ($1, $2, $3, case when $4 then now() end) returning ${MSG}`,
    [chat.id, me, text, isOnline(other)],
  );
  await query('update chats set last_at = now() where id = $1', [chat.id]);
  emitTo(other, 'msg', rows[0]);
  emitTo(me, 'msg', rows[0]);
  // not in the app now: a phone alert
  if (!isOnline(other)) sendPush('user', other, { title: req.user.name, body: text.slice(0, 140), url: '/chats/' + chat.id, tag: 'chat-' + chat.id });
  res.status(201).json({ message: rows[0] });
});

// POST /api/chats/:id/read: the chat is open and new messages came in
router.post('/:id/read', async (req, res) => {
  const me = req.user.id;
  const chat = await chatFor(req.params.id, me);
  if (!chat) return res.status(404).json({ error: 'This chat is not on AGENTX.' });
  const { rows } = await query('update messages set read_at = now() where chat_id = $1 and sender_id <> $2 and read_at is null returning id', [chat.id, me]);
  if (rows.length) emitTo(otherIn(chat, me), 'ticks', { chatId: String(chat.id), ids: rows.map((m) => String(m.id)), state: 'read' });
  res.json({ ok: true });
});

export default router;

import { Router } from 'express';
import { checkIds } from '../lib/ids.js';
import { query } from '../db.js';
import { requireUser } from '../lib/session.js';
import { chatFor, emitTo, hideTicks, isOnline, otherIn } from '../lib/realtime.js';
import { isPaused, pausedSince, planOf, READ_ONLY } from '../lib/plan.js';
import { sendPush } from '../lib/push.js';
import { VOICE_COLS, readVoice, sendVoice, storeVoice } from '../lib/voice.js';
import { EDIT_COLS, PREVIEW, changeMsg, newText } from '../lib/msgEdit.js';
import { maskText } from '../lib/hostelChat.js';
import { lastEmail, notifyCancel, notifyGet, notifyReply, notifySet } from '../lib/replyNotify.js';

// Chats between renters and landlords about a room (signed-in users only).
const router = checkIds(Router());
router.use(requireUser());

const MSG = `id, chat_id, sender_id, kind, body, call_secs, ${VOICE_COLS()}, created_at, delivered_at, read_at, ${EDIT_COLS('messages')}`;

// GET /api/chats: my chats, newest first, with the other person, the room, the last message and unread count
router.get('/', async (req, res) => {
  const me = req.user.id;
  const { rows } = await query(
    `select c.id, c.room_id, c.renter_id, c.landlord_id, c.last_at, r.type, r.area,
            o.id as other_id, o.name as other_name, o.last_seen, o.created_at as other_joined, o.plan_paid_until as other_paid,
            (c.landlord_id = $1) as about_my_room,
            lm.preview as last_body, lm.kind as last_kind, lm.call_secs as last_secs, (lm.sender_id = $1) as last_mine,
            (select count(*)::int from messages m where m.chat_id = c.id and m.sender_id <> $1 and m.read_at is null) as unread
       from chats c
       join rooms r on r.id = c.room_id
       join users o on o.id = case when c.renter_id = $1 then c.landlord_id else c.renter_id end
       left join lateral (select ${PREVIEW('m')} as preview, kind, call_secs, sender_id from messages m where m.chat_id = c.id order by m.id desc limit 1) lm on true
      where (c.renter_id = $1 or c.landlord_id = $1) and lm.kind is not null
      order by c.last_at desc limit 100`,
    [me],
  );
  // a landlord with an unpaid plan shows offline
  res.json({
    chats: rows.map(({ other_joined, other_paid, ...c }) => ({
      ...c,
      online: isOnline(c.other_id) && (c.about_my_room || planOf(other_joined, other_paid).state !== 'paused'),
    })),
  });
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
  // the landlord of the room, with an unpaid plan: can read (the renter isn't told) but not reply or call
  const mine = String(chat.landlord_id) === String(me);
  const since = await pausedSince(chat.landlord_id);
  const readOnly = mine && !!since;
  if (read.length && !readOnly) emitTo(otherId, 'ticks', { chatId: String(chat.id), ids: read.map((m) => String(m.id)), state: 'read' });
  const { rows: msgs } = await query(`select ${MSG} from messages where chat_id = $1 order by id desc limit 200`, [chat.id]);
  res.json({
    chat: {
      id: String(chat.id), room_id: chat.room_id, type: chat.type, area: chat.area, price: chat.price, cover: cover[0]?.url || null,
      mine,
      readOnly,
      other: { id: String(otherId), name: o[0]?.name || 'AGENTX user', online: isOnline(otherId) && (mine || !since), last_seen: o[0]?.last_seen || null },
    },
    messages: msgs.reverse().map((m) => (mine ? m : hideTicks(m, since))),
  });
});

// the chat I may write in: the chat, or null with the reply sent
async function writable(req, res) {
  const me = req.user.id;
  const chat = await chatFor(req.params.id, me);
  if (!chat) return res.status(404).json({ error: 'This chat is not on AGENTX.' }), null;
  // a landlord with an unpaid plan can't reply (renters' messages to them still arrive)
  if (String(chat.landlord_id) === String(me) && (await isPaused(me))) return res.status(403).json({ error: READ_ONLY, code: 'plan_paused' }), null;
  return chat;
}

// put a message in the chat; it shows on the other person's pages at once (voice: { id, secs } of a voice note)
async function post(req, res, chat, text, voice) {
  const me = req.user.id;
  const other = otherIn(chat, me);
  const { rows } = await query(
    `insert into messages (chat_id, sender_id, kind, body, voice_id, voice_secs, delivered_at)
     values ($1, $2, $3, $4, $5, $6, case when $7 then now() end) returning ${MSG}`,
    [chat.id, me, voice ? 'voice' : 'text', text, voice?.id || null, voice?.secs || null, isOnline(other)],
  );
  await query('update chats set last_at = now() where id = $1', [chat.id]);
  // a renter writing to a landlord with an unpaid plan sees one tick, as when the landlord is offline
  const seen = String(chat.renter_id) === String(me) ? hideTicks(rows[0], await pausedSince(chat.landlord_id)) : rows[0];
  emitTo(other, 'msg', rows[0]);
  emitTo(me, 'msg', seen);
  // not in the app now: a phone alert
  if (!isOnline(other)) sendPush('user', other, { title: req.user.name, body: voice ? '🎤 Voice note' : text.slice(0, 140), url: '/chats/' + chat.id, tag: 'chat-' + chat.id });
  // they asked to be emailed when this person replies (once)
  notifyReply('chat', chat.id, { col: 'user_id', id: other }, { on: isOnline(other), from: req.user.name, text, voice, path: '/chats/' + chat.id });
  res.status(201).json({ message: seen });
}

// POST /api/chats/:id/messages { text }: send a message
router.post('/:id/messages', async (req, res) => {
  // phone and account numbers are hidden, as in hostel chats: renters keep to AGENTX, where scams can be stopped
  const text = maskText(String(req.body?.text || '').trim().slice(0, 2000));
  if (!text) return res.status(400).json({ error: 'Type a message first.' });
  const chat = await writable(req, res);
  if (chat) await post(req, res, chat, text);
});

// POST /api/chats/:id/voice?secs=12: send a voice note (the recording is the body)
router.post('/:id/voice', readVoice, async (req, res) => {
  const chat = await writable(req, res);
  if (!chat) return;
  const voice = await storeVoice(req, res);
  if (voice) await post(req, res, chat, '', voice);
});

// GET /api/chats/:id/voice/:mid: play a voice note in my chat
router.get('/:id/voice/:mid', async (req, res) => {
  const chat = await chatFor(req.params.id, req.user.id);
  const { rows } = chat && /^\d+$/.test(req.params.mid)
    ? await query("select voice_id from messages where id = $1 and chat_id = $2 and kind = 'voice'", [req.params.mid, chat.id])
    : { rows: [] };
  if (!rows.length) return res.status(404).json({ error: 'Voice note not found.' });
  await sendVoice(res, rows[0].voice_id);
});

// edit or delete my own message (only the sender); both people's pages update at once
async function change(req, res, text) {
  const chat = await chatFor(req.params.id, req.user.id);
  if (!chat) return res.status(404).json({ error: 'This chat is not on AGENTX.' });
  const kinds = text == null ? "('text', 'voice')" : "('text')";
  if (!(await changeMsg(res, 'messages', req.params.mid, `t.chat_id = $2 and t.sender_id = $3 and t.kind in ${kinds}`, [chat.id, req.user.id], text))) return;
  const { rows } = await query(`select ${MSG} from messages where id = $1`, [req.params.mid]);
  const seen = String(chat.renter_id) === String(req.user.id) ? hideTicks(rows[0], await pausedSince(chat.landlord_id)) : rows[0];
  emitTo(otherIn(chat, req.user.id), 'msg:edit', rows[0]);
  emitTo(req.user.id, 'msg:edit', seen);
  res.json({ message: seen });
}
// PATCH /api/chats/:id/messages/:mid { text }: change my words (within 15 minutes)
router.patch('/:id/messages/:mid', async (req, res) => {
  const text = newText(req, res);
  if (text) await change(req, res, maskText(text)); // an edit can't slip a number in either
});
// DELETE /api/chats/:id/messages/:mid: delete my message for everyone
router.delete('/:id/messages/:mid', (req, res) => change(req, res, null));

// "Notify me when they reply" (lib/replyNotify.js): for the renter waiting on a landlord
const renterChat = async (req, res) => {
  const chat = await chatFor(req.params.id, req.user.id);
  if (!chat) return res.status(404).json({ error: 'This chat is not on AGENTX.' }), null;
  if (String(chat.renter_id) !== String(req.user.id)) return res.status(403).json({ error: 'Only the person asking about the room can set this.' }), null;
  return chat;
};
const meWho = (req) => ({ col: 'user_id', id: req.user.id });
// GET /api/chats/:id/notify: { can, on, email }
router.get('/:id/notify', async (req, res) => {
  const chat = await renterChat(req, res);
  if (chat) res.json({ can: true, email: await lastEmail(meWho(req)), ...(await notifyGet('chat', chat.id, meWho(req))) });
});
// POST /api/chats/:id/notify { email }: email me once when the landlord replies
router.post('/:id/notify', async (req, res) => {
  const chat = await renterChat(req, res);
  if (!chat) return;
  const r = await notifySet('chat', chat.id, meWho(req), req.body?.email);
  if (r.error) return res.status(400).json(r);
  res.json({ can: true, ...(await notifyGet('chat', chat.id, meWho(req))) });
});
// DELETE /api/chats/:id/notify: stop it
router.delete('/:id/notify', async (req, res) => {
  const chat = await renterChat(req, res);
  if (!chat) return;
  await notifyCancel('chat', chat.id, meWho(req));
  res.json({ can: true, on: false });
});

// POST /api/chats/:id/read: the chat is open and new messages came in
router.post('/:id/read', async (req, res) => {
  const me = req.user.id;
  const chat = await chatFor(req.params.id, me);
  if (!chat) return res.status(404).json({ error: 'This chat is not on AGENTX.' });
  const { rows } = await query('update messages set read_at = now() where chat_id = $1 and sender_id <> $2 and read_at is null returning id', [chat.id, me]);
  const hidden = String(chat.landlord_id) === String(me) && (await isPaused(me)); // unpaid plan: the renter isn't told
  if (rows.length && !hidden) emitTo(otherIn(chat, me), 'ticks', { chatId: String(chat.id), ids: rows.map((m) => String(m.id)), state: 'read' });
  res.json({ ok: true });
});

export default router;

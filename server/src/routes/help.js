import { Router } from 'express';
import { query } from '../db.js';
import { currentUser } from '../lib/session.js';
import { currentStudent } from '../lib/studentSession.js';
import { assignChat, firstName, systemLine, teamOn, toPerson, toStaff, toTeam } from '../lib/helpLive.js';
import { pushChatStaff } from '../lib/push.js';
import { VOICE_COLS, readVoice, sendVoice, storeVoice } from '../lib/voice.js';

// Help live chat for people in the app: app accounts, or hostel students (?as=student)
const router = Router();

// the person asking: { col, id, name } or a 401
router.use(async (req, res, next) => {
  try {
    if (req.query.as === 'student') {
      const s = await currentStudent(req);
      if (s) req.who = { col: 'student_id', id: s.id, name: s.name };
    } else {
      const u = await currentUser(req);
      if (u) req.who = { col: 'user_id', id: u.id, name: u.name };
    }
    if (!req.who) return res.status(401).json({ error: 'Please sign in first.' });
    next();
  } catch (e) {
    next(e);
  }
});

// their newest chat, and how many earlier ones there are
async function latest(who) {
  const { rows } = await query(
    `select c.*, s.name as assignee_name, (select count(*)::int from support_chats o where o.${who.col} = $1 and o.id < c.id) as past
       from support_chats c left join staff s on s.id = c.assignee where c.${who.col} = $1 order by c.id desc limit 1`,
    [who.id],
  );
  return rows[0] || null;
}
const chatOut = (c) =>
  c && { id: c.id, status: c.status, helper: c.assignee_name ? firstName(c.assignee_name) : '', stars: c.stars, solvedBy: c.solved_by, past: c.past };

// messages the person sees (no private notes), with the staff member's first name
const msgsOf = async (chatId) =>
  (
    await query(
      `select m.id, m.kind, m.body, ${VOICE_COLS('m.')}, m.created_at, s.name as staff_name from support_messages m left join staff s on s.id = m.staff_id
        where m.chat_id = $1 and m.kind <> 'note' order by m.created_at, m.id`,
      [chatId],
    )
  ).rows.map(({ staff_name, ...m }) => ({ ...m, by: staff_name ? firstName(staff_name) : '' }));

// GET /api/help/chat: the newest chat, its messages and whether the team is online; marks staff messages read
router.get('/chat', async (req, res) => {
  const c = await latest(req.who);
  if (c) await query('update support_chats set user_read_at = now() where id = $1', [c.id]);
  res.json({ chat: chatOut(c), msgs: c ? await msgsOf(c.id) : [], teamOn: await teamOn() });
});

// GET /api/help/unread: staff messages not read yet (the dot on Live chat)
router.get('/unread', async (req, res) => {
  const { rows } = await query(
    `select count(*)::int as n from support_messages m join support_chats c on c.id = m.chat_id
      where c.${req.who.col} = $1 and m.kind = 'staff' and m.created_at > coalesce(c.user_read_at, 'epoch')`,
    [req.who.id],
  );
  res.json({ unread: rows[0].n });
});

// POST /api/help/send { text }: a message to the team (starts a new chat if there is none or the last one ended)
router.post('/send', async (req, res) => {
  const text = String(req.body?.text || '')
    .trim()
    .slice(0, 2000);
  if (!text) return res.status(400).json({ error: 'Type a message first.' });
  await post(req, res, text);
});

// POST /api/help/voice?secs=12: a voice note to the team (the recording is the body)
router.post('/voice', readVoice, async (req, res) => {
  const voice = await storeVoice(req, res);
  if (voice) await post(req, res, '', voice);
});

// GET /api/help/voice/:mid: play a voice note in one of my help chats
router.get('/voice/:mid', async (req, res) => {
  const { rows } = /^\d+$/.test(req.params.mid)
    ? await query(
        `select m.voice_id from support_messages m join support_chats c on c.id = m.chat_id
          where m.id = $1 and c.${req.who.col} = $2 and m.kind <> 'note' and m.voice_secs is not null`,
        [req.params.mid, req.who.id],
      )
    : { rows: [] };
  if (!rows.length) return res.status(404).json({ error: 'Voice note not found.' });
  await sendVoice(res, rows[0].voice_id);
});

// a message from the person (voice: { id, secs } of a voice note)
async function post(req, res, text, voice) {
  let c = await latest(req.who);
  const fresh = !c || c.status === 'solved';
  if (fresh) c = (await query(`insert into support_chats (${req.who.col}) values ($1) returning *`, [req.who.id])).rows[0];
  const { rows } = await query(
    `insert into support_messages (chat_id, kind, body, voice_id, voice_secs) values ($1, 'user', $2, $3, $4) returning id, kind, body, ${VOICE_COLS()}, created_at`,
    [c.id, text, voice?.id || null, voice?.secs || null],
  );
  await query('update support_chats set last_at = now(), user_read_at = now() where id = $1', [c.id]);
  const msg = { ...rows[0], by: '' };
  toPerson(c, 'help:msg', msg);
  toTeam('help:chat', { chatId: String(c.id) });
  if (c.assignee && c.status === 'open') toStaff(c.assignee, 'help:msg', { chatId: String(c.id), msg });
  if (c.status === 'waiting' || fresh) await assignChat(c);
  const now = await latest(req.who);
  // a new chat nobody could take (no one has the staff site open): a phone alert to the team
  if (fresh && now?.status === 'waiting')
    pushChatStaff({ title: 'New help chat', body: `${firstName(req.who.name)}: ${voice ? '🎤 Voice note' : text.slice(0, 120)}`, url: '/chat', tag: 'help-waiting' });
  res.status(201).json({ chat: chatOut(now), msg });
}

// POST /api/help/end: the person ends the chat
router.post('/end', async (req, res) => {
  const c = await latest(req.who);
  if (!c || c.status === 'solved') return res.status(400).json({ error: 'This chat has already ended.' });
  await query("update support_chats set status = 'solved', solved_by = 'user', solved_at = now() where id = $1", [c.id]);
  await systemLine(c, 'Chat ended by ' + firstName(req.who.name) + '.');
  res.json({ chat: chatOut(await latest(req.who)) });
});

// POST /api/help/rate { stars }: stars for the chat that just ended; they go to Ratings
router.post('/rate', async (req, res) => {
  const stars = Number(req.body?.stars);
  if (!(stars >= 1 && stars <= 5)) return res.status(400).json({ error: 'Tap a star.' });
  const c = await latest(req.who);
  if (!c || c.status !== 'solved') return res.status(400).json({ error: 'You can rate a chat once it ends.' });
  if (c.stars) return res.status(400).json({ error: 'You already rated this chat.' });
  await query('update support_chats set stars = $2 where id = $1', [c.id, stars]);
  await query(`insert into feedback (${req.who.col}, stars, tags, chat_id) values ($1, $2, '{Live chat}', $3)`, [req.who.id, stars, c.id]);
  toTeam('help:chat', { chatId: String(c.id) });
  res.json({ chat: chatOut(await latest(req.who)) });
});

export default router;

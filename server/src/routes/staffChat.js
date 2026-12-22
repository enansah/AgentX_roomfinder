import { Router } from 'express';
import { checkIds } from '../lib/ids.js';
import { query } from '../db.js';
import { sendSms } from '../lib/sms.js';
import { sendPush } from '../lib/push.js';
import { notifyReply } from '../lib/replyNotify.js';
import { EDIT_COLS, PREVIEW, changeMsg, newText } from '../lib/msgEdit.js';
import { canDo, logStaff, requireStaff } from '../lib/staffSession.js';
import { VOICE_COLS, readVoice, sendVoice, storeVoice } from '../lib/voice.js';
import { SEES, canSee, firstName, isPersonOn, onlineSql, releaseChats, sayTeam, systemLine, toChatStaff, toPerson, toStaff, toTeam } from '../lib/helpLive.js';

// Staff site: Chat (people's help chats and Team chat), and the manager's chat access switch
const router = checkIds(Router());
router.param('id', (req, res, next, id) => (/^\d+$/.test(id) ? next() : res.status(404).json({ error: 'Chat not found.' })));

const ROLE = { tenant: 'Tenant', landlord: 'Landlord', both: 'Tenant and landlord', hostel: 'Hostel manager' };
const canChat = (s) => s.role === 'manager' || s.chat_access;
const noAccess = (res) => res.status(403).json({ error: 'Your manager has not given you chat access.' });

// a chat with who it is from (name, role, phone, photo) and who is helping
const CHAT = `select c.*, coalesce(u.name, st.name) as name, coalesce(u.phone, st.phone) as phone, u.email, coalesce(u.photo_url, st.photo_url) as photo,
                     case when st.id is not null then 'Student' else u.role end as role_key, s.name as assignee_name
                from support_chats c left join users u on u.id = c.user_id left join hostel_students st on st.id = c.student_id
                left join staff s on s.id = c.assignee`;
const view = (c) => ({
  id: c.id,
  status: c.status,
  name: c.name || 'Someone who left AGENTX',
  role: c.role_key === 'Student' ? 'Student' : ROLE[c.role_key] || 'AGENTX user',
  phone: c.phone,
  photo: c.photo,
  assignee: c.assignee,
  assigneeName: c.assignee_name || '',
  solvedBy: c.solved_by,
  stars: c.stars,
  lastAt: c.last_at,
});
const chatOf = async (id) => (await query(CHAT + ' where c.id = $1', [id])).rows[0];
// a chat this staff member may see (see SEES), or nothing, so others' chats answer "Chat not found."
const myChat = async (staff, id) => ((await canSee(staff, id)) ? chatOf(id) : null);

// open chats with no message for 24 hours close by themselves
async function closeQuiet() {
  const { rows } = await query(
    "update support_chats set status = 'solved', solved_by = 'auto', solved_at = now() where status = 'open' and last_at < now() - interval '24 hours' returning *",
  );
  for (const c of rows) await systemLine(c, 'This chat closed by itself after 24 hours with no reply.');
}

// GET /api/staff/chats: Team chat and the chats this person may see (all for the manager), newest first, with the last
// message and unread dot
router.get('/chats', requireStaff(), async (req, res) => {
  const me = req.staff;
  const { rows: team } = await query(
    `select (select count(*)::int from staff where active) as members,
            (select row_to_json(t) from (select ${PREVIEW('m')} as body, m.voice_secs, m.created_at, s.name from team_messages m left join staff s on s.id = m.staff_id order by m.id desc limit 1) t) as last,
            (select count(*)::int from team_messages where staff_id is distinct from $1 and created_at > coalesce($2::timestamptz, 'epoch')) as unread`,
    [me.id, me.team_read_at],
  );
  if (!canChat(me)) return res.json({ team: team[0], chats: [], access: false });
  await closeQuiet();
  const { rows } = await query(
    `${CHAT.replace(
      'select c.*,',
      `select c.*, (select row_to_json(l) from (select kind, ${PREVIEW('sm')} as body, voice_secs, created_at from support_messages sm where sm.chat_id = c.id order by sm.id desc limit 1) l) as last,
              exists (select 1 from support_messages m where m.chat_id = c.id and m.kind = 'user' and m.created_at > coalesce(c.staff_read_at, 'epoch')) as unread_any,`,
    )}
      where (c.status <> 'solved' or c.solved_at > now() - interval '30 days') and ($2::boolean or ${SEES})
      order by c.last_at desc limit 300`,
    [me.id, canDo(me, 'chats')],
  );
  res.json({
    team: team[0],
    access: true,
    chats: rows.map((c) => ({
      ...view(c),
      last: c.last ? (c.last.kind === 'note' ? 'Note: ' : '') + (c.last.voice_secs ? '🎤 Voice note' : c.last.body) : '',
      // the dot shows on chats waiting for anyone, or with me
      unread: c.unread_any && c.status !== 'solved' && (c.status === 'waiting' || String(c.assignee) === String(me.id)),
    })),
  });
});

// GET /api/staff/chats/:id: one chat with its messages and notes; marks it read
router.get('/chats/:id', requireStaff(), async (req, res) => {
  if (!canChat(req.staff)) return noAccess(res);
  const c = await myChat(req.staff, req.params.id);
  if (!c) return res.status(404).json({ error: 'Chat not found.' });
  const { rows: msgs } = await query(
    `select m.id, m.kind, m.body, ${VOICE_COLS('m.')}, m.created_at, ${EDIT_COLS('m')}, m.staff_id, s.name as by from support_messages m left join staff s on s.id = m.staff_id
      where m.chat_id = $1 order by m.created_at, m.id`,
    [c.id],
  );
  await query('update support_chats set staff_read_at = now() where id = $1', [c.id]);
  res.json({ chat: view(c), msgs });
});

// POST /api/staff/chats/:id/take: a waiting chat becomes mine
router.post('/chats/:id/take', requireStaff(), async (req, res) => {
  if (!canChat(req.staff)) return noAccess(res);
  const c = await myChat(req.staff, req.params.id);
  if (!c) return res.status(404).json({ error: 'Chat not found.' });
  const { rowCount } = await query("update support_chats set status = 'open', assignee = $2 where id = $1 and status = 'waiting'", [c.id, req.staff.id]);
  if (!rowCount) return res.status(400).json({ error: 'Someone else already took this chat.' });
  await systemLine(c, firstName(req.staff.name) + ' joined the chat.', req.staff.id);
  await logStaff(req.staff.id, 'Took the chat with ' + view(c).name);
  res.json({ ok: true });
});

// POST /api/staff/chats/:id/solve: end the chat (the person helping, or the manager)
router.post('/chats/:id/solve', requireStaff(), async (req, res) => {
  if (!canChat(req.staff)) return noAccess(res);
  const c = await chatOf(req.params.id);
  if (!c || c.status !== 'open') return res.status(400).json({ error: 'Only an open chat can be marked as solved.' });
  if (String(c.assignee) !== String(req.staff.id) && !canDo(req.staff, 'chats')) return res.status(403).json({ error: 'This chat is with someone else.' });
  await query("update support_chats set status = 'solved', solved_by = $2, solved_at = now() where id = $1", [c.id, req.staff.name]);
  await systemLine(c, 'Chat ended by ' + firstName(req.staff.name) + '. Marked as solved.');
  await logStaff(req.staff.id, 'Marked the chat with ' + view(c).name + ' as solved');
  res.json({ ok: true });
});

// GET /api/staff/chat-people: teammates a chat can be moved to (managers with the chats area on)
router.get('/chat-people', requireStaff('chats'), async (req, res) => {
  const { rows } = await query(
    `select s.id, s.name, s.role, s.photo_url as photo, ${onlineSql()} as online
       from staff s where s.active and s.deleted_at is null and (s.chat_access or s.role = 'manager') order by s.name`,
  );
  res.json({ people: rows });
});

// POST /api/staff/chats/:id/assign { staffId }: the manager moves a chat to a teammate with chat access
router.post('/chats/:id/assign', requireStaff('chats'), async (req, res) => {
  const c = await chatOf(req.params.id);
  if (!c || c.status === 'solved') return res.status(400).json({ error: 'This chat has ended.' });
  const { rows } = await query("select id, name from staff where id = $1 and active and (chat_access or role = 'manager')", [req.body?.staffId]);
  if (!rows.length) return res.status(400).json({ error: 'Pick a teammate with chat access.' });
  const to = rows[0];
  if (String(c.assignee) === String(to.id)) return res.json({ ok: true });
  await query("update support_chats set status = 'open', assignee = $2 where id = $1", [c.id, to.id]);
  await systemLine(c, firstName(to.name) + ' joined the chat.', to.id);
  toStaff(to.id, 'help:new', { chatId: String(c.id) });
  await logStaff(req.staff.id, 'Moved the chat with ' + view(c).name + ' to ' + to.name);
  res.json({ ok: true });
});

// POST /api/staff/chats/:id/send { text, note }: a reply to the person, or a private note for the team
router.post('/chats/:id/send', requireStaff(), async (req, res) => {
  if (!canChat(req.staff)) return noAccess(res);
  const text = String(req.body?.text || '')
    .trim()
    .slice(0, 2000);
  if (!text) return res.status(400).json({ error: 'Type a message first.' });
  const c = await replyable(req, res, !!req.body?.note);
  if (c) await reply(req, res, c, !!req.body?.note, text);
});

// POST /api/staff/chats/:id/voice?secs=12&note=1: a voice note to the person, or a private one for the team
router.post('/chats/:id/voice', requireStaff(), readVoice, async (req, res) => {
  if (!canChat(req.staff)) return noAccess(res);
  const note = req.query.note === '1';
  const c = await replyable(req, res, note);
  if (!c) return;
  const voice = await storeVoice(req, res);
  if (voice) await reply(req, res, c, note, '', voice);
});

// GET /api/staff/chats/:id/voice/:mid: play a voice note in a chat this staff member may see
router.get('/chats/:id/voice/:mid', requireStaff(), async (req, res) => {
  if (!canChat(req.staff)) return noAccess(res);
  const c = await myChat(req.staff, req.params.id);
  const { rows } =
    c && /^\d+$/.test(req.params.mid)
      ? await query('select voice_id from support_messages where id = $1 and chat_id = $2 and voice_secs is not null', [req.params.mid, c.id])
      : { rows: [] };
  if (!rows.length) return res.status(404).json({ error: 'Voice note not found.' });
  await sendVoice(res, rows[0].voice_id);
});

// the chat a reply or note can go in, or null with the reply sent
async function replyable(req, res, note) {
  const c = await myChat(req.staff, req.params.id);
  if (!c) return res.status(404).json({ error: 'Chat not found.' }), null;
  if (c.status === 'solved' && !note) return res.status(400).json({ error: 'This chat has ended.' }), null;
  return c;
}

// a reply to the person or a private note (voice: { id, secs } of a voice note)
async function reply(req, res, c, note, text, voice) {
  // replying to a waiting chat takes it
  if (!note && c.status === 'waiting') {
    await query("update support_chats set status = 'open', assignee = $2 where id = $1", [c.id, req.staff.id]);
    await systemLine(c, firstName(req.staff.name) + ' joined the chat.', req.staff.id);
    await logStaff(req.staff.id, 'Took the chat with ' + view(c).name);
    c = await chatOf(c.id);
  }
  const { rows } = await query(
    `insert into support_messages (chat_id, kind, staff_id, body, voice_id, voice_secs) values ($1, $2, $3, $4, $5, $6)
     returning id, kind, body, ${VOICE_COLS()}, created_at`,
    [c.id, note ? 'note' : 'staff', req.staff.id, text, voice?.id || null, voice?.secs || null],
  );
  const msg = { ...rows[0], staff_id: req.staff.id, by: req.staff.name };
  if (!note) {
    await query('update support_chats set last_at = now(), staff_read_at = now(), first_reply_at = coalesce(first_reply_at, now()) where id = $1', [c.id]);
    toPerson(c, 'help:msg', { ...msg, by: firstName(req.staff.name) });
    // they asked to be emailed when the team replies (once)
    const to = c.user_id ? { col: 'user_id', id: c.user_id } : { col: 'student_id', id: c.student_id };
    notifyReply('help', c.id, to, {
      on: isPersonOn(c),
      from: firstName(req.staff.name) + ' from AGENTX support',
      text,
      voice,
      path: c.user_id ? '/help' : '/hostels/student',
    });
    // not in the app: one SMS (or email, with no number), at most every 10 minutes (inline for now; goes on the pg-boss queue later)
    if (!isPersonOn(c)) {
      const alert = { title: 'AGENTX team', body: `${firstName(req.staff.name)} replied to your chat.`, tag: 'help' };
      if (c.user_id) sendPush('user', c.user_id, { ...alert, url: '/' });
      else if (c.student_id) sendPush('student', c.student_id, { ...alert, url: '/hostels/student' });
    }
    if (!isPersonOn(c) && (c.phone || c.email)) {
      const { rowCount } = await query("update support_chats set sms_at = now() where id = $1 and (sms_at is null or sms_at < now() - interval '10 minutes')", [
        c.id,
      ]);
      if (rowCount) await sendSms(c.phone || c.email, `${firstName(req.staff.name)} from the AGENTX team replied to your chat. Open AGENTX to read it.`);
    }
  }
  await toChatStaff(c, 'help:chat', { chatId: String(c.id), msg }); // only staff who may see this chat get the words
  res.status(201).json({ msg });
}

// POST /api/staff/chats/start { reportId }: "Chat with reporter" on Reports; reuses their chat if one is still going
router.post('/chats/start', requireStaff(), async (req, res) => {
  if (!canChat(req.staff)) return noAccess(res);
  const { rows: rp } = await query('select p.id, p.user_id, p.reason, r.type, r.area from reports p left join rooms r on r.id = p.room_id where p.id = $1', [
    req.body?.reportId,
  ]);
  const r = rp[0];
  if (!r) return res.status(404).json({ error: 'Report not found.' });
  if (!r.user_id) return res.status(400).json({ error: 'This report was sent without an account, so there is no one to chat with.' });
  let { rows } = await query("select * from support_chats where user_id = $1 and status <> 'solved' order by id desc limit 1", [r.user_id]);
  let c = rows[0];
  if (!c) c = (await query("insert into support_chats (user_id, status, assignee) values ($1, 'open', $2) returning *", [r.user_id, req.staff.id])).rows[0];
  else if (c.status === 'waiting') await query("update support_chats set status = 'open', assignee = $2 where id = $1", [c.id, req.staff.id]);
  await systemLine(c, `About a report: ${r.reason}` + (r.type ? ` (${r.type} in ${r.area})` : '') + '.');
  if (String(c.assignee) !== String(req.staff.id)) await systemLine(c, firstName(req.staff.name) + ' joined the chat.', req.staff.id);
  await logStaff(req.staff.id, 'Started a chat about a report with ' + view(await chatOf(c.id)).name);
  res.json({ id: c.id });
});

// edit or delete my own reply or note in a help chat; the person's page and the team's update at once
async function changeReply(req, res, text) {
  if (!canChat(req.staff)) return noAccess(res);
  const c = await myChat(req.staff, req.params.id);
  if (!c) return res.status(404).json({ error: 'Chat not found.' });
  if (!(await changeMsg(res, 'support_messages', req.params.mid, "t.chat_id = $2 and t.staff_id = $3 and t.kind in ('staff', 'note')", [c.id, req.staff.id], text))) return;
  toPerson(c, 'help:msg', {});
  await toChatStaff(c, 'help:chat', { chatId: String(c.id) });
  res.json({ ok: true });
}
// PATCH /api/staff/chats/:id/messages/:mid { text } and DELETE: change or delete my reply or note
router.patch('/chats/:id/messages/:mid', requireStaff(), async (req, res) => {
  const text = newText(req, res);
  if (text) await changeReply(req, res, text);
});
router.delete('/chats/:id/messages/:mid', requireStaff(), (req, res) => changeReply(req, res, null));

// PATCH /api/staff/team-chat/:mid { text } and DELETE: change or delete my Team chat message
async function changeTeam(req, res, text) {
  if (!(await changeMsg(res, 'team_messages', req.params.mid, 't.staff_id = $2', [req.staff.id], text))) return;
  toTeam('team:msg', { changed: String(req.params.mid) });
  res.json({ ok: true });
}
router.patch('/team-chat/:mid', requireStaff(), async (req, res) => {
  const text = newText(req, res);
  if (text) await changeTeam(req, res, text);
});
router.delete('/team-chat/:mid', requireStaff(), (req, res) => changeTeam(req, res, null));

// GET /api/staff/team-chat: the team room's messages; marks them read
router.get('/team-chat', requireStaff(), async (req, res) => {
  const { rows } = await query(
    `select * from (select m.id, m.body, ${VOICE_COLS('m.')}, m.created_at, ${EDIT_COLS('m')}, m.staff_id, s.name as by, s.photo_url as photo from team_messages m left join staff s on s.id = m.staff_id
       order by m.id desc limit 300) t order by id`,
  );
  const { rows: n } = await query('select count(*)::int as n from staff where active');
  await query('update staff set team_read_at = now() where id = $1', [req.staff.id]);
  res.json({ msgs: rows, members: n[0].n });
});

// POST /api/staff/team-chat { text }: a message to the whole team
router.post('/team-chat', requireStaff(), async (req, res) => {
  const text = String(req.body?.text || '')
    .trim()
    .slice(0, 2000);
  if (!text) return res.status(400).json({ error: 'Type a message first.' });
  await teamPost(req, res, text);
});

// POST /api/staff/team-chat/voice?secs=12: a voice note to the whole team (the recording is the body)
router.post('/team-chat/voice', requireStaff(), readVoice, async (req, res) => {
  const voice = await storeVoice(req, res);
  if (voice) await teamPost(req, res, '', voice);
});

// GET /api/staff/team-chat/voice/:mid: play a voice note from Team chat
router.get('/team-chat/voice/:mid', requireStaff(), async (req, res) => {
  const { rows } = /^\d+$/.test(req.params.mid)
    ? await query('select voice_id from team_messages where id = $1 and voice_secs is not null', [req.params.mid])
    : { rows: [] };
  if (!rows.length) return res.status(404).json({ error: 'Voice note not found.' });
  await sendVoice(res, rows[0].voice_id);
});

async function teamPost(req, res, text, voice) {
  const { rows } = await query(
    `insert into team_messages (staff_id, body, voice_id, voice_secs) values ($1, $2, $3, $4) returning id, body, ${VOICE_COLS()}, created_at, staff_id`,
    [req.staff.id, text, voice?.id || null, voice?.secs || null],
  );
  await query('update staff set team_read_at = now() where id = $1', [req.staff.id]);
  const msg = { ...rows[0], by: req.staff.name, photo: req.staff.photo_url };
  toTeam('team:msg', msg);
  res.status(201).json({ msg });
}

// POST /api/staff/members/:id/chat { on }: the manager turns a Support member's chat access on or off
router.post('/members/:id/chat', requireStaff('team'), async (req, res) => {
  const on = !!req.body?.on;
  const { rows } = await query("update staff set chat_access = $2 where id = $1 and role = 'support' returning id, name", [req.params.id, on]);
  if (!rows.length) return res.status(404).json({ error: 'Team member not found.' });
  const back = on ? 0 : await releaseChats(rows[0].id);
  await logStaff(
    req.staff.id,
    (on ? 'Gave chat access to ' : 'Took chat access from ') +
      rows[0].name +
      (back ? `. ${back} open ${back === 1 ? 'chat' : 'chats'} went back to Waiting` : ''),
  );
  toStaff(rows[0].id, 'help:access', { on });
  sayTeam().catch(() => {});
  res.json({ on, back });
});

export default router;

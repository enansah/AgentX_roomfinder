import { query } from '../db.js';
import { currentUser } from './session.js';
import { currentStudent } from './studentSession.js';
import { MAIN_SQL, canDo, currentStaff, logStaff, staffById } from './staffSession.js';

// Help live chat over the "/help" socket: people in the app (accounts and hostel students) and the staff team.
// Rooms: "p:u:<id>" / "p:s:<id>" for a person, "x:<id>" for one staff member, "staff" for the whole team.

let nsp = null;
const staffOn = new Map(); // staff id -> open staff-site pages
const leaving = new Map(); // staff id -> { at, timer }: their last staff-site page closed a moment ago

// after the last staff-site page closes: still "Online" for this long (a reload or a short drop), and after
// STAFF_GONE_MS their open chats go back to Waiting for the team, as if they had signed out
const STAFF_GRACE_MS = 60 * 1000;
const STAFF_GONE_MS = 2 * 60 * 1000;

// SQL: is this staff member (s) Online? Active, not Away, and the staff site open now (or closed under a minute ago).
// The ids come from this server's own lists, so they are plain numbers.
export function onlineSql() {
  const now = Date.now();
  const ids = [...staffOn.keys(), ...[...leaving].filter(([, l]) => now - l.at < STAFF_GRACE_MS).map(([id]) => id)]
    .map(Number)
    .filter(Number.isSafeInteger);
  return `(s.active and not s.away and s.id = any(array[${ids.join(',')}]::bigint[]))`;
}

// the chat each staff-site page is showing while it is in front: socket id -> { staffId, chatId }
const viewing = new Map();
// is this staff member looking at this chat now (on any of their open pages)?
export const isViewing = (staffId, chatId) =>
  [...viewing.values()].some((v) => v.staffId === String(staffId) && v.chatId === String(chatId));

// staff-site pages this staff member has open now (signing out on one device keeps chats when another is open)
export const staffPages = (staffId) => staffOn.get(String(staffId)) || 0;

export const roomOf = (chat) => (chat.user_id ? 'p:u:' + chat.user_id : 'p:s:' + chat.student_id);
export const toPerson = (chat, event, data) => nsp && nsp.to(roomOf(chat)).emit(event, data);
export const toStaff = (staffId, event, data) => nsp && nsp.to('x:' + staffId).emit(event, data);
export const toTeam = (event, data) => nsp && nsp.to('staff').emit(event, data);
// the Reports or Landlord checks counts changed: open staff-site pages fetch them again
export const countsChanged = () => toTeam('staff:counts', {});
export const isPersonOn = (chat) => !!nsp && (nsp.adapter.rooms.get(roomOf(chat))?.size || 0) > 0;
export const firstName = (name) => String(name || '').split(/\s+/)[0];

// staff who can take chats now: on the staff site, active, not Away, with chat access (the manager always has it)
export async function readyStaff() {
  const ids = [...staffOn.keys()];
  if (!ids.length) return [];
  const { rows } = await query(
    `select s.id, s.name from staff s where s.id = any($1::bigint[]) and s.active and not s.away and (s.chat_access or s.role = 'manager')`,
    [ids],
  );
  return rows;
}
export const teamOn = async () => (await readyStaff()).length > 0;

// tell everyone in the app whether the team is online (after someone comes, goes, or changes Online/Away)
export async function sayTeam() {
  if (!nsp) return;
  nsp.except('staff').emit('help:team', { on: await teamOn() });
}

// Which help chats a staff member may see. The manager sees all. A Support member sees chats waiting for anyone, chats
// they have now, and chats they took part in (replied, wrote a note or joined), also after a teammate carried them on.
// $1 is the staff member's id; use it inside "where" on support_chats c.
export const SEES = `(c.status = 'waiting' or c.assignee = $1 or exists (select 1 from support_messages m where m.chat_id = c.id and m.staff_id = $1))`;
export async function canSee(staff, chatId) {
  if (!('main' in staff)) staff = (await staffById(staff.id)) || {}; // the socket: read their switches fresh
  if (canDo(staff, 'chats')) return true;
  const { rows } = await query(`select 1 from support_chats c where c.id = $2 and ${SEES}`, [staff.id, chatId]);
  return rows.length > 0;
}

// send a chat's messages only to the staff who may see it: managers with the chats area on, whoever has it and anyone who took part.
// A waiting chat goes to the whole team.
export async function toChatStaff(chat, event, data) {
  if (!nsp) return;
  const { rows } = await query(
    `select c.status, array(select s.id from staff s where s.role = 'manager' and s.active
                                    and (s.id = ${MAIN_SQL} or coalesce((to_jsonb(s) -> 'perms' ->> 'chats')::boolean, true))
                            union select c.assignee where c.assignee is not null
                            union select m.staff_id from support_messages m where m.chat_id = c.id and m.staff_id is not null) as ids
       from support_chats c where c.id = $1`,
    [chat.id],
  );
  const r = rows[0];
  if (!r) return;
  if (r.status === 'waiting') return toTeam(event, data);
  if (r.ids.length) nsp.to(r.ids.map((id) => 'x:' + id)).emit(event, data); // (an empty list would reach everyone)
}

// a line like "Kwesi joined the chat." in the chat, sent to the person and the team (to the team only as "refresh",
// with no words). A joining staff member's id is kept on the line, so the chat stays in their list later.
export async function systemLine(chat, body, staffId = null) {
  const { rows } = await query("insert into support_messages (chat_id, kind, body, staff_id) values ($1, 'system', $2, $3) returning *", [
    chat.id,
    body,
    staffId,
  ]);
  await query('update support_chats set last_at = now() where id = $1', [chat.id]);
  toPerson(chat, 'help:msg', rows[0]);
  toTeam('help:chat', { chatId: String(chat.id) });
  return rows[0];
}

// give a waiting chat to the ready staff member with the fewest open chats; it stays waiting if nobody is ready
export async function assignChat(chat) {
  const ready = await readyStaff();
  if (!ready.length) return null;
  const { rows: load } = await query("select assignee, count(*)::int as n from support_chats where status = 'open' group by assignee");
  const n = (id) => load.find((x) => String(x.assignee) === String(id))?.n || 0;
  const pick = ready.sort((a, b) => n(a.id) - n(b.id) || Number(a.id) - Number(b.id))[0];
  const { rowCount } = await query("update support_chats set status = 'open', assignee = $2 where id = $1 and status = 'waiting'", [chat.id, pick.id]);
  if (!rowCount) return null;
  await systemLine(chat, firstName(pick.name) + ' joined the chat.', pick.id);
  toStaff(pick.id, 'help:new', { chatId: String(chat.id) });
  return pick;
}

// open chats of a staff member go back to Waiting (signing out, chat access off, access removed)
export async function releaseChats(staffId) {
  const { rows } = await query("update support_chats set status = 'waiting', assignee = null where assignee = $1 and status = 'open' returning *", [staffId]);
  for (const c of rows) await systemLine(c, 'Waiting for the next free team member.');
  return rows.length;
}

// who is on this socket: staff (from the staff site), a hostel student, or an app account
async function whoIs(socket) {
  const as = socket.handshake.auth?.as;
  if (as === 'staff') {
    const s = await currentStaff(socket.request, false);
    return s && { kind: 'staff', id: String(s.id), role: s.role };
  }
  if (as === 'student') {
    const s = await currentStudent(socket.request);
    return s && { kind: 'person', room: 'p:s:' + s.id };
  }
  const u = await currentUser(socket.request);
  return u && { kind: 'person', room: 'p:u:' + u.id };
}

// the chat a staff member typed in, to pass "typing…" to the person
const chatById = async (id) => (/^\d+$/.test(String(id)) ? (await query('select * from support_chats where id = $1', [id])).rows[0] : null);

export function startHelp(io) {
  nsp = io.of('/help');
  nsp.use(async (socket, next) => {
    try {
      const who = await whoIs(socket);
      if (!who) return next(new Error('Please sign in first.'));
      socket.who = who;
      next();
    } catch (e) {
      next(e);
    }
  });

  nsp.on('connection', (socket) => {
    const w = socket.who;
    if (w.kind === 'staff') {
      socket.join('x:' + w.id);
      socket.join('staff');
      staffOn.set(w.id, (staffOn.get(w.id) || 0) + 1);
      // back within the two minutes: their chats stay theirs
      if (leaving.has(w.id)) {
        clearTimeout(leaving.get(w.id).timer);
        leaving.delete(w.id);
      }
      sayTeam().catch(() => {});
      // the chat this page shows (null: none, or the tab is hidden)
      socket.on('help:view', ({ chatId } = {}) => {
        if (chatId && /^\d+$/.test(String(chatId))) viewing.set(socket.id, { staffId: w.id, chatId: String(chatId) });
        else viewing.delete(socket.id);
      });
      // staff typing in a chat: the person sees "typing…"
      socket.on('help:typing', async ({ chatId } = {}) => {
        const c = await chatById(chatId).catch(() => null);
        if (c && c.status !== 'solved' && (await canSee(w, c.id).catch(() => false))) toPerson(c, 'help:typing', { chatId: String(c.id) });
      });
      socket.on('disconnect', () => {
        viewing.delete(socket.id);
        const left = (staffOn.get(w.id) || 1) - 1;
        if (left > 0) staffOn.set(w.id, left);
        else {
          staffOn.delete(w.id);
          // last page closed without signing out: Offline after a minute, open chats back to Waiting after two
          const timer = setTimeout(async () => {
            leaving.delete(w.id);
            if (staffOn.has(w.id)) return;
            try {
              const back = await releaseChats(w.id);
              if (back) await logStaff(w.id, `Set to Offline (closed the staff site). ${back} open ${back === 1 ? 'chat' : 'chats'} went back to Waiting`);
              sayTeam().catch(() => {});
            } catch (e) {
              console.error('[help] could not return chats to Waiting:', e.message);
            }
          }, STAFF_GONE_MS);
          timer.unref?.();
          leaving.set(w.id, { at: Date.now(), timer });
        }
        sayTeam().catch(() => {});
      });
      return;
    }
    socket.join(w.room);
    // the person typing: the staff member helping them sees "typing…"
    socket.on('help:typing', async () => {
      const [, k, id] = w.room.split(':');
      const col = k === 'u' ? 'user_id' : 'student_id';
      const { rows } = await query(`select id, assignee from support_chats where ${col} = $1 and status = 'open' order by id desc limit 1`, [id]).catch(() => ({
        rows: [],
      }));
      if (rows[0]?.assignee) toStaff(rows[0].assignee, 'help:typing', { chatId: String(rows[0].id) });
    });
  });
}

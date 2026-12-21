import { Server } from 'socket.io';
import { query } from '../db.js';
import { currentUser } from './session.js';
import { startHelp } from './helpLive.js';
import { isPaused, READ_ONLY } from './plan.js';
import { LIMITS, addLine, callsLastHour, chatStaffIds, currentGuest, guestChat } from './hostelChat.js';

// Live updates over a socket: chat messages, typing, read ticks, who is online, and setting up calls.
// Each signed-in user joins a socket room "u:<id>", so anything can be sent to all their open pages.
// Before going live with more than one server, add the socket.io Redis adapter so servers share rooms.

let io = null;
const online = new Map(); // user id -> number of open pages
const guestsOn = new Map(); // hostel guest id -> number of open chat pages

export const isOnline = (id) => (online.get(String(id)) || 0) > 0;
export const isGuestOnline = (id) => (guestsOn.get(String(id)) || 0) > 0;
export const emitTo = (userId, event, data) => io && io.to('u:' + userId).emit(event, data);
// students chatting with a hostel as guests have their own socket space, "/hg"
export const emitGuest = (guestId, event, data) => io && io.of('/hg').to('g:' + guestId).emit(event, data);
// a call side: "u:<user id>" or "g:<guest id>"
const emitKey = (key, event, data) => io && (key.startsWith('g:') ? io.of('/hg') : io).to(key).emit(event, data);
const keyOnline = (key) => (key.startsWith('g:') ? isGuestOnline(key.slice(2)) : isOnline(key.slice(2)));

// a guest chat line goes to the guest's pages and to every hostel member who answers chats
export async function sayHostelLine(chat, msg, event = 'hmsg') {
  emitGuest(chat.guest_id, event === 'hmsg' ? 'msg' : event, msg);
  for (const uid of await chatStaffIds(chat.hostel_id)) emitTo(uid, event, { ...msg, hostel_id: String(chat.hostel_id) });
}

// the chat if this user is in it (as the renter or the landlord), else null
export async function chatFor(chatId, userId) {
  const { rows } = await query(
    `select c.*, r.type, r.area, r.price from chats c join rooms r on r.id = c.room_id
      where c.id = $1 and (c.renter_id = $2 or c.landlord_id = $2)`,
    [chatId, userId],
  );
  return rows[0] || null;
}
export const otherIn = (chat, userId) => (String(chat.renter_id) === String(userId) ? chat.landlord_id : chat.renter_id);

// tell people who chat with this user that they came online or went offline
async function sayPresence(userId, on) {
  const { rows } = await query('select renter_id, landlord_id, last_seen from chats c join users u on u.id = $1 where c.renter_id = $1 or c.landlord_id = $1', [userId]);
  const seen = rows[0]?.last_seen || null;
  const sent = new Set();
  for (const c of rows) {
    const other = String(c.renter_id) === String(userId) ? c.landlord_id : c.renter_id;
    if (sent.has(String(other))) continue;
    sent.add(String(other));
    emitTo(other, 'presence', { userId: String(userId), online: on, lastSeen: seen });
  }
}

// messages waiting for this user are now delivered: mark them and tell the senders (two grey ticks)
async function deliverWaiting(userId) {
  const { rows } = await query(
    `update messages m set delivered_at = now() from chats c
      where m.chat_id = c.id and m.delivered_at is null and m.sender_id <> $1 and (c.renter_id = $1 or c.landlord_id = $1)
      returning m.id, m.chat_id, m.sender_id`,
    [userId],
  );
  for (const m of rows) emitTo(m.sender_id, 'ticks', { chatId: String(m.chat_id), ids: [String(m.id)], state: 'got' });
}

// calls in progress: call id -> { chatId, caller, callee, ring, hostel, at, answeredAt, timer }
// caller and callee are call sides ("u:5", "g:9"); ring: the sides still ringing (a hostel call rings all its chat staff)
const calls = new Map();
const RING_SECS = 30;

// put a call line in the chat ("Missed call" or "Call · 3:12") and send it to both people
async function callLine(call, secs) {
  if (call.hostel) {
    const chat = await guestChat(call.chatId);
    if (!chat) return;
    const msg = await addLine(chat.id, { fromGuest: true, staffId: call.callee ? call.callee.slice(2) : null, kind: 'call', body: secs == null ? 'missed' : 'done', secs });
    return sayHostelLine(chat, msg);
  }
  const { rows } = await query(
    `insert into messages (chat_id, sender_id, kind, body, call_secs, delivered_at) values ($1, $2, 'call', $3, $4, now())
     returning id, chat_id, sender_id, kind, body, call_secs, created_at, delivered_at, read_at`,
    [call.chatId, call.caller.slice(2), secs == null ? 'missed' : 'done', secs],
  );
  await query('update chats set last_at = now() where id = $1', [call.chatId]);
  const msg = rows[0];
  emitKey(call.caller, 'msg', msg);
  emitKey(call.callee, 'msg', msg);
}

// end a call for both people, with the reason the other side sees
async function finish(callId, reason, by) {
  const call = calls.get(callId);
  if (!call) return;
  calls.delete(callId);
  clearTimeout(call.timer);
  const secs = call.answeredAt ? Math.round((Date.now() - call.answeredAt) / 1000) : null;
  const sides = new Set([call.caller, ...(call.callee ? [call.callee] : call.ring)]);
  for (const k of sides) if (k !== by) emitKey(k, 'call:end', { callId, reason });
  await callLine(call, secs).catch((e) => console.error(e));
}

// the voice setup and hang-up messages both sides send (users and guests alike)
function callHandlers(socket, me) {
  socket.on('call:end', ({ callId } = {}) => {
    const call = calls.get(callId);
    if (call && (call.caller === me || call.callee === me)) finish(callId, 'ended', me);
  });
  // voice setup (offer, answer, network paths) passes straight to the other side
  socket.on('call:signal', ({ callId, data } = {}) => {
    const call = calls.get(callId);
    if (!call || !call.callee || (call.caller !== me && call.callee !== me)) return;
    emitKey(call.caller === me ? call.callee : call.caller, 'call:signal', { callId, data });
  });
}

// students' guest chats with hostels: their own socket space, signed in by the guest cookie
function startGuests() {
  const ns = io.of('/hg');
  ns.use(async (socket, next) => {
    try {
      const g = await currentGuest(socket.request);
      if (!g) return next(new Error('Start a chat first.'));
      socket.guest = String(g.id);
      next();
    } catch (e) {
      next(e);
    }
  });
  ns.on('connection', (socket) => {
    const gid = socket.guest;
    const me = 'g:' + gid;
    socket.join(me);
    guestsOn.set(gid, (guestsOn.get(gid) || 0) + 1);

    // "typing…" goes to the hostel's chat staff
    socket.on('typing', async ({ chatId } = {}) => {
      const chat = await guestChat(chatId).catch(() => null);
      if (!chat || String(chat.guest_id) !== gid || chat.blocked_at) return;
      for (const uid of await chatStaffIds(chat.hostel_id)) emitTo(uid, 'htyping', { chatId: String(chat.id) });
    });

    // the guest calls the hostel: it rings every chat staff member who has AGENTX open
    socket.on('call:start', async ({ chatId } = {}, reply = () => {}) => {
      const chat = await guestChat(chatId).catch(() => null);
      if (!chat || String(chat.guest_id) !== gid) return reply({ error: 'This chat is not yours.' });
      if (chat.blocked_at) return reply({ error: 'This hostel is not taking your messages or calls.' });
      // calls this hour: the ones finished, plus one still ringing or going on
      const live = [...calls.values()].filter((c) => c.hostel && c.chatId === String(chat.id)).length;
      if (live || (await callsLastHour(chat.id)) >= LIMITS.callsPerHour) {
        return reply({ error: live ? 'You are already calling this hostel.' : 'You called this hostel a few times already. Try again in an hour, or send a message.' });
      }
      const ring = (await chatStaffIds(chat.hostel_id)).map((u) => 'u:' + u).filter(keyOnline);
      const id = me + '-' + Date.now();
      const call = { chatId: String(chat.id), caller: me, callee: null, ring: new Set(ring), hostel: true, at: Date.now(), answeredAt: null };
      if (!ring.length) {
        await callLine(call, null);
        return reply({ off: true });
      }
      calls.set(id, call);
      call.timer = setTimeout(() => finish(id, 'noanswer'), RING_SECS * 1000);
      for (const k of ring) emitKey(k, 'call:incoming', { callId: id, chatId: 'h' + chat.id, from: chat.name, room: 'Student · ' + chat.hostel_name });
      reply({ callId: id });
    });
    callHandlers(socket, me);

    // last chat page closed: end their calls
    socket.on('disconnect', () => {
      const left = (guestsOn.get(gid) || 1) - 1;
      if (left > 0) return guestsOn.set(gid, left);
      guestsOn.delete(gid);
      for (const [id, c] of calls) if (c.caller === me) finish(id, 'ended', me);
    });
  });
}

// start the socket server on the same port as the API
export function startRealtime(httpServer, origin) {
  io = new Server(httpServer, { cors: { origin, credentials: true } });
  startHelp(io);
  startGuests();

  // only signed-in users get a socket (the session cookie comes with the handshake)
  io.use(async (socket, next) => {
    try {
      const user = await currentUser(socket.request);
      if (!user) return next(new Error('Please sign in first.'));
      socket.user = user;
      next();
    } catch (e) {
      next(e);
    }
  });

  io.on('connection', async (socket) => {
    const me = String(socket.user.id);
    const side = 'u:' + me;
    socket.join(side);
    const n = (online.get(me) || 0) + 1;
    online.set(me, n);
    if (n === 1) sayPresence(me, true).catch(() => {});
    deliverWaiting(me).catch(() => {});

    // "typing…" goes to the other person in the chat
    socket.on('typing', async ({ chatId } = {}) => {
      const chat = await chatFor(chatId, me).catch(() => null);
      if (chat && !(String(chat.landlord_id) === String(me) && (await isPaused(me)))) emitTo(otherIn(chat, me), 'typing', { chatId: String(chat.id) });
    });

    // hostel staff typing in a student's guest chat: "typing…" on the student's page
    socket.on('htyping', async ({ chatId } = {}) => {
      const chat = await guestChat(String(chatId || '').replace(/^h/, '')).catch(() => null);
      if (chat && (await chatStaffIds(chat.hostel_id)).includes(me)) emitGuest(chat.guest_id, 'typing', { chatId: String(chat.id) });
    });

    // a renter calls the landlord of a chat; it rings on every page the landlord has open
    socket.on('call:start', async ({ chatId } = {}, reply = () => {}) => {
      const chat = await chatFor(chatId, me).catch(() => null);
      if (!chat) return reply({ error: 'This chat is not yours.' });
      const callee = otherIn(chat, me);
      // a landlord with an unpaid plan can't call, and isn't rung: the renter sees a missed call, as when they're offline
      const landlordPaused = await isPaused(chat.landlord_id);
      if (landlordPaused && String(chat.landlord_id) === String(me)) return reply({ error: READ_ONLY, code: 'plan_paused' });
      const id = me + '-' + Date.now();
      const call = { chatId: String(chat.id), caller: side, callee: 'u:' + callee, ring: new Set(['u:' + callee]), at: Date.now(), answeredAt: null };
      if (!isOnline(callee) || landlordPaused) {
        await callLine(call, null);
        return reply({ off: true });
      }
      calls.set(id, call);
      call.timer = setTimeout(() => finish(id, 'noanswer'), RING_SECS * 1000);
      emitTo(callee, 'call:incoming', { callId: id, chatId: call.chatId, from: socket.user.name, room: chat.type + ' · ' + chat.area });
      reply({ callId: id });
    });

    // the landlord (or, for a student's call, one of the hostel's chat staff) answers; everyone else stops ringing
    socket.on('call:answer', ({ callId } = {}) => {
      const call = calls.get(callId);
      if (!call || !call.ring.has(side) || call.answeredAt) return;
      call.answeredAt = Date.now();
      call.callee = side;
      clearTimeout(call.timer);
      emitKey(call.caller, 'call:answered', { callId });
      socket.to(side).emit('call:end', { callId, reason: 'elsewhere' });
      for (const k of call.ring) if (k !== side) emitKey(k, 'call:end', { callId, reason: 'elsewhere' });
    });
    // declining: a room call ends; a hostel call keeps ringing the others until nobody is left
    socket.on('call:decline', ({ callId } = {}) => {
      const call = calls.get(callId);
      if (!call || !call.ring.has(side) || call.answeredAt) return;
      call.ring.delete(side);
      if (!call.ring.size) finish(callId, 'declined', side);
    });
    callHandlers(socket, side);

    // last page closed: save "last seen", end their calls, tell their chats
    socket.on('disconnect', async () => {
      const left = (online.get(me) || 1) - 1;
      if (left > 0) return online.set(me, left);
      online.delete(me);
      await query('update users set last_seen = now() where id = $1', [me]).catch(() => {});
      for (const [id, c] of calls) {
        if (c.caller === side || c.callee === side) finish(id, 'ended', side);
        else if (!c.answeredAt && c.ring.delete(side) && !c.ring.size) finish(id, 'noanswer', side);
      }
      sayPresence(me, false).catch(() => {});
    });
  });
}

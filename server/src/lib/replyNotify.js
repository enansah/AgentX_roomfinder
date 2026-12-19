import { query } from '../db.js';
import { sendEmail } from './email.js';
import { APP_URL } from './rent.js';

// "Notify me when they reply" (table reply_notify, migration 042): someone waiting in a help chat or a room chat
// leaves an email; the first reply after that sends one email and the request is done. Phone alerts are separate:
// they already come for every reply while the app is closed (lib/push.js).

const LIVE = 'sent_at is null and cancelled_at is null and expires_at > now()';
const DAY_MAX = 5; // requests a person (or an email address) can make in a day
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// who: { col: 'user_id' | 'student_id', id }
export async function notifyGet(kind, chatId, who) {
  const { rows } = await query(
    `select email, expires_at from reply_notify where kind = $1 and chat_id = $2 and ${who.col} = $3 and ${LIVE} order by id desc limit 1`,
    [kind, chatId, who.id],
  );
  return rows[0] ? { on: true, email: rows[0].email, until: rows[0].expires_at } : { on: false };
}

// the last email this person used, to fill the box next time
export async function lastEmail(who) {
  const { rows } = await query(`select email from reply_notify where ${who.col} = $1 order by id desc limit 1`, [who.id]);
  return rows[0]?.email || '';
}

// set it (replaces a live one for the same chat); returns { ok } or { error }
export async function notifySet(kind, chatId, who, email) {
  email = String(email || '').trim().toLowerCase().slice(0, 200);
  if (!EMAIL.test(email)) return { error: 'Type a full email address, like ama@gmail.com.' };
  const { rows } = await query(
    `select count(*)::int as n from reply_notify where created_at > now() - interval '1 day' and (${who.col} = $1 or email = $2)`,
    [who.id, email],
  );
  if (rows[0].n >= DAY_MAX) return { error: 'You have asked for this a lot today. Please try again tomorrow.' };
  await query(`update reply_notify set cancelled_at = now() where kind = $1 and chat_id = $2 and ${who.col} = $3 and ${LIVE}`, [kind, chatId, who.id]);
  await query(`insert into reply_notify (kind, chat_id, ${who.col}, email) values ($1, $2, $3, $4)`, [kind, chatId, who.id, email]);
  return { ok: true };
}

export async function notifyCancel(kind, chatId, who) {
  await query(`update reply_notify set cancelled_at = now() where kind = $1 and chat_id = $2 and ${who.col} = $3 and ${LIVE}`, [kind, chatId, who.id]);
}

// a reply came in: email the waiting person once, unless they are in the app reading it (on = true).
// to: { col, id } of the person the reply is for; from: who replied ("Kofi" or "AGENTX support"); path: the chat's page
export async function notifyReply(kind, chatId, to, { on, from, text, voice, path }) {
  try {
    const { rows } = await query(
      `update reply_notify set sent_at = now() where id = (select id from reply_notify where kind = $1 and chat_id = $2 and ${to.col} = $3 and ${LIVE} order by id desc limit 1)
         and not $4 returning email`,
      [kind, chatId, to.id, !!on],
    );
    if (!rows.length) return;
    const said = voice ? '🎤 Voice note' : String(text || '').slice(0, 120) + (String(text || '').length > 120 ? '…' : '');
    await sendEmail(
      rows[0].email,
      `AGENTX: ${from} replied`,
      `${from} replied to your chat on AGENTX:\n\n"${said}"\n\nOpen the chat to answer: ${APP_URL.replace(/\/$/, '')}${path}\n\nYou asked us to email you once when they replied. We won't email you again for this chat unless you ask.`,
    );
  } catch (e) {
    console.error('[reply notify]', e.message); // never breaks the reply itself
  }
}

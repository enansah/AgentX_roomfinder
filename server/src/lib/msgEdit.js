import { query } from '../db.js';
import { dropVoice } from './voice.js';

// Edit and delete one's own messages (room chats, help chats, Team chat). Columns from migration 043; until it has
// run, reading still works (to_jsonb gives null) and changing a message says the database needs the update.
export const EDIT_MINS = 15; // words can be changed for 15 minutes after sending
export const DELETED = 'This message was deleted';

// in a select: when it was edited and deleted. row: the table's name or alias in the query
export const EDIT_COLS = (row) => `(to_jsonb(${row}) ->> 'edited_at') as edited_at, (to_jsonb(${row}) ->> 'deleted_at') as deleted_at`;
// a last-message preview: "This message was deleted" in place of the words
export const PREVIEW = (row) => `case when (to_jsonb(${row}) ->> 'deleted_at') is not null then '${DELETED}' else ${row}.body end`;

const NEEDS_DB = 'Editing and deleting messages needs the latest database update. Run: npm run migrate -w server';

// change one message: text = the new words (edit), or null to delete it for everyone.
// table: messages | support_messages | team_messages; mine: SQL on alias t that is true only for the sender's own
// message (its values from $2 on, in args). Returns true, or false with the answer already sent.
export async function changeMsg(res, table, id, mine, args, text) {
  if (!/^\d+$/.test(String(id))) return res.status(404).json({ error: 'Message not found.' }), false;
  const { rows } = await query(
    `select t.id, t.created_at, t.voice_id, t.voice_secs, (to_jsonb(t) ->> 'deleted_at') as deleted_at from ${table} t where t.id = $1 and ${mine}`,
    [id, ...args],
  );
  const m = rows[0];
  if (!m) return res.status(404).json({ error: 'You can only change your own messages.' }), false;
  if (m.deleted_at) return res.status(400).json({ error: 'This message was already deleted.' }), false;
  try {
    if (text != null) {
      if (m.voice_secs != null) return res.status(400).json({ error: 'Voice notes cannot be edited.' }), false;
      if (Date.now() - new Date(m.created_at) > EDIT_MINS * 60e3)
        return res.status(400).json({ error: `You can edit a message for ${EDIT_MINS} minutes after sending it.` }), false;
      await query(`update ${table} set body = $2, edited_at = now() where id = $1`, [m.id, text]);
    } else {
      await query(`update ${table} set body = '', deleted_at = now(), voice_id = null, voice_secs = null where id = $1`, [m.id]);
      if (m.voice_id) await dropVoice([m.voice_id]).catch(() => {}); // the recording goes too
    }
  } catch (e) {
    if (e.code === '42703') return res.status(503).json({ error: NEEDS_DB }), false;
    throw e;
  }
  return true;
}

// the new words from the request: trimmed, 1 to 2000 characters, or null with the answer sent
export function newText(req, res) {
  const text = String(req.body?.text || '').trim().slice(0, 2000);
  if (!text) return res.status(400).json({ error: 'Type a message first.' }), null;
  return text;
}

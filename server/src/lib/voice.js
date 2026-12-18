import express from 'express';
import crypto from 'node:crypto';
import { query } from '../db.js';
import { removeFile, saveFile, sendPrivate } from './storage.js';

// Voice notes in chats (room chats, help chats, Team chat). The phone records the note and sends the sound itself as
// the request body, with ?secs= its length. The file is private: the server plays it only to people in that chat.
// Each note is deleted 90 days after it was sent (the message then says it expired).
export const VOICE_MAX_SECS = 120;
export const VOICE_DAYS = 90;
const MAX_BYTES = 3 * 1024 * 1024; // 2 minutes is well under 1 MB on Android, about 2 MB on an iPhone

// tell the sound's type from its first bytes (never trust the browser's label)
function sniff(buf) {
  if (buf.length > 4 && buf.readUInt32BE(0) === 0x1a45dfa3) return { ext: 'webm', mime: 'audio/webm' }; // Android, Chrome, Firefox
  if (buf.length > 12 && buf.toString('ascii', 4, 8) === 'ftyp') return { ext: 'm4a', mime: 'audio/mp4' }; // iPhone, Safari
  if (buf.length > 4 && buf.toString('ascii', 0, 4) === 'OggS') return { ext: 'ogg', mime: 'audio/ogg' };
  return null;
}

// read the note from the request: req.voice = { buf, type, secs }, or a clear error. Nothing is stored yet.
const raw = express.raw({ type: () => true, limit: MAX_BYTES });
export const readVoice = [
  (req, res, next) =>
    raw(req, res, (err) => {
      if (!err) return next();
      if (err.type === 'entity.too.large') return res.status(413).json({ error: 'This voice note is too long. Keep it under 2 minutes.' });
      next(err);
    }),
  (req, res, next) => {
    const buf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    const type = buf.length ? sniff(buf) : null;
    if (!type) return res.status(400).json({ error: 'The voice note could not be read. Try again.' });
    const secs = Math.round(Number(req.query.secs));
    if (!(secs >= 1)) return res.status(400).json({ error: 'Hold on a moment longer before you send a voice note.' });
    req.voice = { buf, type, secs: Math.min(secs, VOICE_MAX_SECS) };
    next();
  },
];

// store the note once the chat is checked: returns { id, secs } for the message, or null (and the reply is sent)
export async function storeVoice(req, res) {
  const { buf, type, secs } = req.voice;
  try {
    const url = await saveFile(buf, { name: crypto.randomBytes(16).toString('hex'), ext: type.ext, mime: type.mime, isPrivate: true });
    const { rows } = await query("insert into uploads (kind, url, mime, bytes) values ('voice', $1, $2, $3) returning id", [url, type.mime, buf.length]);
    return { id: rows[0].id, secs };
  } catch (e) {
    console.warn('[voice] could not store a voice note:', e?.message || e?.error?.message || 'unknown');
    res.status(502).json({ error: 'The voice note could not be sent. Try again.' });
    return null;
  }
}

// play a note: voiceId from the message the caller may see (empty once it expired)
export async function sendVoice(res, voiceId) {
  const { rows } = voiceId ? await query("select url from uploads where id = $1 and kind = 'voice'", [voiceId]) : { rows: [] };
  if (!rows.length) return res.status(410).json({ error: `This voice note expired. Voice notes are kept for ${VOICE_DAYS} days.` });
  res.set('Cache-Control', 'private, max-age=86400');
  return sendPrivate(res, rows[0].url, 'voice note');
}

// in a message: its length, and whether it can still be played (never the file's address)
export const VOICE_COLS = (t = '') => `${t}voice_secs, (${t}voice_id is not null) as voice_on`;

// delete stored notes: the ones older than 90 days, or given ids (a deleted account's chats)
export async function dropVoice(ids) {
  const { rows } = ids
    ? await query("select id, url from uploads where kind = 'voice' and id = any($1::bigint[])", [ids])
    : await query(`select id, url from uploads where kind = 'voice' and created_at < now() - interval '${VOICE_DAYS} days' order by id limit 500`);
  for (const f of rows) await removeFile(f.url);
  if (rows.length) await query('delete from uploads where id = any($1::bigint[])', [rows.map((f) => f.id)]);
  return rows.length;
}

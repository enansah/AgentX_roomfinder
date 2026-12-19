import { Router } from 'express';
import { checkIds } from '../lib/ids.js';
import { query } from '../db.js';
import { requireUser, hasRole } from '../lib/session.js';
import { momoOf, startPayment } from '../lib/payments.js';
import { CALL_PACKS, creditLeft, useCredit } from '../lib/credit.js';
import { chatFor, emitTo, otherIn } from '../lib/realtime.js';

const router = checkIds(Router());
router.use(requireUser());

// Ringing a real phone needs a voice provider (e.g. Twilio Voice). Until one is set up, a stand-in "answers"
// a few seconds after the call starts, so the screens and credit can be built and tested. No real call is made.
const ANSWER_MS = 4000;

// Ringing a normal phone is switched off until a real voice provider is set up (PHONE_CALLS=on turns it back on).
// While off, credit can't be bought and phone calls can't start; payments already made are still handled as before.
export const phoneCallsOn = () => process.env.PHONE_CALLS === 'on';
const OFF = { error: 'Phone calls are not available. Use the free internet call instead.', code: 'phone_off' };
router.use(['/buy', '/call'], (req, res, next) => (phoneCallsOn() ? next() : res.status(410).json(OFF)));

// renters only (tenants, and tenant & landlord accounts)
const renter = (req, res) => (hasRole(req.user, 'tenant') ? true : (res.status(403).json({ error: 'Call credit is for tenants.' }), false));

// GET /api/credit: minutes left
router.get('/', async (req, res) => {
  res.json({ minutes: await creditLeft(req.user.id), on: phoneCallsOn() });
});

// POST /api/credit/buy { minutes, network, phone }: buy a pack by MoMo
router.post('/buy', async (req, res) => {
  if (!renter(req, res)) return;
  const minutes = Number(req.body?.minutes);
  if (!CALL_PACKS[minutes]) return res.status(400).json({ error: 'Pick a pack' });
  const momo = momoOf(req.body || {}, res);
  if (!momo) return;
  const p = await startPayment({ user: req.user, purpose: 'credit', qty: minutes, amount: CALL_PACKS[minutes], ...momo, sim: req.body.sim });
  res.status(201).json({ payment: { ref: p.ref, status: p.status, total: Number(p.total) } });
});

// POST /api/credit/call { chatId }: ring the landlord's normal phone from a chat about a room
router.post('/call', async (req, res) => {
  if (!renter(req, res)) return;
  const chat = /^\d+$/.test(String(req.body?.chatId)) ? await chatFor(req.body.chatId, req.user.id) : null;
  if (!chat || String(chat.renter_id) !== String(req.user.id)) return res.status(404).json({ error: 'Chat not found.' });
  const left = await creditLeft(req.user.id);
  if (!left) return res.status(402).json({ error: 'You have no call credit left.', code: 'no_credit' });
  const { rows } = await query('insert into phone_calls (chat_id, caller_id, max_secs) values ($1, $2, $3) returning id', [chat.id, req.user.id, left * 60]);
  res.status(201).json({ id: rows[0].id, maxSecs: left * 60, answerMs: ANSWER_MS });
});

// POST /api/credit/call/:id/end: the call ended; count the minutes (at least 1 once answered), put a line in the chat
router.post('/call/:id/end', async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) return res.status(404).json({ error: 'Call not found.' });
  const { rows } = await query(
    `update phone_calls set ended_at = now() where id = $1 and caller_id = $2 and ended_at is null
     returning chat_id, max_secs, extract(epoch from now() - started_at) * 1000 as ms`,
    [req.params.id, req.user.id],
  );
  if (!rows.length) return res.status(404).json({ error: 'Call not found.' });
  const c = rows[0];
  // the stand-in answered ANSWER_MS after the start; a real provider reports when the phone was picked up
  const secs = Math.min(c.max_secs, Math.max(0, Math.round((Number(c.ms) - ANSWER_MS) / 1000)));
  const answered = Number(c.ms) >= ANSWER_MS;
  const used = answered ? await useCredit(req.user.id, Math.max(1, Math.ceil(secs / 60))) : 0;
  await query('update phone_calls set secs = $2, minutes = $3 where id = $1', [req.params.id, answered ? secs : null, used]);

  // a "Phone call · 3:12" line in the chat for both people
  if (answered) {
    const { rows: m } = await query(
      `insert into messages (chat_id, sender_id, kind, body, call_secs, delivered_at) values ($1, $2, 'call', 'phone', $3, now())
       returning id, chat_id, sender_id, kind, body, call_secs, created_at, delivered_at, read_at`,
      [c.chat_id, req.user.id, secs],
    );
    await query('update chats set last_at = now() where id = $1', [c.chat_id]);
    const chat = await chatFor(c.chat_id, req.user.id);
    emitTo(req.user.id, 'msg', m[0]);
    if (chat) emitTo(otherIn(chat, req.user.id), 'msg', m[0]);
  }
  res.json({ used, left: await creditLeft(req.user.id) });
});

export default router;

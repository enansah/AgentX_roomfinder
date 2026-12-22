import crypto from 'node:crypto';
import { query } from '../db.js';
import { sendSms } from './sms.js';
import { sendEmail } from './email.js';
import { sendWhatsAppCode } from './whatsapp.js';
import { isGhana } from './phone.js';
import { hash } from './session.js';

const CODE_MINUTES = 10;
const MAX_CODES_PER_HOUR = 5;
const MAX_CODES_PER_DAY = 10;
const WAIT_SECONDS = 30; // between two codes to the same number
const MAX_TRIES = 5;
const MAX_CODES_PER_IP_HOUR = 20; // one phone or computer asking for codes to many numbers
const NOT_SENT = {
  email: 'We could not send the email. Please try again in a few minutes.',
  sms: 'We could not send the SMS. Check the number, then try again in a few minutes.',
  whatsapp: 'We could not send a code by WhatsApp. Use an email instead, or try again later.',
};
const isDev = process.env.NODE_ENV !== 'production';

// send a 6-digit code: SMS to a Ghana number, WhatsApp to another country's, or email.
// returns { error, status } or { sent, via, devCode? }
export async function sendCode(phone, purpose) {
  // limits per number: one code every 30 seconds (unless the last one was used), 5 an hour, 10 a day
  const { rows: recent } = await query(
    `select count(*) filter (where created_at > now() - interval '1 hour')::int as hour, count(*)::int as day,
            count(*) filter (where created_at > now() - make_interval(secs => $2) and used_at is null)::int as just
       from login_codes where phone = $1 and created_at > now() - interval '1 day'`,
    [phone, WAIT_SECONDS],
  );
  const what = phone.includes('@') ? 'email' : 'number';
  if (recent[0].just) return { status: 429, error: 'A code was just sent. Use that one, or wait 30 seconds to ask for a new one.' };
  if (recent[0].hour >= MAX_CODES_PER_HOUR) return { status: 429, error: `Too many codes for this ${what}. Try again in an hour.` };
  if (recent[0].day >= MAX_CODES_PER_DAY) return { status: 429, error: `Too many codes for this ${what} today. Try again tomorrow.` };

  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
  const { rows: made } = await query("insert into login_codes (phone, purpose, code_hash, expires_at) values ($1, $2, $3, now() + make_interval(mins => $4)) returning id", [
    phone,
    purpose,
    hash(phone + ':' + code),
    CODE_MINUTES,
  ]);
  const text = `Your AGENTX code is ${code}. It works for ${CODE_MINUTES} minutes. Never share it.`;
  const via = phone.includes('@') ? 'email' : isGhana(phone) ? 'sms' : 'whatsapp';
  const sent =
    via === 'email' ? await sendEmail(phone, `${code} is your AGENTX code`, text) : via === 'whatsapp' ? await sendWhatsAppCode(phone, code) : await sendSms(phone, text);
  // not sent: say so, and drop the code so they can ask again straight away
  if (!sent) {
    await query('delete from login_codes where id = $1', [made[0]?.id]);
    return { status: 503, error: NOT_SENT[via] };
  }

  // while developing nothing real is sent, so the code comes back to show on screen
  return { sent: true, via, ...(isDev ? { devCode: code } : {}) };
}

// check a code and use it up; returns an error message, or '' when it's right
export async function checkCode(phone, purpose, code) {
  if (!/^\d{6}$/.test(String(code || ''))) return 'Enter the 6-digit code.';
  const { rows } = await query(
    'select id, code_hash, attempts, expires_at < now() as expired from login_codes where phone = $1 and purpose = $2 and used_at is null order by created_at desc limit 1',
    [phone, purpose],
  );
  const row = rows[0];
  if (!row || row.expired) return 'This code has expired. Ask for a new one.';
  if (row.attempts >= MAX_TRIES) return 'Too many wrong tries. Ask for a new code.';

  const given = Buffer.from(hash(phone + ':' + code));
  if (!crypto.timingSafeEqual(given, Buffer.from(row.code_hash))) {
    await query('update login_codes set attempts = attempts + 1 where id = $1', [row.id]);
    return 'That code is not right. Check it and try again.';
  }
  await query('update login_codes set used_at = now() where id = $1', [row.id]);
  return '';
}

// route guard for every request that sends a code: at most 20 an hour from one phone or computer, to any numbers.
// Live app only: while developing, the phone's requests come through the dev server, so every device looks the same.
// (kept in memory; fine for one server; with more servers it moves to the database or the cache)
const askedBy = new Map();
export function codeIpLimit(req, res, next) {
  if (isDev || req.method !== 'POST' || !(/\/code$/.test(req.path) || req.path === '/staff/sign-in')) return next();
  const now = Date.now();
  const times = (askedBy.get(req.ip) || []).filter((t) => now - t < 3600e3);
  if (times.length >= MAX_CODES_PER_IP_HOUR) return res.status(429).json({ error: 'Too many codes asked for from this device. Try again in an hour.' });
  times.push(now);
  askedBy.set(req.ip, times);
  if (askedBy.size > 5000) for (const [k, v] of askedBy) if (now - v[v.length - 1] > 3600e3) askedBy.delete(k);
  next();
}

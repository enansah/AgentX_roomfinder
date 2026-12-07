import crypto from 'node:crypto';
import { query } from '../db.js';
import { sendSms } from './sms.js';
import { hash } from './session.js';

const CODE_MINUTES = 10;
const MAX_CODES_PER_HOUR = 5;
const MAX_TRIES = 5;
const isDev = process.env.NODE_ENV !== 'production';

// send a 6-digit code by SMS; returns { error, status } or { sent, devCode? }
export async function sendCode(phone, purpose) {
  const { rows: recent } = await query("select count(*)::int as n from login_codes where phone = $1 and created_at > now() - interval '1 hour'", [phone]);
  if (recent[0].n >= MAX_CODES_PER_HOUR) return { status: 429, error: 'Too many codes for this number. Try again in an hour.' };

  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
  await query("insert into login_codes (phone, purpose, code_hash, expires_at) values ($1, $2, $3, now() + make_interval(mins => $4))", [
    phone,
    purpose,
    hash(phone + ':' + code),
    CODE_MINUTES,
  ]);
  await sendSms(phone, `Your AGENTX code is ${code}. It works for ${CODE_MINUTES} minutes. Never share it.`);

  // while developing there is no real SMS, so the code comes back to show on screen
  return { sent: true, ...(isDev ? { devCode: code } : {}) };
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
    return 'That code is not right. Check the SMS and try again.';
  }
  await query('update login_codes set used_at = now() where id = $1', [row.id]);
  return '';
}

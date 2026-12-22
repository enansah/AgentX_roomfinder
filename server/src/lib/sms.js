import { query } from '../db.js';
import { sendEmail } from './email.js';

// Sends a text message through the SMS provider named in SMS_PROVIDER (Arkesel for now).
// With no provider settings the message is printed in the server terminal instead, like email.
// A failed send is logged (number and reason only, never the text or the key) and never breaks the request.
const PROVIDER = (process.env.SMS_PROVIDER || '').toLowerCase();
const KEY = process.env.SMS_API_KEY || '';
const SENDER = (process.env.SMS_SENDER || 'AGENTX').slice(0, 11);
const SANDBOX = process.env.SMS_SANDBOX === 'true';
const WAIT_MS = 10000;

// 0244556677 or +233244556677 -> 233244556677 (the format Ghana providers want)
export function intlPhone(phone) {
  const p = String(phone || '').replace(/[\s+-]/g, '');
  if (/^0\d{9}$/.test(p)) return '233' + p.slice(1);
  return /^233\d{9}$/.test(p) ? p : null;
}

// one function per provider: each sends one text and throws with a short reason when it fails
const PROVIDERS = {
  // https://developers.arkesel.com (SMS V2 · Send SMS)
  async arkesel(to, text) {
    const url = process.env.SMS_API_URL || 'https://sms.arkesel.com/api/v2/sms/send';
    const body = { sender: SENDER, message: text, recipients: [to], ...(SANDBOX ? { sandbox: true } : {}) };
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'api-key': KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(WAIT_MS),
    });
    const out = await res.json().catch(() => ({}));
    if (!res.ok || out.status !== 'success') throw new Error(`Arkesel ${res.status}: ${out.message || 'not sent'}`);
  },
};

// Real texts go out only on the live site (NODE_ENV=production, as on Render), or when SMS_LIVE=true asks for them
// while developing. Otherwise texts print here and sign-in codes show on screen (the demo way), even with a key set.
const LIVE = process.env.NODE_ENV === 'production' || process.env.SMS_LIVE === 'true';
const send = LIVE && KEY && PROVIDERS[PROVIDER];
if (LIVE && PROVIDER && !send) console.warn(`[sms] ${KEY ? `Unknown SMS_PROVIDER "${PROVIDER}"` : 'SMS_API_KEY is missing'}, so texts print here instead.`);

// an account with no Ghana number (Google or email only, or a number abroad) gets the text by email instead
async function emailInstead(to, text) {
  let email = String(to || '').includes('@') ? to : null;
  if (!email && to) email = (await query('select email from users where phone = $1 and email is not null', [to])).rows[0]?.email;
  // a hostel student's email, from the ways they sign in
  if (!email && to) email = (await query('select email from student_logins where phone = $1 and email is not null', [to])).rows[0]?.email;
  if (!email) return false;
  return sendEmail(email, 'AGENTX', text);
}

// returns true when sent (or printed while developing), false when the provider refused or did not answer
export async function sendSms(phone, text) {
  if (!phone) return false;
  if (!/^(0|\+?233)\d{9}$/.test(String(phone).replace(/[\s-]/g, ''))) return emailInstead(phone, text);
  if (!send) {
    console.log(`[sms to ${phone}] ${text}`);
    return process.env.NODE_ENV !== 'production'; // on the live site, printing is not sending
  }
  const to = intlPhone(phone);
  if (!to) {
    console.error(`[sms] Not sent: "${phone}" is not a Ghana number.`);
    return false;
  }
  try {
    await send(to, text);
    return true;
  } catch (e) {
    const why = e.name === 'TimeoutError' ? `no answer in ${WAIT_MS / 1000}s` : e.message;
    console.error(`[sms] Not sent to ${to}: ${why}`);
    return false;
  }
}

import { query } from '../db.js';
import { sendCode, checkCode } from './codes.js';
import { codeTarget, codeReply } from './login.js';
import { sendSms } from './sms.js';
import { sendEmail } from './email.js';

// A code before changing where money is paid to, so an open phone or computer is not enough to send it somewhere else.
const TOO_NEW = 'Your number or email was changed less than 24 hours ago. To keep your money safe, try again tomorrow.';

// where the code goes: the email first, or the number (via 'phone'); never one added in the last 24 hours
async function wayFor(userId, via) {
  const { rows } = await query(
    `select case when phone_at is null or phone_at < now() - interval '1 day' then phone end as phone,
            case when email_at is null or email_at < now() - interval '1 day' then email end as email from users where id = $1`,
    [userId],
  );
  return rows[0]?.phone || rows[0]?.email ? codeTarget(rows[0], {}, via) : null;
}

// is the money already paid there? (row: the account's or hostel's payout columns)
export const samePayout = (row, p) =>
  row?.payout_kind === p.kind && row.payout_number === p.number && (row.payout_network || null) === p.network && (row.payout_bank || null) === p.bank;

// send the code: { error, status } or what the code screen shows
export async function sendPayoutCode(userId, via) {
  const t = await wayFor(userId, via);
  if (!t) return { status: 403, error: TOO_NEW };
  const out = await sendCode(t.to, 'payout');
  return out.error ? out : codeReply(out, t);
}

// check the code; returns an error message, or '' when it's right
export async function badPayoutCode(userId, via, code) {
  const t = await wayFor(userId, via);
  return t ? checkCode(t.to, 'payout', String(code || '').trim()) : TOO_NEW;
}

// tell people the place changed, by SMS and email, so a change they did not make is seen quickly
export function payoutNotice(people, what, p) {
  const to = p.kind === 'bank' ? p.bank + ' account' : { mtn: 'MTN', telecel: 'Telecel', at: 'AT' }[p.network] + ' MoMo number';
  const text = `AGENTX: the money for ${what} now goes to the ${to} ending ${p.number.slice(-4)}. If this was not you, sign out on all devices in your account and chat with us in Help.`;
  const all = new Set(people.flatMap((x) => [x.phone, x.email]).filter(Boolean));
  return Promise.all([...all].map((x) => (x.includes('@') ? sendEmail(x, 'Where your money is paid was changed', text) : sendSms(x, text)))).catch((e) =>
    console.error('payout notice:', e.message),
  );
}

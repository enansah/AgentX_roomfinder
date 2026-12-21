import { query } from '../db.js';
import { cleanLogin, maskTo } from './phone.js';

// What was typed in the sign-in box: a phone number (any country) or an email. Shared by Homes and Hostels sign-in.
export const BAD_LOGIN = 'Enter your phone number or email.';
export const loginOf = (body) => cleanLogin(body?.login ?? body?.phone);

// the account that uses this number or email
export async function userByLogin(l) {
  if (!l) return null;
  const { rows } = l.email
    ? await query('select id, phone, email from users where lower(email) = $1', [l.email])
    : await query('select id, phone, email from users where phone = $1', [l.phone]);
  return rows[0] || null;
}

// where the code goes: the email first, or the number when they tapped "Try a different way" (via 'phone').
// { to, way: 'email'|'phone', other: the way to switch to, when the account has both }
export function codeTarget(user, l, via) {
  const email = user?.email,
    phone = user?.phone;
  if (!email && !phone) return { to: l.email || l.phone, way: l.email ? 'email' : 'phone', other: null };
  const way = (via === 'phone' && phone) || !email ? 'phone' : 'email';
  return { to: way === 'email' ? email : phone, way, other: email && phone ? (way === 'email' ? 'phone' : 'email') : null };
}

// what a code answer carries back: how it went, where (hidden in part), and the other way to try
export const codeReply = (out, t) => ({ ...out, to: maskTo(t.to), way: t.way, other: t.other });

// Ghana phone numbers: 10 digits starting with 0, e.g. 0244556677.
// Turns "024 455 6677" or "+233244556677" into "0244556677", or returns null if it isn't valid.
export function cleanPhone(input) {
  let p = String(input || '').replace(/[\s-]/g, '');
  if (p.startsWith('+233')) p = '0' + p.slice(4);
  else if (p.startsWith('233') && p.length === 12) p = '0' + p.slice(3);
  return /^0[235]\d{8}$/.test(p) ? p : null;
}

// Any country's number: a Ghana number as above, or +<country code><number> (8 to 15 digits), e.g. "+44 7700 900123" -> "+447700900123"
export function cleanAnyPhone(input) {
  const gh = cleanPhone(input);
  if (gh) return gh;
  const p = String(input || '').replace(/[\s()-]/g, '');
  return /^\+[1-9]\d{7,14}$/.test(p) && !p.startsWith('+233') ? p : null;
}

// true for a Ghana number (SMS codes), false for another country's (WhatsApp codes)
export const isGhana = (phone) => /^0\d{9}$/.test(String(phone || ''));

// a real-looking email, in small letters, or null
export function cleanEmail(input) {
  const e = String(input || '')
    .trim()
    .toLowerCase();
  return e.length <= 120 && /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(e) ? e : null;
}

// what someone typed to sign in: { email } or { phone }, or null when it's neither
export function cleanLogin(input) {
  if (String(input || '').includes('@')) {
    const email = cleanEmail(input);
    return email ? { email } : null;
  }
  const phone = cleanAnyPhone(input);
  return phone ? { phone } : null;
}

// a number or email with most of it hidden, for "send the code to" choices: 024••••567, ma••••@gmail.com
export function maskTo(to) {
  const s = String(to || '');
  if (s.includes('@')) {
    const [name, host] = s.split('@');
    return name.slice(0, 2) + '••••@' + host;
  }
  return s.slice(0, s.startsWith('+') ? 4 : 3) + '••••' + s.slice(-3);
}

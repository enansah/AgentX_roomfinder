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

const send = KEY && PROVIDERS[PROVIDER];
if (PROVIDER && !send) console.warn(`[sms] ${KEY ? `Unknown SMS_PROVIDER "${PROVIDER}"` : 'SMS_API_KEY is missing'}, so texts print here instead.`);

// returns true when sent (or printed), false when the provider refused or did not answer
export async function sendSms(phone, text) {
  if (!send) {
    console.log(`[sms to ${phone}] ${text}`);
    return true;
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

// Sends sign-in codes by WhatsApp to numbers outside Ghana, through Meta's WhatsApp Cloud API.
// The message is an approved "authentication" template whose one value is the code.
// Settings: WHATSAPP_TOKEN, WHATSAPP_PHONE_ID, WHATSAPP_TEMPLATE (default agentx_code), WHATSAPP_LANG (default en).
// With no settings, or while developing, the message is printed in the server terminal instead, like SMS.
const TOKEN = process.env.WHATSAPP_TOKEN || '';
const PHONE_ID = process.env.WHATSAPP_PHONE_ID || '';
const TEMPLATE = process.env.WHATSAPP_TEMPLATE || 'agentx_code';
const LANG = process.env.WHATSAPP_LANG || 'en';
const LIVE = (process.env.NODE_ENV === 'production' || process.env.WHATSAPP_LIVE === 'true') && TOKEN && PHONE_ID;
const WAIT_MS = 10000;

// returns true when sent (or printed while developing), false when Meta refused or did not answer
export async function sendWhatsAppCode(phone, code) {
  // the live site before WhatsApp is set up: not sent (and no code in the logs)
  if (!LIVE && process.env.NODE_ENV === 'production') {
    console.error('[whatsapp] Not sent: WHATSAPP_TOKEN or WHATSAPP_PHONE_ID is missing.');
    return false;
  }
  if (!LIVE) {
    console.log(`[whatsapp to ${phone}] Your AGENTX code is ${code}.`);
    return true;
  }
  const to = String(phone).replace(/\D/g, '');
  // https://developers.facebook.com/docs/whatsapp/business-management-api/authentication-templates
  const body = {
    messaging_product: 'whatsapp',
    to,
    type: 'template',
    template: {
      name: TEMPLATE,
      language: { code: LANG },
      components: [
        { type: 'body', parameters: [{ type: 'text', text: code }] },
        { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: code }] },
      ],
    },
  };
  try {
    const res = await fetch(`https://graph.facebook.com/v21.0/${PHONE_ID}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(WAIT_MS),
    });
    if (res.ok) return true;
    const out = await res.json().catch(() => ({}));
    console.error(`[whatsapp] Not sent to +${to}: ${res.status} ${out.error?.message || ''}`);
  } catch (e) {
    console.error(`[whatsapp] Not sent to +${to}: ${e.name === 'TimeoutError' ? 'no answer' : e.message}`);
  }
  return false;
}

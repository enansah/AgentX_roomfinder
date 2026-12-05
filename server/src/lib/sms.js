// Sends a text message. No SMS provider is connected yet, so while developing
// the message is printed in the server terminal instead.
// Later this goes on the pg-boss job queue and calls the real SMS provider.
export async function sendSms(phone, text) {
  console.log(`[sms to ${phone}] ${text}`);
}

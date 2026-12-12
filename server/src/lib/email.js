// Sends an email. No email provider is connected yet, so while developing
// the email is printed in the server terminal instead (and the staff site shows invite codes on screen).
// Before going live this calls a real email provider, on the pg-boss job queue.
export async function sendEmail(to, subject, text) {
  console.log(`[email to ${to}] ${subject}\n${text}`);
}

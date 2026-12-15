import nodemailer from 'nodemailer';

// Sends an email over SMTP: Gmail while testing, Resend or Brevo when live (only the settings change).
// With no SMTP settings the email is printed in the server terminal instead (and the staff site shows invite codes on screen).
const { SMTP_HOST, SMTP_USER, SMTP_PASS, SUPPORT_EMAIL } = process.env;
const PORT = Number(process.env.SMTP_PORT) || 465;
const FROM = process.env.MAIL_FROM || `AGENTX <${SMTP_USER}>`;

// one connection setup for the whole server, made only when the settings are there
const mailer =
  SMTP_HOST && SMTP_USER && SMTP_PASS
    ? nodemailer.createTransport({ host: SMTP_HOST, port: PORT, secure: PORT === 465, auth: { user: SMTP_USER, pass: SMTP_PASS } })
    : null;

// returns true when sent (or printed); a failed send is logged and never breaks the request
export async function sendEmail(to, subject, text) {
  if (!mailer) {
    console.log(`[email to ${to}] ${subject}\n${text}`);
    return true;
  }
  try {
    await mailer.sendMail({ from: FROM, to, subject, text, ...(SUPPORT_EMAIL ? { replyTo: SUPPORT_EMAIL } : {}) });
    return true;
  } catch (e) {
    console.error(`[email to ${to}] could not send "${subject}": ${e.message}`);
    return false;
  }
}

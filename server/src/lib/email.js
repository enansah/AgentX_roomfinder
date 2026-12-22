import nodemailer from 'nodemailer';

// Sends an email over SMTP: Gmail while testing, Resend or Brevo when live (only the settings change).
// With no SMTP settings the email is printed in the server terminal instead (and the staff site shows invite codes on screen).
const { SMTP_HOST, SMTP_USER, SMTP_PASS, SUPPORT_EMAIL } = process.env;
// Render's free plan blocks ports 25, 465 and 587, so the live site uses Brevo's 2525
const PORT = Number(process.env.SMTP_PORT) || 465;
// quote marks pasted around the address on the host would make it unreadable, so they are dropped
const FROM = (process.env.MAIL_FROM || '').trim().replace(/^(['"])(.*)\1$/, '$2') || `AGENTX <${SMTP_USER}>`;

const WAIT_MS = 10000; // a blocked port gives up after 10 seconds instead of 2 minutes

// one connection setup for the whole server, made only when the settings are there (always encrypted)
const mailer =
  SMTP_HOST && SMTP_USER && SMTP_PASS
    ? nodemailer.createTransport({
        host: SMTP_HOST,
        port: PORT,
        secure: PORT === 465,
        requireTLS: PORT !== 465,
        auth: { user: SMTP_USER, pass: SMTP_PASS },
        connectionTimeout: WAIT_MS,
        greetingTimeout: WAIT_MS,
      })
    : null;

// returns true when sent (or printed while developing); a failed send is logged (codes hidden) and never breaks the request
export async function sendEmail(to, subject, text) {
  if (!mailer) {
    console.log(`[email to ${to}] ${subject}\n${text}`);
    return process.env.NODE_ENV !== 'production'; // on the live site, printing is not sending
  }
  try {
    await mailer.sendMail({ from: FROM, to, subject, text, ...(SUPPORT_EMAIL ? { replyTo: SUPPORT_EMAIL } : {}) });
    return true;
  } catch (e) {
    console.error(`[email to ${to}] could not send "${subject.replace(/\d{6}/, '******')}": ${e.message}`);
    return false;
  }
}

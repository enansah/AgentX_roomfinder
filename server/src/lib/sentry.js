import * as Sentry from '@sentry/node';

// Error tracking (sentry.io): on only when SENTRY_DSN is set, so it is off while developing.
// Nothing personal leaves the server: no IP addresses, cookies, sign-in headers, request bodies, user details,
// log lines or message text; phone numbers and emails inside error messages are blanked out.
const DSN = process.env.SENTRY_DSN;
export const sentryOn = !!DSN;

// blank out phone numbers and email addresses in a piece of text
const blank = (s) =>
  typeof s === 'string' ? s.replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[email]').replace(/(\+?233|0)\d{9}\b/g, '[phone]').replace(/\b\d{9,}\b/g, '[number]') : s;

function scrub(event) {
  delete event.user;
  delete event.breadcrumbs;
  delete event.server_name;
  if (event.request) {
    // only the method and the path, without the ?query part
    event.request = { method: event.request.method, url: String(event.request.url || '').split('?')[0] };
  }
  event.message = blank(event.message);
  for (const ex of event.exception?.values || []) ex.value = blank(ex.value);
  if (event.extra) delete event.extra;
  return event;
}

if (sentryOn) {
  Sentry.init({
    dsn: DSN,
    environment: process.env.NODE_ENV || 'development',
    release: process.env.RENDER_GIT_COMMIT || undefined,
    sendDefaultPii: false,
    tracesSampleRate: 0, // errors only, no performance tracing
    maxBreadcrumbs: 0,
    beforeBreadcrumb: () => null,
    beforeSend: scrub,
  });
}

// send one error (from the error handler or a background job)
export function report(err) {
  if (sentryOn) Sentry.captureException(err);
}

export { scrub as _scrub };

// Error tracking (sentry.io) for the app in the browser: on only when VITE_SENTRY_DSN is set when building,
// and loaded only then, so it adds nothing to the app otherwise. Nothing personal is sent: no user details,
// cookies, page text, typed values or log lines; phone numbers and emails in error messages are blanked out.
const DSN = import.meta.env.VITE_SENTRY_DSN;

const blank = (s) =>
  typeof s === 'string' ? s.replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[email]').replace(/(\+?233|0)\d{9}\b/g, '[phone]').replace(/\b\d{9,}\b/g, '[number]') : s;

function scrub(event) {
  delete event.user;
  delete event.breadcrumbs;
  delete event.extra;
  if (event.request) event.request = { url: String(event.request.url || '').split(/[?#]/)[0] };
  event.message = blank(event.message);
  for (const ex of event.exception?.values || []) ex.value = blank(ex.value);
  return event;
}

let sentry = null; // the loaded module, once it is on

// send an error React caught (a page that broke while drawing); does nothing when Sentry is off
export function reportError(err) {
  sentry?.captureException(err);
}

export function startSentry() {
  if (!DSN) return;
  import('@sentry/react')
    .then((Sentry) =>
      (sentry = Sentry).init({
        dsn: DSN,
        environment: import.meta.env.MODE,
        sendDefaultPii: false,
        tracesSampleRate: 0,
        maxBreadcrumbs: 0,
        beforeBreadcrumb: () => null,
        beforeSend: scrub,
      }),
    )
    .catch(() => {});
}

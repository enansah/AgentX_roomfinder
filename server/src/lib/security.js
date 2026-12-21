import crypto from 'node:crypto';
import fs from 'node:fs';
import express from 'express';
import helmet from 'helmet';

// Security headers (helmet) for the API and the live app.
// - safe headers, always on: no framing by other sites, no file-type guessing, a short referrer, https only (live site)
// - the content security policy (which outside places the page may load from) only REPORTS by default: the browser
//   notes what it would block and the server logs it, but nothing is blocked. Once the logs stay quiet, set
//   CSP_ENFORCE=1 on the host to make it block.
const ENFORCE = process.env.CSP_ENFORCE === '1';
const LIVE = process.env.NODE_ENV === 'production';

// the places the app loads from; add here when the app starts using a new one
export const SOURCES = {
  tiles: ['https://tile.openstreetmap.org', 'https://server.arcgisonline.com', 'https://ibasemaps-api.arcgis.com'],
  files: ['https://res.cloudinary.com'], // photos, ID files, agreements, voice notes
  fonts: ['https://fonts.googleapis.com', 'https://fonts.gstatic.com'],
  pay: ['https://js.paystack.co', 'https://checkout.paystack.com', 'https://api.paystack.co'], // only if Paystack's page is ever opened in the app
};

// the small script in index.html that sets light or dark before the page draws: allowed by its fingerprint
function inlineHashes(indexHtml) {
  try {
    const html = fs.readFileSync(indexHtml, 'utf8');
    return [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(
      (m) => `'sha256-${crypto.createHash('sha256').update(m[1]).digest('base64')}'`,
    );
  } catch {
    return [];
  }
}

export function cspDirectives(indexHtml) {
  const S = SOURCES;
  return {
    'default-src': ["'self'"],
    'script-src': ["'self'", ...inlineHashes(indexHtml), 'https://js.paystack.co', 'https://accounts.google.com/gsi/client'], // Paystack, Continue with Google
    'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com', 'https://accounts.google.com/gsi/style'], // the map and React set styles on elements
    'font-src': ["'self'", 'data:', 'https://fonts.gstatic.com'],
    'img-src': ["'self'", 'data:', 'blob:', ...S.tiles, ...S.files],
    'media-src': ["'self'", 'data:', 'blob:', ...S.files], // voice notes, ringtones
    'connect-src': ["'self'", 'wss:', 'ws:', ...S.files, ...S.tiles, 'https://api.paystack.co', 'https://accounts.google.com/gsi/', 'https://*.ingest.sentry.io', 'https://*.ingest.de.sentry.io', 'https://*.ingest.us.sentry.io'], // the API, live chat and calls, error reports (Sentry)
    'frame-src': ["'self'", 'https://checkout.paystack.com', 'https://accounts.google.com/gsi/'],
    'worker-src': ["'self'", 'blob:'], // the phone alerts worker
    'manifest-src': ["'self'"],
    'object-src': ["'none'"],
    'base-uri': ["'self'"],
    'form-action': ["'self'"],
    'frame-ancestors': ["'self'"],
    'report-uri': ['/api/csp-report'],
    // the live site, once blocking: load nothing over plain http
    ...(LIVE && ENFORCE ? { 'upgrade-insecure-requests': [] } : {}),
  };
}

export function useSecurity(app, indexHtml) {
  app.use(
    helmet({
      contentSecurityPolicy: { useDefaults: false, reportOnly: !ENFORCE, directives: cspDirectives(indexHtml) },
      crossOriginEmbedderPolicy: false, // would stop map tiles and Cloudinary files from loading
      crossOriginResourcePolicy: { policy: 'cross-origin' }, // the staff and partners addresses use the same files
      crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' }, // directions and WhatsApp open in new tabs
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
      frameguard: { action: 'sameorigin' },
      strictTransportSecurity: LIVE ? { maxAge: 15552000 } : false, // 180 days; never while developing on http
    }),
  );

  // POST /api/csp-report: what the browser would have blocked, in the server log (at most 30 a minute)
  let n = 0;
  let since = Date.now();
  app.post('/api/csp-report', express.json({ type: ['application/csp-report', 'application/json', 'application/reports+json'], limit: '20kb' }), (req, res) => {
    if (Date.now() - since > 60e3) (n = 0), (since = Date.now());
    const r = req.body?.['csp-report'] || req.body?.[0]?.body || req.body || {};
    if (++n <= 30)
      console.warn(
        `[csp${ENFORCE ? '' : ' report-only'}] ${r['violated-directive'] || r.effectiveDirective || '?'} blocked ${r['blocked-uri'] || r.blockedURL || '?'} on ${(r['document-uri'] || r.documentURL || '').replace(/\?.*/, '')}`,
      );
    res.status(204).end();
  });
}

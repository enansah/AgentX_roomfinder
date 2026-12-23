import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import { report } from './lib/sentry.js';
import health from './routes/health.js';
import site from './routes/site.js';
import auth from './routes/auth.js';
import landlordRooms from './routes/landlordRooms.js';
import roomAsks, { house } from './routes/roomAsks.js';
import account from './routes/account.js';
import uploads, { UPLOAD_DIR } from './routes/uploads.js';
import verify from './routes/verify.js';
import tenants from './routes/tenants.js';
import plan from './routes/plan.js';
import payments from './routes/payments.js';
import rooms from './routes/rooms.js';
import reviews from './routes/reviews.js';
import route from './routes/route.js';
import ai from './routes/ai.js';
import requests from './routes/requests.js';
import join from './routes/join.js';
import rent from './routes/rent.js';
import receipts from './routes/receipts.js';
import repairs from './routes/repairs.js';
import chats from './routes/chats.js';
import calls from './routes/calls.js';
import hostels from './routes/hostels.js';
import student from './routes/student.js';
import staff from './routes/staff.js';
import staffReports from './routes/staffReports.js';
import staffChat from './routes/staffChat.js';
import staffMoney from './routes/staffMoney.js';
import staffMarketers from './routes/staffMarketers.js';
import partners from './routes/partners.js';
import staffPay from './routes/staffPay.js';
import staffIds from './routes/staffIds.js';
import help from './routes/help.js';
import push from './routes/push.js';
import devices from './routes/devices.js';
import files from './routes/files.js';
import hostelChat from './routes/hostelChat.js';
import { startRealtime } from './lib/realtime.js';
import { codeIpLimit } from './lib/codes.js';
import { startJobs } from './lib/hostelPlan.js';
import { useSecurity } from './lib/security.js';
import { seoFiles, sendPage } from './lib/seo.js';

const app = express();
// the live app runs behind the host's proxy: read the real device address from it (for the code limits)
if (process.env.NODE_ENV === 'production') app.set('trust proxy', 1);
// API_PORT while developing (PORT is often set by other tools). Hosting services set PORT in production.
const PORT = Number(process.env.API_PORT || (process.env.NODE_ENV === 'production' && process.env.PORT)) || 5000;
const CLIENT_URL = process.env.CLIENT_URL || 'http://localhost:5173';
// the app's addresses: the main one, and the staff and Partners sites' own once they have them (STAFF_URL, PARTNERS_URL)
const ORIGINS = [CLIENT_URL, process.env.STAFF_URL, process.env.PARTNERS_URL].filter(Boolean).map((u) => u.replace(/\/$/, ''));

// security headers; the content security policy only reports until CSP_ENFORCE=1 (see lib/security.js)
useSecurity(app, path.resolve(import.meta.dirname, '../../client/dist/index.html'));

// let the React app call the API, and read JSON request bodies
app.use(cors({ origin: ORIGINS, credentials: true }));
// the staff and partners addresses, and the API's own answers, are never listed by search engines
app.use((req, res, next) => {
  if (/^(staff|partners)\./.test(req.hostname) || req.path.startsWith('/api/')) res.set('X-Robots-Tag', 'noindex, nofollow');
  next();
});
// the payment provider's webhook needs the raw body, so it goes before the JSON reader
app.use('/api/payments', payments);
app.use(express.json({ limit: '1mb' }));

// API routes (each page's routes get added here)
// limit how many codes one phone or computer can ask for
app.use('/api', codeIpLimit);
app.use('/api/health', health);
app.use('/api/site', site);
app.use('/api/auth', auth);
app.use('/api/landlord/rooms', landlordRooms);
app.use('/api/landlord/asks', roomAsks);
app.use('/api/house', house);
app.use('/api/account', account);
app.use('/api/uploads', uploads);
app.use('/api/verify', verify);
app.use('/api/landlord/tenants', tenants);
app.use('/api/landlord/plan', plan);
app.use('/api/rooms', rooms);
app.use('/api/reviews', reviews);
app.use('/api/route', route);
app.use('/api/ai', ai);
app.use('/api/landlord/requests', requests);
app.use('/api/join', join);
app.use('/api/rent', rent);
app.use('/api/receipts', receipts);
app.use('/api/repairs', repairs);
app.use('/api/chats', chats);
app.use('/api/calls', calls);
app.use('/api/hostels', hostels);
app.use('/api/student', student);
app.use('/api/staff', staff);
app.use('/api/staff', staffReports);
app.use('/api/staff', staffChat);
app.use('/api/staff', staffMoney);
app.use('/api/staff', staffMarketers);
app.use('/api/partners', partners);
app.use('/api/staff', staffPay);
app.use('/api/staff', staffIds);
app.use('/api/help', help);
app.use('/api/push', push);
app.use('/api/devices', devices);
app.use('/api/files', files);
app.use('/api/hostel-chat', hostelChat);

// uploaded photos and agreements (moves to cloud storage before going live)
app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '30d', immutable: true }));

// anything else under /api is unknown
app.use('/api', (req, res) => res.status(404).json({ error: 'This is no longer here. Go back and try again.' }));

// robots.txt and sitemap.xml for search engines (they come before the built app's own files)
app.use(seoFiles);

// The live site (NODE_ENV=production, as on Render) is one service: this server also sends the built React app
// (client/dist, from "npm run build"). The main, staff. and partners. addresses all get the same app, which picks
// its site from the address. While developing, Vite serves the app instead.
const DIST = path.resolve(import.meta.dirname, '../../client/dist');
if (process.env.NODE_ENV === 'production' && fs.existsSync(path.join(DIST, 'index.html'))) {
  // files in assets/ have a hash in their name, so they can be kept for a year; everything else is checked each time
  app.use(
    express.static(DIST, {
      index: false,
      setHeaders: (res, file) =>
        res.set('Cache-Control', /[\\/]assets[\\/]/.test(file) ? 'public, max-age=31536000, immutable' : 'no-cache'),
    }),
  );
  // a script or style from an older version is gone: say so, instead of sending the page in its place
  app.use('/assets', (req, res) => res.status(404).set('Cache-Control', 'no-store').type('text').send('Not found'));
  // any other page address (/hostels, /staff/…) opens the app, which shows the page; each page gets its own
  // link-preview tags (title, text and picture) for WhatsApp, Facebook and search engines
  app.get(/^\/(?!api(\/|$)|uploads\/|private\/)/, sendPage(path.join(DIST, 'index.html')));
}

// errors thrown in routes end up here
app.use((err, req, res, next) => {
  // plain words for the common cases: too big to send, or a broken request
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'That is too big to send. Make it shorter or use a smaller photo.' });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Something went wrong. Try again.' });
  // a value the database can't read as a number or date (bad IDs in addresses are caught earlier, in lib/ids.js)
  if (err.code === '22P02' || err.code === '22003' || err.code === '22007' || err.code === '22008') return res.status(400).json({ error: 'Something in that is not right. Check it and try again.' });
  console.error(err);
  report(err); // error tracking, when SENTRY_DSN is set
  res.status(500).json({ error: 'Something went wrong on our side. Try again.' });
});

// one server for the API and the live socket (chat and calls)
const server = http.createServer(app);
startRealtime(server, ORIGINS);
server.listen(PORT, () => console.log(`AGENTX server on http://localhost:${PORT}`));
// background jobs (the job queue lives in the same database)
startJobs().catch((e) => console.error('job queue did not start:', e.message));

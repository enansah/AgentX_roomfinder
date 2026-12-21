import { Router } from 'express';
import { currentUser } from '../lib/session.js';
import { currentGuest } from '../lib/hostelChat.js';

// Network help for the free internet calls. STUN lets two phones find each other; when a mobile network blocks
// the direct path, the call's voice goes through a TURN relay instead (Cloudflare's, when its key is set).
// The relay key's secret stays on the server: phones only get short-lived passwords from Cloudflare.
const router = Router();
// signed-in people, and students chatting with a hostel as guests
router.use(async (req, res, next) => ((await currentUser(req)) || (await currentGuest(req)) ? next() : res.status(401).json({ error: 'Please sign in first.' })));

const { CLOUDFLARE_TURN_KEY_ID: KEY_ID, CLOUDFLARE_TURN_API_TOKEN: KEY_TOKEN } = process.env;
const STUN = [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] }];
const TTL = 6 * 3600; // each relay password works for 6 hours
const REFRESH = 3600; // a fresh one is asked for when less than 1 hour is left

// one set of relay passwords for everyone, renewed before it runs out (so Cloudflare is asked a few times a day)
let cached = null; // { iceServers, until }
let asking = null;
async function relay() {
  if (cached && cached.until - Date.now() > REFRESH * 1000) return cached;
  asking ||= (async () => {
    try {
      const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(KEY_ID)}/credentials/generate-ice-servers`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${KEY_TOKEN}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ttl: TTL }),
        signal: AbortSignal.timeout(5000),
      });
      if (!r.ok) throw new Error('status ' + r.status);
      const d = await r.json();
      const list = Array.isArray(d.iceServers) ? d.iceServers : d.iceServers ? [d.iceServers] : [];
      if (!list.length) throw new Error('no servers in the answer');
      cached = { iceServers: list, until: Date.now() + TTL * 1000 };
    } catch (e) {
      console.error('[calls] the Cloudflare relay did not answer:', e.message);
      // an older set that still works is better than none
      if (!(cached && cached.until > Date.now() + 60_000)) cached = null;
    } finally {
      asking = null;
    }
    return cached;
  })();
  return asking;
}

// GET /api/calls/ice: the servers a call uses to connect (relay passwords included when the relay is set up)
router.get('/ice', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const r = KEY_ID && KEY_TOKEN ? await relay() : null;
  if (!r) return res.json({ iceServers: STUN, relay: false, ttl: 600 });
  res.json({ iceServers: r.iceServers, relay: true, ttl: Math.max(60, Math.floor((r.until - Date.now()) / 1000) - REFRESH) });
});

export default router;

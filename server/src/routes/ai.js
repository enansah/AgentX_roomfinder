import { Router } from 'express';
import { aiChat, aiReady } from '../lib/ai.js';

// The hostel search's AI: it turns how a student says it ("abeg 4 in a room near legon, my money be 5k")
// into the plain words the search already understands. The phone does the searching itself.
const router = Router();

const SYSTEM = `You rewrite a Ghanaian student's hostel search into one short plain English phrase.
Use only these parts, and only those the student asked for:
- the school or town as they named it (keep names and abbreviations like KNUST, UG, Legon, UCC as written; fix obvious misspellings)
- room size as "single room" or "N in a room" (N from 1 to 6)
- budget per bed as "under N" in cedis (5k = 5000)
- "free beds" if they want a bed that is free now
- "cheapest" if they want cheap or the lowest price
Reply with the phrase only, no quotes. If it is not about finding a hostel, reply: none`;

// the Homes map: a renter describing a room
const ROOMS = `You rewrite a Ghanaian renter's room search into one short plain English phrase.
Use only these parts, and only those the renter asked for:
- room type: "single room", "chamber and hall", "self-contained" or "2 bedroom"
- the area, town or region as they named it (fix obvious misspellings)
- budget as "under N cedis" per month (1k = 1000; if they give a yearly amount, keep it and add "per year")
- "tap in the room" or "water" if they want water
- "own meter" or "shared meter" for electricity
- "en suite" if they want their own bathroom or toilet
- "own kitchen" or "kitchen"
- "landlord lives there" or "landlord not living there"
- "near hospital", "near school", "near trotro station" or "near market"
Reply with the phrase only, no quotes. If it is not about renting a room, reply: none`;

// a small limit per address, so nobody uses up the free models
const hits = new Map();
const tooMany = (ip) => {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < 10 * 60 * 1000);
  list.push(now);
  hits.set(ip, list);
  if (hits.size > 5000) hits.clear();
  return list.length > 30;
};

// POST /api/ai/find { text, kind: 'hostels' | 'rooms' } → { phrase } (null when the AI is not set up, busy or unsure: the phone uses its own rules)
router.post('/find', async (req, res) => {
  const text = String(req.body?.text || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200);
  if (!text || !aiReady() || tooMany(req.ip)) return res.json({ phrase: null });
  const a = await aiChat(req.body?.kind === 'rooms' ? ROOMS : SYSTEM, text);
  const phrase = a?.text?.replace(/^["'`]+|["'`.]+$/g, '').slice(0, 160) || null;
  res.json({ phrase: phrase && !/^none$/i.test(phrase) ? phrase : null, by: a?.by });
});

export default router;

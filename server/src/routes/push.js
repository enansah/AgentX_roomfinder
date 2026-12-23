import { Router } from 'express';
import { currentUser } from '../lib/session.js';
import { currentStudent } from '../lib/studentSession.js';
import { currentStaff } from '../lib/staffSession.js';
import { currentMarketer } from '../lib/marketerSession.js';
import { currentGuest } from '../lib/hostelChat.js';
import { deviceOf } from '../lib/devices.js';
import { dropPush, hasPush, hostelSender, pushKey, savePush, sendPush } from '../lib/push.js';

// Phone alerts: the switch in the "Phone alerts" cards turns them on or off for this phone.
// as: whose page it is ('user' for app accounts and hostel managers, 'student', 'staff', 'marketer', 'guest' for a student chatting with a hostel)
const router = Router();

const FIND = {
  user: (req) => currentUser(req),
  student: (req) => currentStudent(req),
  staff: (req) => currentStaff(req),
  marketer: (req) => currentMarketer(req),
  guest: (req) => currentGuest(req),
};
// the signed-in owner for "as", or an answer already sent
async function ownerOf(req, res) {
  const as = String(req.body?.as || req.query.as || '');
  if (!FIND[as]) return res.status(400).json({ error: 'Which page is this for?' }), null;
  const who = await FIND[as](req);
  if (!who) return res.status(401).json({ error: 'Please sign in first.' }), null;
  return { kind: as, id: who.id, hostelId: as === 'student' ? who.hostel_id : null };
}

// GET /api/push/key: the public key phones need to turn alerts on (null: alerts aren't set up on this server yet)
router.get('/key', (req, res) => res.json({ key: pushKey() }));

// GET /api/push/state?as=user&endpoint=…: are alerts on for this phone
router.get('/state', async (req, res) => {
  const o = await ownerOf(req, res);
  if (!o) return;
  res.json({ on: await hasPush(o.kind, o.id, req.query.endpoint, deviceOf(req)) });
});

// POST /api/push/on { as, sub }: save this phone's alert address
router.post('/on', async (req, res) => {
  if (!pushKey()) return res.status(503).json({ error: 'Alerts are not set up on AGENTX yet.' });
  const o = await ownerOf(req, res);
  if (!o) return;
  try {
    if (!(await savePush(o.kind, o.id, req.body.sub, req.headers['user-agent'], deviceOf(req)))) return res.status(400).json({ error: 'This device could not turn alerts on.' });
  } catch (e) {
    if (e.code === '42P01') return res.status(503).json({ error: 'Alerts are not set up on AGENTX yet.' });
    throw e;
  }
  res.json({ on: true });
});

// POST /api/push/off { endpoint }: stop alerts on this phone
router.post('/off', async (req, res) => {
  await dropPush(req.body?.endpoint);
  res.json({ on: false });
});

// POST /api/push/test { as }: a test alert to this person's phones (a student's comes from their hostel, as its alerts do)
router.post('/test', async (req, res) => {
  const o = await ownerOf(req, res);
  if (!o) return;
  const from = o.hostelId ? await hostelSender(o.hostelId) : undefined;
  const n = await sendPush(o.kind, o.id, { from, title: 'AGENTX', body: 'Phone alerts are on. This is how they look.', url: req.body?.url || '/', tag: 'test' });
  if (!n) return res.status(400).json({ error: 'No phone got it. Turn alerts on first, then try again.' });
  res.json({ sent: n });
});

export default router;

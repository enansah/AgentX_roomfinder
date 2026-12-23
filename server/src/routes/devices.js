import { Router } from 'express';
import { currentUser, hash, readCookie } from '../lib/session.js';
import { currentStudent } from '../lib/studentSession.js';
import { currentMarketer } from '../lib/marketerSession.js';
import { endDevice, listDevices, newDevices, seenNew } from '../lib/devices.js';

// Your devices: where this account is signed in, signing one out, and "New sign-in" notes.
// as: 'user' (landlords, renters and hostel managers), 'student' or 'marketer'
const router = Router();
const FIND = {
  user: [currentUser, 'agx_sid'],
  student: [currentStudent, 'agx_stu'],
  marketer: [currentMarketer, 'agx_mk'],
};

// who is asking, on every route here
router.use(async (req, res, next) => {
  const as = String(req.query.as || 'user');
  if (!Object.hasOwn(FIND, as)) return res.status(400).json({ error: 'Which page is this for?' });
  const [find, cookie] = FIND[as];
  const who = await find(req, res);
  if (!who) return res.status(401).json({ error: 'Please sign in first.' });
  req.dev = { kind: as, id: who.id, token: hash(readCookie(req, cookie)) };
  next();
});

// GET /api/devices?as=user: the devices signed in now
router.get('/', async (req, res) => res.json({ devices: await listDevices(req.dev.kind, req.dev.id, req.dev.token) }));

// GET /api/devices/new?as=user: new sign-ins this device hasn't been told about
router.get('/new', async (req, res) => res.json({ list: await newDevices(req.dev.kind, req.dev.id, req.dev.token) }));

// POST /api/devices/new/:id?as=user: seen, don't show it again on this device
router.post('/new/:id', async (req, res) => {
  if (!/^\d{1,18}$/.test(req.params.id)) return res.status(400).json({ error: 'This is no longer here.' });
  const mine = (await newDevices(req.dev.kind, req.dev.id, req.dev.token)).some((d) => String(d.id) === req.params.id);
  if (mine) await seenNew(req.dev.kind, req.dev.token, req.params.id);
  res.json({ ok: true });
});

// DELETE /api/devices/:id?as=user: sign that device out
router.delete('/:id', async (req, res) => {
  if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) return res.status(400).json({ error: 'This device is already signed out.' });
  await endDevice(req.dev.kind, req.dev.id, req.params.id, req.dev.token); // already out is fine: the list shows it gone
  res.json({ devices: await listDevices(req.dev.kind, req.dev.id, req.dev.token) });
});

export default router;

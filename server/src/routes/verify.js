import { Router } from 'express';
import { query } from '../db.js';
import { requireUser } from '../lib/session.js';
import { autoPass, tellReviewers } from '../lib/idcheck.js';

const router = Router();
router.use(requireUser());

const CARD = /^GHA-\d{9}-\d$/;

// where this landlord's check is: none (never sent), pending, approved or rejected, and the reason if sent back.
// Before migration 040 there is no review: verified or not.
async function idState(userId) {
  const { rows } = await query("select verified, to_jsonb(u) ->> 'id_status' as status, to_jsonb(u) ->> 'id_reason' as reason, to_jsonb(u) ->> 'id_sent_at' as sent from users u where id = $1", [userId]);
  const u = rows[0] || {};
  return { status: u.verified ? 'approved' : u.status || 'none', reason: u.status === 'rejected' ? u.reason : null, sentAt: u.sent || null };
}

// GET /api/verify/status: where this landlord's check is
router.get('/status', async (req, res) => res.json(await idState(req.user.id)));

// one of this user's private uploads of the given kind
async function ownUpload(id, userId, kind) {
  const { rows } = await query('select id, url from uploads where id = $1 and user_id = $2 and kind = $3', [String(id || '').replace(/\D/g, '') || 0, userId, kind]);
  return rows[0];
}

// POST /api/verify/card: the Ghana Card number and the photo of its front
router.post('/card', async (req, res) => {
  if (req.user.verified) return res.status(400).json({ error: 'You are already verified.' });
  if ((await idState(req.user.id)).status === 'pending') return res.status(400).json({ error: "Our team is already checking your details. We'll send you an SMS." });
  const card = String(req.body.card || '').trim().toUpperCase();
  if (!CARD.test(card)) return res.status(400).json({ error: 'Enter your Ghana Card number like GHA-123456789-0' });
  const photo = await ownUpload(req.body.photo, req.user.id, 'idcard');
  if (!photo) return res.status(400).json({ error: 'Add a photo of the front of your card' });

  // one Ghana Card per account
  const { rowCount } = await query(
    'update users set card_number = $1, card_upload_id = $2 where id = $3 and not exists (select 1 from users where card_number = $1 and id <> $3)',
    [card, photo.id, req.user.id],
  );
  if (!rowCount) return res.status(409).json({ error: 'Another AGENTX account uses this Ghana Card.' });
  res.json({ ok: true });
});

// POST /api/verify/face: a photo from the front camera. It goes to AGENTX staff with the card photo (Landlord checks);
// the landlord waits for their answer by SMS. While developing it passes straight away (see autoPass).
router.post('/face', async (req, res) => {
  if (req.user.verified) return res.status(400).json({ error: 'You are already verified.' });
  const { rows } = await query('select u.card_number, u.name, c.url from users u join uploads c on c.id = u.card_upload_id where u.id = $1', [req.user.id]);
  if (!rows[0]?.card_number) return res.status(400).json({ error: 'Add your Ghana Card first.' });
  const face = await ownUpload(req.body.photo, req.user.id, 'face');
  if (!face) return res.status(400).json({ error: 'The face photo did not upload. Try again.' });

  if (!autoPass()) {
    const { rowCount } = await query(
      `update users set face_upload_id = $1, id_status = 'pending', id_sent_at = now(), id_reason = null, id_reviewed_at = null,
              id_reviewed_by = null, id_files_gone_at = null
        where id = $2 and not verified and id_status is distinct from 'pending'`,
      [face.id, req.user.id],
    ).catch((e) => {
      if (e.code === '42703') return { rowCount: -1 }; // no review columns yet
      throw e;
    });
    if (rowCount === -1) return res.status(503).json({ error: 'ID checks are being set up. Try again later.' });
    if (!rowCount) return res.status(400).json({ error: "Our team is already checking your details. We'll send you an SMS." });
    tellReviewers(rows[0].name);
    return res.json({ pending: true, user: req.user });
  }

  const { rows: u } = await query(
    'update users set verified = true, verified_at = now(), face_upload_id = $1 where id = $2 returning id, phone, name, role, photo_url, verified',
    [face.id, req.user.id],
  );
  res.json({ user: u[0] });
});

export default router;

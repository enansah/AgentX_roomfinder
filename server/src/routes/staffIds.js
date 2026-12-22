import { Router } from 'express';
import { checkIds } from '../lib/ids.js';
import { query } from '../db.js';
import { canCheckIds, logStaff, requireStaff } from '../lib/staffSession.js';
import { REJECT_REASONS, dropIdFiles, tellLandlord } from '../lib/idcheck.js';
import { sendPrivate } from '../lib/storage.js';

// Landlord checks on the staff site: landlords' Ghana Card photos and selfies, approved or sent back by staff.
// Only managers (the second one with their Landlord checks switch on) and Support members switched on for it.
const router = checkIds(Router());
const mayCheck = (req, res, next) => (canCheckIds(req.staff) ? next() : res.status(403).json({ error: "You don't review landlord checks. Ask your manager." }));
// the review columns come with migration 040
const noColumns = (res) => res.status(503).json({ error: 'Run the database update first (npm run migrate -w server).' });

// GET /api/staff/ids: checks waiting (oldest first) and the last 50 answered
router.get('/ids', requireStaff(), mayCheck, async (req, res) => {
  try {
    const { rows: waiting } = await query(
      `select u.id, u.name, coalesce(u.phone, u.email) as phone, u.card_number as card, u.id_sent_at as sent, u.created_at as joined,
              (select count(*)::int from rooms r where r.landlord_id = u.id and r.removed_at is null) as rooms
         from users u where u.id_status = 'pending' order by u.id_sent_at`,
    );
    const { rows: done } = await query(
      `select u.id, u.name, coalesce(u.phone, u.email) as phone, u.card_number as card, u.id_status as status, u.id_reason as reason, u.id_reviewed_at as at, s.name as by
         from users u left join staff s on s.id = u.id_reviewed_by
        where u.id_status in ('approved', 'rejected') and u.id_reviewed_at is not null
        order by u.id_reviewed_at desc limit 50`,
    );
    res.json({ waiting, done, reasons: REJECT_REASONS });
  } catch (e) {
    if (e.code === '42703') return noColumns(res);
    throw e;
  }
});

// GET /api/staff/ids/:id/:which (card or face): one of the two photos of a check, only to reviewers and never cached.
// Every look is written in the activity log.
router.get('/ids/:id/:which', requireStaff(), mayCheck, async (req, res) => {
  const col = { card: 'card_upload_id', face: 'face_upload_id' }[req.params.which];
  if (!col) return res.status(404).json({ error: 'Not found.' });
  const { rows } = await query(
    `select u.name, f.url, u.id_files_gone_at as gone from users u join uploads f on f.id = u.${col}
      where u.id = $1 and u.id_status is not null`,
    [String(req.params.id).replace(/\D/g, '') || 0],
  ).catch((e) => (e.code === '42703' ? { rows: [] } : Promise.reject(e)));
  const f = rows[0];
  if (!f || f.gone || !f.url.startsWith('/private/')) return res.status(404).json({ error: 'This photo was deleted.' });
  await logStaff(req.staff.id, `Looked at ${f.name}'s ${req.params.which === 'card' ? 'Ghana Card photo' : 'selfie'}`);
  res.set({ 'Cache-Control': 'no-store, private', 'X-Content-Type-Options': 'nosniff', 'Content-Disposition': 'inline' });
  await sendPrivate(res, f.url);
});

// POST /api/staff/ids/:id/approve: the landlord is verified (SMS and phone alert). The photos go after 30 days.
router.post('/ids/:id/approve', requireStaff(), mayCheck, async (req, res) => {
  const { rows } = await query(
    `update users set verified = true, verified_at = now(), id_status = 'approved', id_reason = null, id_reviewed_at = now(), id_reviewed_by = $2
      where id = $1 and id_status = 'pending' returning id, name, coalesce(phone, email) as phone`,
    [String(req.params.id).replace(/\D/g, '') || 0, req.staff.id],
  ).catch((e) => (e.code === '42703' ? { rows: null } : Promise.reject(e)));
  if (rows === null) return noColumns(res);
  if (!rows.length) return res.status(409).json({ error: 'Someone already answered this check.' });
  await logStaff(req.staff.id, `Approved ${rows[0].name}'s Ghana Card check`);
  await tellLandlord(rows[0], true);
  res.json({ ok: true });
});

// POST /api/staff/ids/:id/reject { reason }: sent back with the reason; the landlord can send it again.
// The photos are deleted straight away (the new ones come with the next try).
router.post('/ids/:id/reject', requireStaff(), mayCheck, async (req, res) => {
  const reason = String(req.body?.reason || '')
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/\.$/, '')
    .slice(0, 200);
  if (reason.length < 4) return res.status(400).json({ error: 'Pick or type a reason, so they know what to fix.' });
  const { rows } = await query(
    `update users set id_status = 'rejected', id_reason = $3, id_reviewed_at = now(), id_reviewed_by = $2
      where id = $1 and id_status = 'pending' returning id, name, coalesce(phone, email) as phone`,
    [String(req.params.id).replace(/\D/g, '') || 0, req.staff.id, reason],
  ).catch((e) => (e.code === '42703' ? { rows: null } : Promise.reject(e)));
  if (rows === null) return noColumns(res);
  if (!rows.length) return res.status(409).json({ error: 'Someone already answered this check.' });
  await dropIdFiles(rows[0].id);
  await logStaff(req.staff.id, `Sent back ${rows[0].name}'s Ghana Card check: ${reason}`);
  await tellLandlord(rows[0], false, reason);
  res.json({ ok: true });
});

// POST /api/staff/members/:id/ids { on }: the manager lets a Support member review landlord checks, or stops them
router.post('/members/:id/ids', requireStaff('team'), async (req, res) => {
  const on = !!req.body?.on;
  const { rows } = await query("update staff set id_checks = $2 where id = $1 and role = 'support' and active returning name", [req.params.id, on]).catch((e) =>
    e.code === '42703' ? { rows: null } : Promise.reject(e),
  );
  if (rows === null) return noColumns(res);
  if (!rows.length) return res.status(404).json({ error: 'Team member not found.' });
  await logStaff(req.staff.id, (on ? 'Let ' : 'Stopped ') + rows[0].name + (on ? ' review landlord checks' : ' reviewing landlord checks'));
  res.json({ on });
});

export default router;

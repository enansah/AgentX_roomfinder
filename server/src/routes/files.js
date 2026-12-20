import { Router } from 'express';
import { checkIds } from '../lib/ids.js';
import { query } from '../db.js';
import { currentUser } from '../lib/session.js';
import { currentStudent } from '../lib/studentSession.js';
import { sendPrivate } from '../lib/storage.js';

// Payment slips and tenancy agreements are private files (like ID photos): no public link, only this address,
// which checks who is asking each time. Older ones uploaded before this stay public and keep their own links.
const router = checkIds(Router());

// the address a page uses for an uploaded file: a public file's own link, or this route for a private one
export const fileLink = (id, url) => (url && url.startsWith('/private/') ? '/api/files/' + id : url || null);

// may this person see this slip or agreement?
export async function mayView(f, user, student, q = query) {
  if (user && String(f.user_id) === String(user.id)) return true; // who uploaded it
  if (student && String(f.student_id) === String(student.id)) return true;
  if (f.kind === 'agreement') {
    // shown on a live room's page, like its photos; and always to tenants of a room it belongs to
    const { rows } = await q(
      `select 1 from rooms r where r.agreement_url = $1 and r.landlord_id = $2
          and ((r.removed_at is null and r.hidden_at is null)
               or ($3::bigint is not null and exists (select 1 from tenants t where t.room_id = r.id and t.user_id = $3)))
        limit 1`,
      [f.url, f.user_id, user?.id || null],
    );
    return rows.length > 0;
  }
  if (f.kind === 'repair' && user) {
    // a tenant's repair photo: the landlord the repair was sent to
    const r = await q('select 1 from repair_requests where $1 = any(photos) and landlord_id = $2 limit 1', [f.id, user.id]).catch(() => ({ rows: [] }));
    return r.rows.length > 0;
  }
  if (f.kind === 'slip' && user) {
    // a tenant's rent slip: their landlord
    const rent = await q('select 1 from bank_claims c join tenants t on t.id = c.tenant_id where c.slip_id = $1 and t.landlord_id = $2 limit 1', [f.id, user.id]);
    if (rent.rows.length) return true;
    // a student's fee slip: the hostel's manager, or staff who record payments
    const fee = await q(
      `select 1 from hostel_bank_claims c join hostel_staff s on s.hostel_id = c.hostel_id and s.user_id = $2
        where c.slip_url = $1 and (s.role = 'manager' or s.can_fees) limit 1`,
      [f.url, user.id],
    );
    return fee.rows.length > 0;
  }
  return false;
}

// GET /api/files/:id: a private slip or agreement, to the people allowed to see it
router.get('/:id', async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) return res.status(404).json({ error: 'File not found.' });
  const { rows } = await query("select id, kind, url, mime, user_id, student_id from uploads where id = $1 and kind in ('slip', 'agreement', 'repair')", [req.params.id]);
  const f = rows[0];
  if (!f) return res.status(404).json({ error: 'File not found.' });
  const user = await currentUser(req);
  const student = user ? null : await currentStudent(req);
  if (!(await mayView(f, user, student))) return res.status(user || student ? 403 : 401).json({ error: user || student ? 'You cannot open this file.' : 'Please sign in first.' });
  // an older public file: its own link
  if (!f.url.startsWith('/private/')) return res.redirect(f.url);
  res.set('Cache-Control', 'private, max-age=300');
  res.set('Content-Disposition', 'inline');
  await sendPrivate(res, f.url, f.kind === 'agreement' ? 'agreement' : f.kind === 'slip' ? 'slip' : 'photo', f.mime);
});

export default router;

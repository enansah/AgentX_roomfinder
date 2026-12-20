import { Router } from 'express';
import { query } from '../db.js';
import { requireUser } from '../lib/session.js';
import { requireStudent } from '../lib/studentSession.js';
import { sendPush, pushHostelStaff, pushAllStaff } from '../lib/push.js';
import { countsChanged } from '../lib/helpLive.js';
import { firstName } from '../lib/rent.js';
import {
  CONTACT_HIDDEN,
  REPORT_REASONS,
  askNow,
  canEdit,
  hasContact,
  listFor,
  readReview,
  shortName,
  studentCanReview,
  tenancyCanReview,
  tenancyStay,
} from '../lib/reviews.js';

// Reviews of landlords and hostels after a stay: reading them (everyone), writing them (tenants and students),
// replying and reporting (the landlord or hostel manager). The staff's side is in staffReports.js.
const router = Router();
const num = (req, res, next) => (/^\d+$/.test(req.params.id) ? next() : res.status(404).json({ error: 'Review not found.' }));
const missing = (e) => e.code === '42P01' || e.code === '42703'; // tables not made yet (migration 047)
const empty = { summary: { n: 0, avg: null, scores: {} }, reviews: [] };

// what the author sees of their own review
const ownReview = (r) =>
  r && {
    id: r.id,
    stars: r.stars,
    scores: r.scores || {},
    body: r.body,
    canEdit: canEdit(r),
    hidden: !!r.hidden_at,
    hiddenReason: r.hidden_at ? r.hidden_reason || 'Hidden by the AGENTX team.' : null,
    reply: r.reply || null,
  };

// a phone number or email in the text hides the review until it is changed (unless the staff hid it for another reason)
const hideFor = (body, old) =>
  hasContact(body) ? { at: 'now()', reason: CONTACT_HIDDEN } : old?.hidden_at && old.hidden_reason !== CONTACT_HIDDEN ? null : { at: 'null', reason: null };

// GET /api/reviews/room/:id: the landlord's reviews, shown on the room page. No sign-in.
router.get('/room/:id', num, async (req, res, next) => {
  try {
    const { rows } = await query('select landlord_id from rooms where id = $1 and removed_at is null and hidden_at is null', [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: 'This room is no longer on AGENTX.' });
    res.json(await listFor('landlord', rows[0].landlord_id));
  } catch (e) {
    if (missing(e)) return res.json(empty);
    next(e);
  }
});

// GET /api/reviews/hostel/:slug: a hostel's reviews, shown on its page. No sign-in.
router.get('/hostel/:slug', async (req, res, next) => {
  try {
    const { rows } = await query('select id from hostels where slug = $1', [String(req.params.slug)]);
    if (!rows.length) return res.status(404).json({ error: 'Hostel not found' });
    res.json(await listFor('hostel', rows[0].id));
  } catch (e) {
    if (missing(e)) return res.json(empty);
    next(e);
  }
});

// ---- renters: their stays with landlords ----

const TENANCY_SQL = `select t.id, t.landlord_id, t.room_id, t.room, t.start_month, t.left_at, t.paid_months, t.review_asks, t.review_asked_at,
            exists(select 1 from rent_payments p where p.tenant_id = t.id) as has_payments, u.name as landlord
       from tenants t join users u on u.id = t.landlord_id`;

// GET /api/reviews/mine: each stay this renter can review (or reviewed), and whether to ask "How was your stay?"
router.get('/mine', requireUser(), async (req, res, next) => {
  try {
    const { rows: ts } = await query(`${TENANCY_SQL} where t.user_id = $1 order by t.left_at is null desc, t.start_month desc`, [req.user.id]);
    const { rows: rs } = ts.length ? await query('select * from reviews where tenant_id = any($1)', [ts.map((t) => t.id)]) : { rows: [] };
    res.json({
      stays: ts.map((t) => {
        const r = rs.find((x) => String(x.tenant_id) === String(t.id));
        const can = tenancyCanReview(t);
        return {
          tenantId: t.id,
          landlord: firstName(t.landlord),
          place: firstName(t.landlord) + "'s place",
          stay: tenancyStay(t),
          can: can.ok,
          why: can.why || null,
          ask: can.ok && !r && askNow(t.review_asks, t.review_asked_at),
          review: ownReview(r),
        };
      }),
    });
  } catch (e) {
    if (missing(e)) return res.json({ stays: [] });
    next(e);
  }
});

// the renter's own tenancy, or a 404
async function myTenancy(req, res) {
  if (!/^\d+$/.test(req.params.tid)) return void res.status(404).json({ error: 'Stay not found.' });
  const { rows } = await query(`${TENANCY_SQL} where t.id = $1 and t.user_id = $2`, [req.params.tid, req.user.id]);
  if (!rows.length) return void res.status(404).json({ error: 'Stay not found.' });
  return rows[0];
}

// POST /api/reviews/tenancy/:tid: write the review of this stay (once)
router.post('/tenancy/:tid', requireUser(), async (req, res) => {
  const t = await myTenancy(req, res);
  if (!t) return;
  const can = tenancyCanReview(t);
  if (!can.ok) return res.status(403).json({ error: can.why });
  const f = readReview('landlord', req.body);
  if (f.problem) return res.status(400).json({ error: f.problem });
  const hide = hideFor(f.body);
  const { rows } = await query(
    `insert into reviews (kind, landlord_id, room_id, tenant_id, author_id, author_name, stay, stars, scores, body, hidden_at, hidden_reason)
     values ('landlord', $1, $2, $3, $4, $5, $6, $7, $8, $9, ${hide.at}, $10)
     on conflict (tenant_id) where tenant_id is not null do nothing returning *`,
    [t.landlord_id, t.room_id, t.id, req.user.id, shortName(req.user.name), tenancyStay(t), f.stars, f.scores, f.body, hide.reason],
  );
  if (!rows.length) return res.status(409).json({ error: 'You already reviewed this stay. You can change your review instead.' });
  if (!rows[0].hidden_at)
    sendPush('user', t.landlord_id, { title: 'New review', body: `${shortName(req.user.name)} gave you ${f.stars} ${f.stars === 1 ? 'star' : 'stars'}.`, url: '/landlord/account?reviews=1', tag: 'review' });
  res.json({ review: ownReview(rows[0]) });
});

// POST /api/reviews/tenancy/:tid/asked: "How was your stay?" was shown (or put off); it comes back once at most
router.post('/tenancy/:tid/asked', requireUser(), async (req, res) => {
  const t = await myTenancy(req, res);
  if (!t) return;
  await query('update tenants set review_asks = review_asks + 1, review_asked_at = now() where id = $1 and review_asks < 2', [t.id]);
  res.json({ ok: true });
});

// PUT /api/reviews/:id: change your review, within 30 days of writing it
router.put('/:id', num, requireUser(), async (req, res) => {
  const { rows } = await query("select * from reviews where id = $1 and author_id = $2 and kind = 'landlord'", [req.params.id, req.user.id]);
  if (!rows.length) return res.status(404).json({ error: 'Review not found.' });
  if (!canEdit(rows[0])) return res.status(403).json({ error: 'Reviews can only be changed for 30 days.' });
  const f = readReview('landlord', req.body);
  if (f.problem) return res.status(400).json({ error: f.problem });
  const hide = hideFor(f.body, rows[0]);
  const { rows: up } = await query(
    `update reviews set stars = $2, scores = $3, body = $4, updated_at = now()${hide ? `, hidden_at = ${hide.at}, hidden_reason = $5` : ''}
      where id = $1 returning *`,
    hide ? [rows[0].id, f.stars, f.scores, f.body, hide.reason] : [rows[0].id, f.stars, f.scores, f.body],
  );
  res.json({ review: ownReview(up[0]) });
});

// ---- students: their hostel ----

const STUDENT_HOSTEL = `select h.id, h.name, h.cur_sem, h.sem_end, h.semester, s.label as sem_label
       from hostels h left join hostel_semesters s on s.id = h.cur_sem where h.id = $1`;
const studentStay = (h) => 'Stayed ' + (h.sem_label || h.semester || 'this semester');

async function studentReview(st, h) {
  const { rows } = await query('select * from reviews where student_id = $1 and coalesce(sem_id, 0) = coalesce($2::bigint, 0)', [st.id, h.cur_sem]);
  return rows[0] || null;
}

// GET /api/reviews/student: can this student review their hostel now, and should we ask?
router.get('/student', requireStudent(true), async (req, res, next) => {
  try {
    const h = (await query(STUDENT_HOSTEL, [req.student.hostel_id])).rows[0];
    const r = await studentReview(req.student, h);
    const can = studentCanReview(req.student, h.sem_end);
    res.json({
      hostel: h.name,
      stay: studentStay(h),
      can: can.ok,
      why: can.why || null,
      ask: can.ok && !r && askNow(req.student.review_asks, req.student.review_asked_at),
      review: ownReview(r),
    });
  } catch (e) {
    if (missing(e)) return res.json({ can: false, ask: false, review: null });
    next(e);
  }
});

// POST /api/reviews/student: write the review of this semester's stay (once)
router.post('/student', requireStudent(true), async (req, res) => {
  const st = req.student;
  const h = (await query(STUDENT_HOSTEL, [st.hostel_id])).rows[0];
  const can = studentCanReview(st, h.sem_end);
  if (!can.ok) return res.status(403).json({ error: can.why });
  if (await studentReview(st, h)) return res.status(409).json({ error: 'You already reviewed this stay. You can change your review instead.' });
  const f = readReview('hostel', req.body);
  if (f.problem) return res.status(400).json({ error: f.problem });
  const hide = hideFor(f.body);
  const { rows } = await query(
    `insert into reviews (kind, hostel_id, student_id, sem_id, author_name, stay, stars, scores, body, hidden_at, hidden_reason)
     values ('hostel', $1, $2, $3, $4, $5, $6, $7, $8, ${hide.at}, $9)
     on conflict do nothing returning *`,
    [h.id, st.id, h.cur_sem, shortName(st.name), studentStay(h), f.stars, f.scores, f.body, hide.reason],
  );
  if (!rows.length) return res.status(409).json({ error: 'You already reviewed this stay. You can change your review instead.' });
  if (!rows[0].hidden_at) pushHostelStaff(h.id, { body: `New review: ${shortName(st.name)} gave the hostel ${f.stars} ${f.stars === 1 ? 'star' : 'stars'}.`, url: '/hostel?reviews=1', tag: 'review' });
  res.json({ review: ownReview(rows[0]) });
});

// POST /api/reviews/student/asked: "How was your stay?" was shown (or put off)
router.post('/student/asked', requireStudent(true), async (req, res) => {
  await query('update hostel_students set review_asks = review_asks + 1, review_asked_at = now() where id = $1 and review_asks < 2', [req.student.id]);
  res.json({ ok: true });
});

// PUT /api/reviews/student/:id: change your hostel review, within 30 days
router.put('/student/:id', num, requireStudent(true), async (req, res) => {
  const { rows } = await query("select * from reviews where id = $1 and student_id = $2 and kind = 'hostel'", [req.params.id, req.student.id]);
  if (!rows.length) return res.status(404).json({ error: 'Review not found.' });
  if (!canEdit(rows[0])) return res.status(403).json({ error: 'Reviews can only be changed for 30 days.' });
  const f = readReview('hostel', req.body);
  if (f.problem) return res.status(400).json({ error: f.problem });
  const hide = hideFor(f.body, rows[0]);
  const { rows: up } = await query(
    `update reviews set stars = $2, scores = $3, body = $4, updated_at = now()${hide ? `, hidden_at = ${hide.at}, hidden_reason = $5` : ''}
      where id = $1 returning *`,
    hide ? [rows[0].id, f.stars, f.scores, f.body, hide.reason] : [rows[0].id, f.stars, f.scores, f.body],
  );
  res.json({ review: ownReview(up[0]) });
});

// ---- landlords and hostel managers: reviews about them ----

// what the landlord or manager sees of a review about them (hidden ones too, marked)
const aboutMe = (r) => ({
  id: r.id,
  stars: r.stars,
  scores: r.scores || {},
  body: r.body,
  name: r.author_name,
  stay: r.stay,
  at: r.created_at,
  reply: r.reply || null,
  reported: !!r.reported_at,
  reportDone: !!r.report_done_at,
  hidden: !!r.hidden_at,
});

// GET /api/reviews/about-me: reviews of me as a landlord, and of each hostel I manage
router.get('/about-me', requireUser(), async (req, res, next) => {
  try {
    const { rows: mine } = await query("select * from reviews where kind = 'landlord' and landlord_id = $1 order by created_at desc limit 200", [req.user.id]);
    const { rows: hs } = await query("select h.id, h.name from hostel_staff s join hostels h on h.id = s.hostel_id where s.user_id = $1 and s.role = 'manager'", [req.user.id]);
    const { rows: hr } = hs.length
      ? await query("select * from reviews where kind = 'hostel' and hostel_id = any($1) order by created_at desc limit 300", [hs.map((h) => h.id)])
      : { rows: [] };
    res.json({
      landlord: mine.map(aboutMe),
      hostels: hs.map((h) => ({ id: h.id, name: h.name, reviews: hr.filter((r) => String(r.hostel_id) === String(h.id)).map(aboutMe) })),
    });
  } catch (e) {
    if (missing(e)) return res.json({ landlord: [], hostels: [] });
    next(e);
  }
});

// the review, if it is about this user (their own landlord reviews, or a hostel they manage); otherwise a 404
async function aboutThisUser(req, res) {
  const { rows } = await query(
    `select v.* from reviews v
      where v.id = $1 and ((v.kind = 'landlord' and v.landlord_id = $2)
         or (v.kind = 'hostel' and exists(select 1 from hostel_staff s where s.hostel_id = v.hostel_id and s.user_id = $2 and s.role = 'manager')))`,
    [req.params.id, req.user.id],
  );
  if (!rows.length) return void res.status(404).json({ error: 'Review not found.' });
  return rows[0];
}

// POST /api/reviews/:id/reply: the one public reply to a review about you
router.post('/:id/reply', num, requireUser(), async (req, res) => {
  const r = await aboutThisUser(req, res);
  if (!r) return;
  const text = String(req.body?.text || '').replace(/\s+/g, ' ').trim();
  if (!text) return res.status(400).json({ error: 'Write your reply first.' });
  if (text.length > 500) return res.status(400).json({ error: 'Keep it under 500 letters.' });
  if (hasContact(text)) return res.status(400).json({ error: 'Leave out phone numbers and emails. Everyone can read replies.' });
  const { rows } = await query('update reviews set reply = $2, reply_at = now() where id = $1 and reply is null returning *', [r.id, text]);
  if (!rows.length) return res.status(409).json({ error: 'You already replied to this review.' });
  res.json({ review: aboutMe(rows[0]) });
});

// POST /api/reviews/:id/report: ask the AGENTX team to check a review about you (once)
router.post('/:id/report', num, requireUser(), async (req, res) => {
  const r = await aboutThisUser(req, res);
  if (!r) return;
  const reason = String(req.body?.reason || '');
  if (!REPORT_REASONS[reason]) return res.status(400).json({ error: 'Choose what is wrong with it.' });
  const note = String(req.body?.note || '').trim().slice(0, 300);
  const { rows } = await query(
    'update reviews set reported_at = now(), report_reason = $2, report_note = $3, report_done_at = null where id = $1 and reported_at is null returning *',
    [r.id, reason, note || null],
  );
  if (!rows.length) return res.status(409).json({ error: 'You already reported this review. The AGENTX team is checking it.' });
  pushAllStaff({ title: 'A review was reported', body: REPORT_REASONS[reason], url: '/reports?tab=reviews', tag: 'review-report' });
  countsChanged();
  res.json({ review: aboutMe(rows[0]) });
});

export default router;

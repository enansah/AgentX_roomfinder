import { query } from '../db.js';

// Reviews of landlords and hostels (tables from migration 047). Plain rules shared by the routes and the tests.

export const EDIT_DAYS = 30; // a review can be changed for 30 days
export const MIN_SHOWN = 3; // the average shows from 3 reviews; before that it says "New"
export const STAY_DAYS = 30; // you can review after a month there, or once you've left
const ASK_AGAIN_DAYS = 14; // "How was your stay?" comes back once, two weeks later

// the quick scores for each kind, in the order they are shown
export const SCORES = {
  landlord: [
    ['honest', 'Room as listed'],
    ['repairs', 'Repairs and replies'],
    ['utilities', 'Water and power'],
    ['respect', 'Respect and privacy'],
  ],
  hostel: [
    ['clean', 'Cleanliness'],
    ['security', 'Security'],
    ['utilities', 'Water and power'],
    ['management', 'Management'],
  ],
};
export const REPORT_REASONS = { abusive: 'Rude or abusive', false: 'Not true', personal: 'Shares personal details' };

// "Ama Serwaa Mensah" → "Ama M."
export function shortName(name) {
  const p = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!p.length) return 'A tenant';
  return p.length > 1 ? `${p[0]} ${p[p.length - 1][0].toUpperCase()}.` : p[0];
}

// phone numbers and emails don't belong in a public review: such a review hides itself until it is changed
export const hasContact = (s) => /[\w.+-]+@[\w-]+\.[\w.-]+/.test(s) || /(\+?233|0)[\s-]?\d{2}[\s-]?\d{3}[\s-]?\d{4}\b/.test(s) || /\d[\d\s-]{8,}\d/.test(s);
export const CONTACT_HIDDEN = 'It has a phone number or email. Remove it to show the review.';

const DAY = 864e5;
const yearOf = (d) => new Date(d).getUTCFullYear();

// can this tenancy be reviewed now? { ok, why } (a month living there with rent recorded, or moved out)
export function tenancyCanReview(t, now = Date.now()) {
  if (!t) return { ok: false, why: 'You can only review a place you stayed in.' };
  if (!(Number(t.paid_months) > 0 || t.has_payments)) return { ok: false, why: 'You can review once your rent is recorded on AGENTX.' };
  if (t.left_at) return { ok: true };
  if (now - new Date(t.start_month).getTime() >= STAY_DAYS * DAY) return { ok: true };
  return { ok: false, why: 'You can review after your first month there.' };
}
export const tenancyStay = (t) =>
  t.left_at ? `Stayed ${yearOf(t.start_month)}${yearOf(t.left_at) !== yearOf(t.start_month) ? '–' + yearOf(t.left_at) : ''}` : `Living there since ${yearOf(t.start_month)}`;

// can this student review their hostel now? A month into their stay, near the end of the semester, or after leaving
export function studentCanReview(s, semEnd, now = Date.now()) {
  if (!s || !s.joined) return { ok: false, why: 'You can only review a hostel you stayed in.' };
  if (s.left_at) return { ok: true };
  if (now - new Date(s.created_at).getTime() >= STAY_DAYS * DAY) return { ok: true };
  if (semEnd && new Date(semEnd).getTime() - now <= ASK_AGAIN_DAYS * DAY) return { ok: true };
  return { ok: false, why: 'You can review after your first month there.' };
}

// is it time to ask "How was your stay?" (no review yet, asked at most twice, two weeks apart)
export const askNow = (asks, askedAt, now = Date.now()) => !asks || (asks === 1 && now - new Date(askedAt).getTime() >= ASK_AGAIN_DAYS * DAY);

export const canEdit = (r, now = Date.now()) => now - new Date(r.created_at).getTime() <= EDIT_DAYS * DAY;

// check the stars, quick scores and text from the form; returns { problem } or { stars, scores, body }
export function readReview(kind, b) {
  const stars = Number(b?.stars);
  if (!Number.isInteger(stars) || stars < 1 || stars > 5) return { problem: 'Choose how many stars, from 1 to 5.' };
  const scores = {};
  for (const [k] of SCORES[kind]) {
    const v = Number(b?.scores?.[k]);
    if (Number.isInteger(v) && v >= 1 && v <= 5) scores[k] = v;
  }
  const body = String(b?.body || '').replace(/\s+/g, ' ').trim();
  if (body.length > 500) return { problem: 'Keep it under 500 letters.' };
  return { stars, scores, body };
}

// what everyone sees of one review
export const publicReview = (r) => ({
  id: r.id,
  stars: r.stars,
  scores: r.scores || {},
  body: r.body,
  name: r.author_name,
  stay: r.stay,
  at: r.created_at,
  edited: new Date(r.updated_at) - new Date(r.created_at) > 60000,
  reply: r.reply || null,
  replyAt: r.reply_at || null,
});

// average stars and count for the shown reviews of a landlord or hostel; the average only from MIN_SHOWN reviews
export const SUMMARY_SQL = (col, ref) =>
  `(select json_build_object('n', count(*)::int, 'avg', case when count(*) >= ${MIN_SHOWN} then round(avg(v.stars)::numeric, 1) end)
      from reviews v where v.${col} = ${ref} and v.hidden_at is null)`;

// has migration 047 run? (checked once a minute) Until then the map and pages simply show no ratings
let ready = { at: 0, ok: false };
export async function reviewsReady() {
  if (ready.ok || Date.now() - ready.at < 60000) return ready.ok;
  const { rows } = await query("select to_regclass('public.reviews') is not null as ok");
  ready = { at: Date.now(), ok: rows[0].ok };
  return ready.ok;
}
// the rating column to add to a query, or null as rating before the migration
export const ratingCol = async (col, ref) => ((await reviewsReady()) ? SUMMARY_SQL(col, ref) : 'null') + ' as rating';

export async function summaryOf(kind, id) {
  const col = kind === 'hostel' ? 'hostel_id' : 'landlord_id';
  const { rows } = await query(`select ${SUMMARY_SQL(col, '$1')} as s`, [id]);
  return rows[0]?.s || { n: 0, avg: null };
}

// the shown reviews of a landlord or hostel, newest first, with the average quick scores
export async function listFor(kind, id) {
  const col = kind === 'hostel' ? 'hostel_id' : 'landlord_id';
  const { rows } = await query(`select * from reviews where ${col} = $1 and kind = $2 and hidden_at is null order by created_at desc limit 100`, [id, kind]);
  const n = rows.length;
  const avg = n >= MIN_SHOWN ? Math.round((rows.reduce((a, r) => a + r.stars, 0) / n) * 10) / 10 : null;
  const scores = {};
  if (n >= MIN_SHOWN)
    for (const [k] of SCORES[kind]) {
      const vs = rows.map((r) => r.scores?.[k]).filter(Boolean);
      if (vs.length) scores[k] = Math.round((vs.reduce((a, v) => a + v, 0) / vs.length) * 10) / 10;
    }
  return { summary: { n, avg, scores }, reviews: rows.map(publicReview) };
}

// Reviews: only a real stay can be reviewed, once, changed only for 30 days; replies and reports only by the one reviewed
import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';

const db = vi.hoisted(() => ({}));
vi.mock('../server/src/db.js', async () => {
  const { fakeDb } = await import('./fakeDb.js');
  Object.assign(db, fakeDb());
  return { query: (...a) => db.query(...a), pool: { connect: (...a) => db.pool.connect(...a) }, dbIsUp: async () => true };
});
vi.mock('../server/src/lib/push.js', () => ({ sendPush: vi.fn(async () => {}), pushHostelStaff: vi.fn(async () => {}), pushAllStaff: vi.fn(async () => {}) }));
vi.mock('../server/src/lib/helpLive.js', () => ({ countsChanged: vi.fn() }));

const { signIn } = await import('./fakeDb.js');
const { hash } = await import('../server/src/lib/session.js');
const R = await import('../server/src/lib/reviews.js');
const { default: reviews } = await import('../server/src/routes/reviews.js');

const app = express().use(express.json()).use('/api/reviews', reviews);
// a thrown error in a route ends as a 500 (as in the real app)
app.use((err, req, res, next) => res.status(500).json({ error: err.message })); // eslint-disable-line no-unused-vars

const DAY = 864e5;
const ago = (days) => new Date(Date.now() - days * DAY).toISOString();

// Kofi and Esi are landlords; Ama rents from Kofi (3 months in), Yaw moved into Esi's place last week
const people = [
  { id: 10, name: 'Kofi Mensah', role: 'landlord', token: 'tok-kofi' },
  { id: 20, name: 'Esi Owusu', role: 'landlord', token: 'tok-esi' },
  { id: 30, name: 'Ama Serwaa Boateng', role: 'tenant', token: 'tok-ama' },
  { id: 40, name: 'Yaw Darko', role: 'tenant', token: 'tok-yaw' },
].map((p) => ({ ...p, phone: '024000000' + p.id, tokenHash: hash(p.token) }));
const as = (name) => 'agx_sid=' + people.find((p) => p.name.startsWith(name)).token;

let TENANTS, REVIEWS, nextId;
beforeEach(() => {
  TENANTS = [
    { id: 5, landlord_id: 10, room_id: 1, user_id: 30, start_month: ago(90), left_at: null, paid_months: 3, has_payments: true, landlord: 'Kofi Mensah' },
    { id: 6, landlord_id: 20, room_id: 2, user_id: 40, start_month: ago(7), left_at: null, paid_months: 1, has_payments: true, landlord: 'Esi Owusu' },
  ];
  REVIEWS = [];
  nextId = 100;
  db.reset();
  signIn(db, people);
  // the renter's own tenancy: by its id AND the signed-in user
  db.on(/from tenants t join users u on u.id = t.landlord_id where t.id = \$1 and t.user_id = \$2/, ([id, me]) =>
    TENANTS.filter((t) => String(t.id) === String(id) && t.user_id === me),
  );
  // one review per tenancy (the unique index in migration 047)
  db.on(/insert into reviews .*on conflict \(tenant_id\)/, (p) => {
    if (REVIEWS.some((r) => String(r.tenant_id) === String(p[2]))) return [];
    const r = { id: nextId++, kind: 'landlord', landlord_id: p[0], room_id: p[1], tenant_id: p[2], author_id: p[3], author_name: p[4], stay: p[5], stars: p[6], scores: p[7], body: p[8], hidden_at: p[9] ? new Date() : null, hidden_reason: p[9], created_at: new Date(), updated_at: new Date() };
    REVIEWS.push(r);
    return [r];
  });
  db.on(/select \* from reviews where id = \$1 and author_id = \$2/, ([id, me]) => REVIEWS.filter((r) => String(r.id) === String(id) && r.author_id === me));
  db.on(/update reviews set stars = \$2/, ([id, stars]) => {
    const r = REVIEWS.find((x) => String(x.id) === String(id));
    Object.assign(r, { stars, updated_at: new Date() });
    return [r];
  });
  // a review about the signed-in landlord (hostel side left out here)
  db.on(/select v\.\* from reviews v where v\.id = \$1/, ([id, me]) => REVIEWS.filter((r) => String(r.id) === String(id) && r.landlord_id === me));
  db.on(/update reviews set reply = \$2/, ([id, text]) => {
    const r = REVIEWS.find((x) => String(x.id) === String(id) && !x.reply);
    if (!r) return [];
    r.reply = text;
    return [r];
  });
  db.on(/update reviews set reported_at = now\(\)/, ([id, reason]) => {
    const r = REVIEWS.find((x) => String(x.id) === String(id) && !x.reported_at);
    if (!r) return [];
    Object.assign(r, { reported_at: new Date(), report_reason: reason });
    return [r];
  });
});

const write = (who, tid, body = { stars: 4, scores: { honest: 5, repairs: 3 }, body: 'Quiet place, water flows most days.' }) =>
  request(app).post('/api/reviews/tenancy/' + tid).set('Cookie', as(who)).send(body);

describe('who can review', () => {
  it('needs a sign-in', async () => {
    expect((await request(app).post('/api/reviews/tenancy/5').send({ stars: 4 })).status).toBe(401);
  });
  it("can't review someone else's stay", async () => {
    expect((await write('Yaw', 5)).status).toBe(404);
  });
  it('waits until a month into the stay', async () => {
    const r = await write('Yaw', 6);
    expect(r.status).toBe(403);
    expect(REVIEWS).toHaveLength(0);
  });
  it('reviews a real stay once, shown as first name and last initial', async () => {
    const r = await write('Ama', 5);
    expect(r.status).toBe(200);
    expect(REVIEWS[0]).toMatchObject({ landlord_id: 10, author_name: 'Ama B.', stars: 4 });
    expect((await write('Ama', 5)).status).toBe(409);
    expect(REVIEWS).toHaveLength(1);
  });
  it('hides a review with a phone number in it', async () => {
    await write('Ama', 5, { stars: 2, body: 'Call me on 024 123 4567' });
    expect(REVIEWS[0].hidden_at).not.toBeNull();
  });
  it('checks the stars', async () => {
    expect((await write('Ama', 5, { stars: 9 })).status).toBe(400);
  });
});

describe('changing a review', () => {
  it('works within 30 days', async () => {
    await write('Ama', 5);
    const r = await request(app).put('/api/reviews/' + REVIEWS[0].id).set('Cookie', as('Ama')).send({ stars: 5 });
    expect(r.status).toBe(200);
    expect(REVIEWS[0].stars).toBe(5);
  });
  it('is closed after 30 days', async () => {
    await write('Ama', 5);
    REVIEWS[0].created_at = new Date(Date.now() - 31 * DAY);
    expect((await request(app).put('/api/reviews/' + REVIEWS[0].id).set('Cookie', as('Ama')).send({ stars: 1 })).status).toBe(403);
  });
  it("can't change someone else's review", async () => {
    await write('Ama', 5);
    expect((await request(app).put('/api/reviews/' + REVIEWS[0].id).set('Cookie', as('Yaw')).send({ stars: 1 })).status).toBe(404);
  });
});

describe('replies and reports', () => {
  beforeEach(async () => {
    await write('Ama', 5);
  });
  it('only the landlord reviewed can reply, once', async () => {
    const id = REVIEWS[0].id;
    expect((await request(app).post('/api/reviews/' + id + '/reply').set('Cookie', as('Esi')).send({ text: 'Not true' })).status).toBe(404);
    expect((await request(app).post('/api/reviews/' + id + '/reply').set('Cookie', as('Kofi')).send({ text: 'Thank you, Ama.' })).status).toBe(200);
    expect((await request(app).post('/api/reviews/' + id + '/reply').set('Cookie', as('Kofi')).send({ text: 'Again' })).status).toBe(409);
  });
  it('only the landlord reviewed can report it', async () => {
    const id = REVIEWS[0].id;
    expect((await request(app).post('/api/reviews/' + id + '/report').set('Cookie', as('Esi')).send({ reason: 'false' })).status).toBe(404);
    expect((await request(app).post('/api/reviews/' + id + '/report').set('Cookie', as('Kofi')).send({ reason: 'nope' })).status).toBe(400);
    expect((await request(app).post('/api/reviews/' + id + '/report').set('Cookie', as('Kofi')).send({ reason: 'false' })).status).toBe(200);
  });
});

describe('review rules', () => {
  it('a tenancy needs rent recorded and a month, or moving out', () => {
    expect(R.tenancyCanReview(null).ok).toBe(false);
    expect(R.tenancyCanReview({ start_month: ago(90), paid_months: 0, has_payments: false }).ok).toBe(false);
    expect(R.tenancyCanReview({ start_month: ago(10), paid_months: 1 }).ok).toBe(false);
    expect(R.tenancyCanReview({ start_month: ago(10), paid_months: 1, left_at: ago(1) }).ok).toBe(true);
    expect(R.tenancyCanReview({ start_month: ago(40), paid_months: 2 }).ok).toBe(true);
  });
  it('a student needs a confirmed bed and a month, or the semester ending', () => {
    expect(R.studentCanReview({ joined: false, created_at: ago(90) }).ok).toBe(false);
    expect(R.studentCanReview({ joined: true, created_at: ago(10) }, null).ok).toBe(false);
    expect(R.studentCanReview({ joined: true, created_at: ago(10) }, new Date(Date.now() + 5 * DAY)).ok).toBe(true);
    expect(R.studentCanReview({ joined: true, created_at: ago(40) }).ok).toBe(true);
  });
  it('asks once, then once more two weeks later, then never', () => {
    expect(R.askNow(0, null)).toBe(true);
    expect(R.askNow(1, ago(3))).toBe(false);
    expect(R.askNow(1, ago(15))).toBe(true);
    expect(R.askNow(2, ago(60))).toBe(false);
  });
  it('spots phone numbers and emails', () => {
    expect(R.hasContact('call 0241234567')).toBe(true);
    expect(R.hasContact('+233 24 123 4567')).toBe(true);
    expect(R.hasContact('me@mail.com')).toBe(true);
    expect(R.hasContact('Rent was 500 cedis for 2 rooms')).toBe(false);
  });
});

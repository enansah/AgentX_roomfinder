// Ownership: a landlord only reaches their own rooms and tenants, and a tenant only their own rent
import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';

const db = vi.hoisted(() => ({}));
vi.mock('../server/src/db.js', async () => {
  const { fakeDb } = await import('./fakeDb.js');
  Object.assign(db, fakeDb());
  return { query: (...a) => db.query(...a), pool: { connect: (...a) => db.pool.connect(...a) }, dbIsUp: async () => true };
});
vi.mock('../server/src/lib/sms.js', () => ({ sendSms: vi.fn(async () => ({ ok: true })) }));
// plans are tested elsewhere: here every landlord's plan is active
vi.mock('../server/src/lib/plan.js', async (orig) => ({ ...(await orig()), pausedStop: async () => false, isPaused: async () => false }));
vi.mock('../server/src/lib/push.js', () => ({ sendPush: vi.fn(async () => {}), pushHostelStaff: vi.fn(async () => {}), hostelSender: vi.fn(async () => null) }));

const { signIn } = await import('./fakeDb.js');
const { hash } = await import('../server/src/lib/session.js');
const { default: rooms } = await import('../server/src/routes/landlordRooms.js');
const { default: tenants } = await import('../server/src/routes/tenants.js');
const { default: rent } = await import('../server/src/routes/rent.js');

const app = express().use(express.json()).use('/api/landlord/rooms', rooms).use('/api/landlord/tenants', tenants).use('/api/rent', rent);

// two landlords and two tenants, each signed in on their own device
const people = [
  { id: 10, name: 'Kofi', role: 'landlord', token: 'tok-kofi' },
  { id: 20, name: 'Esi', role: 'landlord', token: 'tok-esi' },
  { id: 30, name: 'Ama', role: 'tenant', token: 'tok-ama' },
  { id: 40, name: 'Yaw', role: 'tenant', token: 'tok-yaw' },
].map((p) => ({ ...p, phone: '024000000' + p.id, tokenHash: hash(p.token) }));
const as = (name) => 'agx_sid=' + people.find((p) => p.name === name).token;

// Kofi owns room 1 and tenant 5 (Ama); Esi owns room 2 and tenant 6 (Yaw)
const ROOMS = [
  { id: 1, landlord_id: 10, removed_at: null },
  { id: 2, landlord_id: 20, removed_at: null },
];
const TENANTS = [
  { id: 5, landlord_id: 10, user_id: 30, left_at: null, name: 'Ama', start: '2026-01-01', paid_months: 3 },
  { id: 6, landlord_id: 20, user_id: 40, left_at: null, name: 'Yaw', start: '2026-01-01', paid_months: 2 },
];

beforeEach(() => {
  db.reset();
  signIn(db, people);
  // the queries the routes use to find a room or tenant: by its id AND the signed-in landlord
  db.on(/from rooms where id = \$1 and landlord_id = \$2/, ([id, me]) => ROOMS.filter((r) => String(r.id) === String(id) && r.landlord_id === me));
  db.on(/update rooms set removed_at = now\(\).* where id = \$1 and landlord_id = \$2/, ([id, me]) => {
    const r = ROOMS.filter((x) => String(x.id) === String(id) && x.landlord_id === me);
    return { rows: [], rowCount: r.length };
  });
  db.on(/from tenants t where t.id = \$1 and t.landlord_id = \$2/, ([id, me]) => TENANTS.filter((t) => String(t.id) === String(id) && t.landlord_id === me));
  // My rent: the tenancy is found by the signed-in tenant's own user id
  db.on(/from tenants t join users u on u.id = t.landlord_id/, ([me]) => TENANTS.filter((t) => t.user_id === me).map((t) => ({ ...t, landlord: 'x', landlord_phone: '0' })));
  db.on(/count\(\*\)::int as n from tenants/, () => [{ n: 0 }]);
});

describe('landlord rooms', () => {
  it('opens your own room', async () => {
    const res = await request(app).get('/api/landlord/rooms/1').set('cookie', as('Kofi'));
    expect(res.status).toBe(200);
    expect(res.body.room.id).toBe(1);
  });

  it("doesn't open another landlord's room", async () => {
    const res = await request(app).get('/api/landlord/rooms/2').set('cookie', as('Kofi'));
    expect(res.status).toBe(404);
  });

  it("can't change another landlord's room", async () => {
    const res = await request(app).put('/api/landlord/rooms/2').set('cookie', as('Kofi')).send({ type: 'Single room' });
    expect(res.status).toBe(404);
    expect(db.seen.some((q) => /^update rooms set/.test(q.sql.trim()))).toBe(false);
  });

  it("can't take another landlord's room off the map", async () => {
    const res = await request(app).delete('/api/landlord/rooms/2').set('cookie', as('Kofi'));
    expect(res.status).toBe(404);
  });

  it('is closed to tenants and to people not signed in', async () => {
    expect((await request(app).get('/api/landlord/rooms/1').set('cookie', as('Ama'))).status).toBe(403);
    expect((await request(app).get('/api/landlord/rooms/1')).status).toBe(401);
  });
});

describe('landlord tenants', () => {
  it("doesn't show another landlord's tenant", async () => {
    const res = await request(app).get('/api/landlord/tenants/6').set('cookie', as('Kofi'));
    expect(res.status).toBe(404);
  });

  it("can't record a payment for another landlord's tenant", async () => {
    const res = await request(app).post('/api/landlord/tenants/6/payments').set('cookie', as('Kofi')).send({ months: 1, method: 'Cash' });
    expect(res.status).toBe(404);
    expect(db.seen.some((q) => /insert into rent_payments/.test(q.sql))).toBe(false);
  });
});

describe('my rent (tenants)', () => {
  it("shows only the signed-in tenant's own tenancy", async () => {
    const res = await request(app).get('/api/rent').set('cookie', as('Ama'));
    expect(res.status).toBe(200);
    expect(res.body.tenancy.id).toBe(5);
    // the lookup used Ama's own id, never one from the request
    const lookup = db.seen.find((q) => /from tenants t join users u/.test(q.sql));
    expect(lookup.params).toEqual([30]);
  });

  it('ignores a tenancy id slipped into the address', async () => {
    const res = await request(app).get('/api/rent?tenant=6&id=6').set('cookie', as('Ama'));
    expect(res.body.tenancy.id).toBe(5);
  });

  it('is closed to a landlord-only account', async () => {
    const res = await request(app).get('/api/rent').set('cookie', as('Kofi'));
    expect(res.status).toBe(403);
  });
});

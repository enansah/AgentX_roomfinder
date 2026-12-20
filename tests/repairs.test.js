// Repairs: a tenant sees and changes only their own requests; a landlord only their tenants'
import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';

const db = vi.hoisted(() => ({}));
vi.mock('../server/src/db.js', async () => {
  const { fakeDb } = await import('./fakeDb.js');
  Object.assign(db, fakeDb());
  return { query: (...a) => db.query(...a), pool: { connect: (...a) => db.pool.connect(...a) }, dbIsUp: async () => true };
});
const pushes = vi.hoisted(() => []);
vi.mock('../server/src/lib/push.js', () => ({ sendPush: vi.fn(async (kind, id, msg) => (pushes.push({ id, ...msg }), 1)) }));

const { signIn } = await import('./fakeDb.js');
const { hash } = await import('../server/src/lib/session.js');
const { default: repairs } = await import('../server/src/routes/repairs.js');

const app = express().use(express.json()).use('/api/repairs', repairs);
app.use((err, req, res, next) => res.status(500).json({ error: err.message })); // eslint-disable-line no-unused-vars

// Kofi is Ama's landlord; Esi is Yaw's landlord
const people = [
  { id: 10, name: 'Kofi Mensah', role: 'landlord', token: 'tok-kofi' },
  { id: 20, name: 'Esi Owusu', role: 'landlord', token: 'tok-esi' },
  { id: 30, name: 'Ama Serwaa', role: 'tenant', token: 'tok-ama' },
  { id: 40, name: 'Yaw Darko', role: 'tenant', token: 'tok-yaw' },
].map((p) => ({ ...p, phone: '024000000' + p.id, tokenHash: hash(p.token) }));
const as = (name) => 'agx_sid=' + people.find((p) => p.name.startsWith(name)).token;

let TENANTS, REPAIRS, NOTES, UPLOADS, nextId;
// a repair row as the LIST query gives it
const row = (q) => {
  const t = TENANTS.find((x) => x.id === q.tenant_id);
  return { ...q, tenant: t.name, tenant_phone: '0240', room: t.room, room_id: 3, tenant_user: t.user_id, landlord: people.find((p) => p.id === q.landlord_id).name, notes: [] };
};
beforeEach(() => {
  pushes.length = 0;
  TENANTS = [
    { id: 5, landlord_id: 10, user_id: 30, name: 'Ama Serwaa', room: 'Room 2', landlord: 'Kofi Mensah' },
    { id: 6, landlord_id: 20, user_id: 40, name: 'Yaw Darko', room: 'Room 9', landlord: 'Esi Owusu' },
  ];
  REPAIRS = [{ id: 1, tenant_id: 6, landlord_id: 20, category: 'water', body: 'No water', urgent: false, photos: [], status: 'sent', reopened: 0 }];
  NOTES = [];
  UPLOADS = [
    { id: 70, user_id: 30, kind: 'repair' },
    { id: 71, user_id: 40, kind: 'repair' },
  ];
  nextId = 100;
  db.reset();
  signIn(db, people);
  db.on(/from tenants t join users u on u\.id = t\.landlord_id where t\.user_id = \$1 and t\.left_at is null/, ([me]) => TENANTS.filter((t) => t.user_id === me));
  db.on(/from uploads where id = any/, ([ids, me]) => UPLOADS.filter((u) => ids.includes(String(u.id)) && u.user_id === me));
  db.on(/select count\(\*\)::int as n from repair_requests/, () => [{ n: 0 }]);
  db.on(/insert into repair_requests/, (p) => {
    const q = { id: nextId++, tenant_id: p[0], landlord_id: p[1], category: p[3], body: p[4], urgent: p[5], photos: p[6], status: 'sent', reopened: 0 };
    REPAIRS.push(q);
    return [q];
  });
  db.on(/insert into repair_notes/, (p) => (NOTES.push(p), []));
  // the tenant's own list
  db.on(/where q\.tenant_id = \$1 and t\.user_id = \$2/, ([tid, me]) =>
    REPAIRS.filter((q) => q.tenant_id === tid && TENANTS.find((t) => t.id === q.tenant_id).user_id === me).map(row),
  );
  // one repair, as its tenant or as its landlord
  db.on(/where q\.id = \$1 and t\.user_id = \$2/, ([id, me]) =>
    REPAIRS.filter((q) => String(q.id) === String(id) && TENANTS.find((t) => t.id === q.tenant_id).user_id === me).map(row),
  );
  db.on(/where q\.id = \$1 and q\.landlord_id = \$2/, ([id, me]) => REPAIRS.filter((q) => String(q.id) === String(id) && q.landlord_id === me).map(row));
  db.on(/where q\.landlord_id = \$1 and t\.left_at is null/, ([me]) => REPAIRS.filter((q) => q.landlord_id === me).map(row));
  db.on(/update repair_requests set status = \$2/, ([id, st]) => (Object.assign(REPAIRS.find((q) => String(q.id) === String(id)), { status: st }), []));
  db.on(/update repair_requests set status = 'closed'/, ([id]) => (Object.assign(REPAIRS.find((q) => String(q.id) === String(id)), { status: 'closed' }), []));
  db.on(/update repair_requests set status = 'cancelled'/, ([id]) => (Object.assign(REPAIRS.find((q) => String(q.id) === String(id)), { status: 'cancelled' }), []));
  db.on(/update repair_requests set status = 'sent'/, ([id]) => (Object.assign(REPAIRS.find((q) => String(q.id) === String(id)), { status: 'sent' }), []));
});

const ask = (who, body = { category: 'plumbing', body: 'The sink leaks', urgent: true, photos: [70] }) =>
  request(app).post('/api/repairs').set('Cookie', as(who)).send(body);

describe('tenant', () => {
  it('asks for a repair with their own photo, and the landlord gets an urgent alert', async () => {
    const r = await ask('Ama');
    expect(r.status).toBe(201);
    expect(REPAIRS.at(-1)).toMatchObject({ tenant_id: 5, landlord_id: 10, category: 'plumbing', urgent: true });
    expect(pushes[0]).toMatchObject({ id: 10, title: 'Urgent repair: Plumbing' });
  });
  it("can't attach someone else's photo", async () => {
    expect((await ask('Ama', { category: 'water', body: 'x', photos: [71] })).status).toBe(400);
  });
  it('sees only their own requests', async () => {
    await ask('Ama');
    const r = await request(app).get('/api/repairs/mine').set('Cookie', as('Ama'));
    expect(r.body.repairs.map((q) => q.tenantId)).toEqual(['5']);
    expect(r.body.repairs[0].photos).toEqual(['/api/files/70']);
  });
  it("can't cancel, confirm or reopen someone else's request", async () => {
    for (const act of ['cancel', 'confirm', 'reopen']) expect((await request(app).post(`/api/repairs/1/${act}`).set('Cookie', as('Ama')).send({ note: 'x' })).status).toBe(404);
    expect(REPAIRS[0].status).toBe('sent');
  });
  it('cancels their own, and confirms or reopens one marked fixed', async () => {
    expect((await request(app).post('/api/repairs/1/cancel').set('Cookie', as('Yaw'))).status).toBe(200);
    expect(REPAIRS[0].status).toBe('cancelled');
    REPAIRS[0].status = 'fixed';
    expect((await request(app).post('/api/repairs/1/reopen').set('Cookie', as('Yaw')).send({ note: 'Still drips' })).status).toBe(200);
    expect(REPAIRS[0].status).toBe('sent');
    REPAIRS[0].status = 'fixed';
    expect((await request(app).post('/api/repairs/1/confirm').set('Cookie', as('Yaw'))).status).toBe(200);
    expect(REPAIRS[0].status).toBe('closed');
  });
});

describe('landlord', () => {
  it("sees only their own tenants' requests, with a count of new ones", async () => {
    await ask('Ama');
    const kofi = await request(app).get('/api/repairs/landlord').set('Cookie', as('Kofi'));
    expect(kofi.body.repairs.map((q) => q.tenant)).toEqual(['Ama Serwaa']);
    expect(kofi.body.fresh).toBe(1);
    const esi = await request(app).get('/api/repairs/landlord').set('Cookie', as('Esi'));
    expect(esi.body.repairs.map((q) => q.tenant)).toEqual(['Yaw Darko']);
  });
  it("can't change another landlord's request", async () => {
    expect((await request(app).post('/api/repairs/1/status').set('Cookie', as('Kofi')).send({ status: 'fixed' })).status).toBe(404);
    expect(REPAIRS[0].status).toBe('sent');
  });
  it('moves their own along, and the tenant is told', async () => {
    const r = await request(app).post('/api/repairs/1/status').set('Cookie', as('Esi')).send({ status: 'doing', note: 'Plumber comes Monday' });
    expect(r.status).toBe(200);
    expect(REPAIRS[0].status).toBe('doing');
    expect(pushes.at(-1)).toMatchObject({ id: 40, body: 'Plumber comes Monday' });
    expect((await request(app).post('/api/repairs/1/status').set('Cookie', as('Esi')).send({ status: 'closed' })).status).toBe(400);
  });
});

// Deleting an account: its phone alerts go with it, and a hostel's only manager has to sort the hostel out first
import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';

const db = vi.hoisted(() => ({}));
vi.mock('../server/src/db.js', async () => {
  const { fakeDb } = await import('./fakeDb.js');
  Object.assign(db, fakeDb());
  return { query: (...a) => db.query(...a), pool: { connect: (...a) => db.pool.connect(...a) }, dbIsUp: async () => true };
});
vi.mock('../server/src/lib/storage.js', () => ({ removeFile: vi.fn(async () => {}) }));
vi.mock('../server/src/lib/voice.js', () => ({ dropVoice: vi.fn(async () => {}) }));

const { signIn } = await import('./fakeDb.js');
const { hash } = await import('../server/src/lib/session.js');
const { default: account } = await import('../server/src/routes/account.js');

const app = express().use(express.json()).use('/api/account', account);
app.use((err, req, res, next) => res.status(500).json({ error: err.message })); // eslint-disable-line no-unused-vars

const people = [
  { id: 10, name: 'Kofi Mensah', role: 'hostel', token: 'tok-kofi' },
  { id: 20, name: 'Ama Serwaa', role: 'tenant', token: 'tok-ama' },
].map((p) => ({ ...p, phone: '024000000' + p.id, tokenHash: hash(p.token) }));
const as = (name) => 'agx_sid=' + people.find((p) => p.name.startsWith(name)).token;

// hostels each person is the only manager of (live ones)
let ONLY;
beforeEach(() => {
  ONLY = { 10: ['Unity Hostel'], 20: [] };
  db.reset();
  signIn(db, people);
  db.on(/from hostel_staff s join hostels h on h\.id = s\.hostel_id/, ([me]) => (ONLY[me] || []).map((name) => ({ name })));
});
const deleted = (table) => db.seen.filter((q) => q.sql.startsWith('delete from ' + table));

describe('deleting an account', () => {
  it("removes the account and its phone alerts, and nothing of another's", async () => {
    const r = await request(app).delete('/api/account').set('Cookie', as('Ama')).send({ confirm: 'delete' });
    expect(r.status).toBe(200);
    expect(deleted('users')[0].params).toEqual([20]);
    const push = deleted('push_subscriptions');
    expect(push).toHaveLength(1);
    expect(push[0].sql).toContain('kind = $1 and owner_id = $2');
    expect(push[0].params).toEqual(['user', 20]);
  });

  it("is blocked while they are a live hostel's only manager, and nothing is removed", async () => {
    const r = await request(app).delete('/api/account').set('Cookie', as('Kofi')).send({ confirm: 'DELETE' });
    expect(r.status).toBe(409);
    expect(r.body.error).toContain('Unity Hostel');
    expect(r.body.error).toContain('Contact AGENTX support');
    expect(deleted('users')).toHaveLength(0);
    expect(deleted('push_subscriptions')).toHaveLength(0);
  });

  it('goes ahead once the hostel has another manager (or is removed)', async () => {
    ONLY[10] = [];
    const r = await request(app).delete('/api/account').set('Cookie', as('Kofi')).send({ confirm: 'DELETE' });
    expect(r.status).toBe(200);
    expect(deleted('users')[0].params).toEqual([10]);
  });

  it('the check only counts hostels with no other manager, and not ones still waiting for the owner', async () => {
    await request(app).get('/api/account/delete-check').set('Cookie', as('Kofi'));
    const q = db.seen.find((x) => /from hostel_staff s join hostels h/.test(x.sql)).sql;
    expect(q).toContain("s.role = 'manager'");
    expect(q).toContain('not h.pending');
    expect(q).toContain('o.user_id <> $1');
  });

  it('the Delete account screen is told why before they type anything', async () => {
    const kofi = await request(app).get('/api/account/delete-check').set('Cookie', as('Kofi'));
    expect(kofi.body.block).toContain('Unity Hostel');
    const ama = await request(app).get('/api/account/delete-check').set('Cookie', as('Ama'));
    expect(ama.body.block).toBeNull();
  });
});

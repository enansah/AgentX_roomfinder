// Rent receipts and statements: only the tenant and their landlord get the PDFs; the public check shows nothing personal
import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';

const db = vi.hoisted(() => ({}));
vi.mock('../server/src/db.js', async () => {
  const { fakeDb } = await import('./fakeDb.js');
  Object.assign(db, fakeDb());
  return { query: (...a) => db.query(...a), pool: { connect: (...a) => db.pool.connect(...a) }, dbIsUp: async () => true };
});

const { signIn } = await import('./fakeDb.js');
const { hash } = await import('../server/src/lib/session.js');
const R = await import('../server/src/lib/receipts.js');
const { default: receipts } = await import('../server/src/routes/receipts.js');

const app = express().use('/api/receipts', receipts);
app.use((err, req, res, next) => res.status(500).json({ error: err.message })); // eslint-disable-line no-unused-vars

// Kofi is Ama's landlord; Esi is another landlord; Yaw is another tenant
const people = [
  { id: 10, name: 'Kofi Mensah', role: 'landlord', token: 'tok-kofi' },
  { id: 20, name: 'Esi Owusu', role: 'landlord', token: 'tok-esi' },
  { id: 30, name: 'Ama Serwaa', role: 'tenant', token: 'tok-ama' },
  { id: 40, name: 'Yaw Darko', role: 'tenant', token: 'tok-yaw' },
].map((p) => ({ ...p, phone: '024000000' + p.id, tokenHash: hash(p.token) }));
const as = (name) => 'agx_sid=' + people.find((p) => p.name.startsWith(name)).token;

const TENANCY = { id: 5, tenant: 'Ama Serwaa', room: 'Room 2', rent: 800, start: '2026-01-01', paid_months: 6, user_id: 30, landlord_id: 10, landlord: 'Kofi Mensah', type: 'Single room', area: 'Kotei', gps_address: null };
const PAY = { ref: 'AGX-123456', months: 3, from_month: 3, amount: 2400, charge: '36.00', source: 'app', method: 'MoMo', paid_at: '2026-04-02T09:00:00Z', check_code: 'abc123def0' };

beforeEach(() => {
  db.reset();
  signIn(db, people);
  db.on(/where p\.ref = \$1/, ([ref]) => (ref === PAY.ref ? [{ ...TENANCY, tenant_id: 5, ...PAY }] : []));
  db.on(/from tenants t join users u on u\.id = t\.landlord_id left join rooms r on r\.id = t\.room_id where t\.id = \$1/, ([id]) => (String(id) === '5' ? [TENANCY] : []));
  db.on(/from rent_payments where tenant_id = \$1/, () => [PAY]);
  db.on(/from rent_payments where ref = \$1 and/, ([ref, code]) => (ref === PAY.ref && code === PAY.check_code ? [PAY] : []));
});

const pdf = (path, who) => {
  const r = request(app).get('/api/receipts' + path).buffer(true).parse((res, cb) => {
    const parts = [];
    res.on('data', (c) => parts.push(c));
    res.on('end', () => cb(null, Buffer.concat(parts)));
  });
  return who ? r.set('Cookie', as(who)) : r;
};

describe('receipt PDF', () => {
  it('goes to the tenant and to their landlord', async () => {
    for (const who of ['Ama', 'Kofi']) {
      const r = await pdf('/receipt/AGX-123456', who);
      expect(r.status).toBe(200);
      expect(r.headers['content-type']).toBe('application/pdf');
      expect(r.body.subarray(0, 5).toString()).toBe('%PDF-');
    }
  });
  it('is not found for another landlord or tenant, and needs a sign-in', async () => {
    expect((await pdf('/receipt/AGX-123456', 'Esi')).status).toBe(404);
    expect((await pdf('/receipt/AGX-123456', 'Yaw')).status).toBe(404);
    expect((await pdf('/receipt/AGX-123456')).status).toBe(401);
    expect((await pdf('/receipt/AGX-999999', 'Ama')).status).toBe(404);
  });
});

describe('yearly statement PDF', () => {
  it('goes to the tenant and to their landlord', async () => {
    for (const who of ['Ama', 'Kofi']) {
      const r = await pdf('/statement/5/2026', who);
      expect(r.status).toBe(200);
      expect(r.body.subarray(0, 5).toString()).toBe('%PDF-');
    }
  });
  it('is not found for others, for a year before the tenancy or in the future', async () => {
    expect((await pdf('/statement/5/2026', 'Esi')).status).toBe(404);
    expect((await pdf('/statement/5/2026', 'Yaw')).status).toBe(404);
    expect((await pdf('/statement/5/2025', 'Ama')).status).toBe(404);
    expect((await pdf('/statement/5/' + (new Date().getUTCFullYear() + 1), 'Ama')).status).toBe(404);
  });
  it('adds up the year and the balance', () => {
    // 6 months paid from January; on 20 Dec, 12 are due: 6 months owed
    const s = R.yearSummary(TENANCY, [PAY], 2026, new Date('2026-12-20T00:00:00Z'));
    expect(s.paid).toBe(2400);
    expect(s.charges).toBe(36);
    expect(s.monthsPaid).toBe(6);
    expect(s.owed).toBe(6);
    expect(s.owedAmount).toBe(4800);
    // in March, 3 are due: 3 paid ahead
    expect(R.yearSummary(TENANCY, [PAY], 2026, new Date('2026-03-10T00:00:00Z')).ahead).toBe(3);
  });
});

describe('public receipt check', () => {
  it('confirms a real receipt with only its number, amount, date and how it was confirmed', async () => {
    const r = await request(app).get('/api/receipts/check/AGX-123456/abc123def0');
    expect(r.body).toEqual({ valid: true, ref: 'AGX-123456', amount: 2436, paidAt: PAY.paid_at, byApp: true });
    expect(JSON.stringify(r.body)).not.toMatch(/Ama|Kofi|Room|Kotei/);
  });
  it('says not valid for a wrong code', async () => {
    expect((await request(app).get('/api/receipts/check/AGX-123456/ffffffffff')).body).toEqual({ valid: false });
    expect((await request(app).get('/api/receipts/check/nonsense/x')).body).toEqual({ valid: false });
  });
});

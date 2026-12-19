// Payments coming in from Paystack: the webhook's signature, cedis only, the full amount, and adding what was bought only once
import { describe, it, expect, vi, beforeEach } from 'vitest';
import crypto from 'node:crypto';
import express from 'express';
import request from 'supertest';

const db = vi.hoisted(() => ({}));
vi.mock('../server/src/db.js', async () => {
  const { fakeDb } = await import('./fakeDb.js');
  Object.assign(db, fakeDb());
  return { query: (...a) => db.query(...a), pool: { connect: (...a) => db.pool.connect(...a) }, dbIsUp: async () => true };
});
vi.mock('../server/src/lib/sms.js', () => ({ sendSms: vi.fn(async () => ({ ok: true })) }));
vi.mock('../server/src/lib/push.js', () => ({ sendPush: vi.fn(async () => {}), pushHostelStaff: vi.fn(async () => {}), hostelSender: vi.fn(async () => null) }));

const { default: payments } = await import('../server/src/routes/payments.js');
const { paidInFull, signedByProvider } = await import('../server/src/lib/payments.js');

const KEY = process.env.PAYSTACK_SECRET_KEY; // a made-up key, set in vitest.config.mjs
const app = express().use('/api/payments', payments);
const sign = (body) => crypto.createHmac('sha512', KEY).update(body).digest('hex');

// one payment of 100 SMS: GH₵5.00 plus the provider's charge = GH₵5.10, so 510 pesewas
let pay;
beforeEach(() => {
  db.reset();
  pay = { id: 1, ref: 'AGX-T1', user_id: 7, purpose: 'sms', qty: 100, amount: '5.00', charge: '0.10', total: '5.10', status: 'pending', applied_at: null };
  db.on(/select \* from payments where ref = \$1/, ([ref]) => (ref === pay.ref ? [{ ...pay }] : []));
  db.on(/update payments set status = 'success'/, ([ref]) => {
    if (ref !== pay.ref) return [];
    pay.status = 'success';
    return [{ ...pay }];
  });
  db.on(/update payments set applied_at = now\(\)/, () => {
    pay.applied_at = new Date();
    return { rows: [], rowCount: 1 };
  });
});

// send the webhook as Paystack would
function hook(data, { signature } = {}) {
  const body = JSON.stringify({ event: 'charge.success', data: { reference: pay.ref, ...data } });
  return request(app)
    .post('/api/payments/webhook')
    .set('content-type', 'application/json')
    .set('x-paystack-signature', signature ?? sign(body))
    .send(body);
}
const smsAdded = () => db.seen.filter((q) => /update users set sms_extra = sms_extra/.test(q.sql)).length;

describe('payment webhook', () => {
  it('turns away a message without the right signature', async () => {
    const res = await hook({ currency: 'GHS', amount: 510 }, { signature: 'not-a-real-signature' });
    expect(res.status).toBe(401);
    expect(pay.status).toBe('pending');
  });

  it('adds what was bought when it is paid in cedis, in full', async () => {
    const res = await hook({ currency: 'GHS', amount: 510 });
    expect(res.status).toBe(200);
    expect(pay.status).toBe('success');
    expect(smsAdded()).toBe(1);
  });

  it('ignores a payment in another currency', async () => {
    const res = await hook({ currency: 'USD', amount: 510 });
    expect(res.status).toBe(200); // answered, so Paystack stops resending, but nothing is added
    expect(pay.status).toBe('pending');
    expect(smsAdded()).toBe(0);
  });

  it('ignores a payment for less than was asked', async () => {
    await hook({ currency: 'GHS', amount: 100 });
    expect(pay.status).toBe('pending');
    expect(smsAdded()).toBe(0);
  });

  it('adds it only once when the same message comes twice', async () => {
    await hook({ currency: 'GHS', amount: 510 });
    await hook({ currency: 'GHS', amount: 510 });
    expect(pay.status).toBe('success');
    expect(smsAdded()).toBe(1);
  });
});

describe('payment checks', () => {
  it('checks the signature against the secret key', () => {
    const raw = Buffer.from('{"event":"charge.success"}');
    expect(signedByProvider(raw, sign(raw))).toBe(true);
    expect(signedByProvider(raw, sign(Buffer.from('{"event":"other"}')))).toBe(false);
    expect(signedByProvider(raw, '')).toBe(false);
  });

  it('wants cedis and the exact amount in pesewas', () => {
    const p = { ref: 'X', total: '49.96' };
    expect(paidInFull(p, { currency: 'GHS', amount: 4996 })).toBe(true);
    expect(paidInFull(p, { currency: 'NGN', amount: 4996 })).toBe(false);
    expect(paidInFull(p, { currency: 'GHS', amount: 4995 })).toBe(false);
    expect(paidInFull(null, { currency: 'GHS', amount: 4996 })).toBe(false);
  });
});

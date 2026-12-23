// Signing in with a phone number and a 6-digit code (server/src/routes/auth.js)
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

const { default: auth } = await import('../server/src/routes/auth.js');
const { hash } = await import('../server/src/lib/session.js');

const PHONE = '0241234567';
const app = express().use(express.json()).use('/api/auth', auth);

// one code in the database, as sendCode would have saved it
function codeRow(code, extra = {}) {
  return { id: 1, code_hash: hash(PHONE + ':' + code), attempts: 0, expired: false, ...extra };
}

beforeEach(() => {
  db.reset();
  db.on(/select id, phone, email from users where phone/, () => [{ id: 7, phone: PHONE, email: null }]);
  db.on(/name, role, photo_url, verified from users where id/, () => [{ id: 7, phone: PHONE, name: 'Ama Mensah', role: 'tenant', verified: true }]);
});

describe('sign in', () => {
  it('signs in with the right code and sets the sign-in cookie', async () => {
    db.on(/from login_codes where phone = \$1 and purpose/, () => [codeRow('123456')]);
    const res = await request(app).post('/api/auth/verify').send({ phone: PHONE, purpose: 'signin', code: '123456' });
    expect(res.status).toBe(200);
    expect(res.body.user.id).toBe(7);
    expect(res.headers['set-cookie']?.join(';')).toMatch(/agx_sid=[^;]+; .*HttpOnly/);
    // the code is used up, and only the token's hash is saved
    expect(db.seen.some((q) => /update login_codes set used_at/.test(q.sql))).toBe(true);
    const saved = db.seen.find((q) => /insert into sessions/.test(q.sql));
    expect(saved.params[0]).toMatch(/^[0-9a-f]{64}$/);
  });

  it('turns down a wrong code and counts the try', async () => {
    db.on(/from login_codes where phone = \$1 and purpose/, () => [codeRow('123456')]);
    const res = await request(app).post('/api/auth/verify').send({ phone: PHONE, purpose: 'signin', code: '654321' });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/not right/);
    expect(res.headers['set-cookie']).toBeUndefined();
    expect(db.seen.some((q) => /attempts = attempts \+ 1/.test(q.sql))).toBe(true);
  });

  it('turns down an expired code', async () => {
    db.on(/from login_codes where phone = \$1 and purpose/, () => [codeRow('123456', { expired: true })]);
    const res = await request(app).post('/api/auth/verify').send({ phone: PHONE, purpose: 'signin', code: '123456' });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/expired/);
  });

  it('locks the code after too many wrong tries, even when the right one comes', async () => {
    db.on(/from login_codes where phone = \$1 and purpose/, () => [codeRow('123456', { attempts: 5 })]);
    const res = await request(app).post('/api/auth/verify').send({ phone: PHONE, purpose: 'signin', code: '123456' });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/Too many wrong tries/);
    expect(res.headers['set-cookie']).toBeUndefined();
  });

  it('asks for 6 digits before looking anything up', async () => {
    const res = await request(app).post('/api/auth/verify').send({ phone: PHONE, purpose: 'signin', code: '12' });
    expect(res.status).toBe(400);
    expect(db.seen.some((q) => /login_codes/.test(q.sql))).toBe(false);
  });

  it("won't send a sign-in code to a number with no account", async () => {
    db.on(/select id, phone, email from users where phone/, () => []);
    const res = await request(app).post('/api/auth/code').send({ phone: PHONE, purpose: 'signin' });
    expect(res.status).toBe(404);
  });

  it('only lets a signed-in device see who it is', async () => {
    const res = await request(app).get('/api/auth/me');
    expect(res.status).toBe(401);
  });
});

// Creating an account with a typed email (no Google, no phone number)
describe('sign up with an email', () => {
  const EMAIL = 'ama@example.com';
  const send = (path, body) => request(app).post('/api/auth/' + path).send({ login: ' Ama@Example.com ', purpose: 'signup', ...body });
  const emailCode = () => [{ id: 1, code_hash: hash(EMAIL + ':123456'), attempts: 0, expired: false }];

  it('tells an email that already has an account to sign in instead', async () => {
    db.on(/from users where lower\(email\)/, () => [{ id: 7, phone: null, email: EMAIL }]);
    const res = await send('code');
    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/^This email already has/);
  });

  it('makes the account with the email and no number', async () => {
    db.on(/from users where lower\(email\)/, () => []);
    db.on(/from login_codes where phone = \$1 and purpose/, emailCode);
    db.on(/insert into users/, () => [{ id: 7 }]);
    const res = await send('verify', { code: '123456', name: 'Ama Mensah', role: 'tenant', agreed: true });
    expect(res.status).toBe(201);
    const made = db.seen.find((q) => /insert into users/.test(q.sql));
    expect(made.params.slice(0, 3)).toEqual([null, EMAIL, null]);
  });

  it('makes no account without the right code', async () => {
    db.on(/from login_codes where phone = \$1 and purpose/, emailCode);
    const res = await send('verify', { code: '654321', name: 'Ama Mensah', role: 'tenant', agreed: true });
    expect(res.status).toBe(400);
    expect(db.seen.some((q) => /insert into users/.test(q.sql))).toBe(false);
  });
});

describe('keep me signed in', () => {
  const signIn = async (keep) => {
    db.on(/from login_codes where phone = \$1 and purpose/, () => [codeRow('123456')]);
    const res = await request(app).post('/api/auth/verify').send({ phone: PHONE, purpose: 'signin', code: '123456', keep });
    return Number(res.headers['set-cookie'].find((c) => c.startsWith('agx_sid=')).match(/Max-Age=(\d+)/)[1]) / 3600;
  };
  it('lasts 30 days when ticked, or when the page has no box', async () => {
    expect(await signIn(true)).toBe(720);
    expect(await signIn(undefined)).toBe(720);
  });
  it('lasts 12 hours when not ticked, also after the browser is closed', async () => {
    expect(await signIn(false)).toBe(12);
  });
});

describe('the code before changing where money is paid', () => {
  const NEW = { kind: 'momo', network: 'mtn', bank: null, number: '0244000111' };
  it('is refused when the number and email were both changed in the last 24 hours', async () => {
    const { sendPayoutCode, badPayoutCode } = await import('../server/src/lib/payoutCode.js');
    db.on(/phone_at is null/, () => [{ phone: null, email: null }]);
    expect((await sendPayoutCode(7)).status).toBe(403);
    expect(await badPayoutCode(7, undefined, '123456')).toMatch(/24 hours/);
  });
  it('is not needed when nothing changes', async () => {
    const { samePayout } = await import('../server/src/lib/payoutCode.js');
    const row = { payout_kind: 'momo', payout_network: 'mtn', payout_bank: null, payout_number: '0244000111' };
    expect(samePayout(row, NEW)).toBe(true);
    expect(samePayout({ ...row, payout_number: '0244000222' }, NEW)).toBe(false);
  });
});

describe('a code that could not be sent', () => {
  it('says so and drops the code, so they can ask again', async () => {
    const { sendSms } = await import('../server/src/lib/sms.js');
    db.on(/from login_codes where phone = \$1 and created_at/, () => [{ hour: 0, day: 0, just: 0 }]);
    db.on(/insert into login_codes/, () => [{ id: 5 }]);
    sendSms.mockResolvedValueOnce(false);
    const res = await request(app).post('/api/auth/code').send({ phone: PHONE, purpose: 'signin' });
    expect(res.status).toBe(503);
    expect(res.body.error).toMatch(/could not send the SMS/);
    expect(db.seen.some((q) => /delete from login_codes where id/.test(q.sql))).toBe(true);
  });
});

// Profile photo uploads: every kind of signed-in account can send its own photo
import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';

const db = vi.hoisted(() => ({}));
vi.mock('../server/src/db.js', async () => {
  const { fakeDb } = await import('./fakeDb.js');
  Object.assign(db, fakeDb());
  return { query: (...a) => db.query(...a), pool: { connect: (...a) => db.pool.connect(...a) }, dbIsUp: async () => true };
});
vi.mock('../server/src/lib/storage.js', () => ({
  saveFile: vi.fn(async () => '/uploads/x.jpg'),
  UPLOAD_DIR: '.',
  PRIVATE_DIR: '.',
  fileOnDisk: () => null,
}));

const { signIn } = await import('./fakeDb.js');
const { hash } = await import('../server/src/lib/session.js');
const { default: uploads } = await import('../server/src/routes/uploads.js');
const app = express().use('/api/uploads', uploads);
app.use((err, req, res, next) => res.status(500).json({ error: err.message })); // eslint-disable-line no-unused-vars

// the smallest JPEG start the upload accepts
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
const send = (url, cookie) => request(app).post(url).set('Cookie', cookie).set('Content-Type', 'application/octet-stream').send(JPG);

beforeEach(() => {
  db.reset();
  // a landlord, renter or hostel manager (app accounts)
  signIn(db, [{ id: 7, name: 'Kofi Mensah', role: 'landlord', phone: '0240000007', tokenHash: hash('tok-user') }]);
  // a student
  db.on(/from hostel_student_sessions ss join hostel_students st/, ([h]) => (h === hash('tok-stu') ? [{ id: 3, name: 'Ama' }] : []));
  // a staff member
  db.on(/from staff_sessions ss join staff s/, ([h]) => (h === hash('tok-staff') ? [{ id: 5, name: 'Esi', role: 'manager', active: true }] : []));
  db.on(/insert into uploads/, () => [{ id: 99 }]);
});

describe('profile photo upload', () => {
  it('an app account (landlord, renter, hostel manager)', async () => {
    expect((await send('/api/uploads?kind=photo', 'agx_sid=tok-user')).status).toBe(200);
  });
  it('a student', async () => {
    expect((await send('/api/uploads?kind=photo', 'agx_stu=tok-stu')).status).toBe(200);
  });
  it('a staff member on the staff site', async () => {
    expect((await send('/api/uploads?kind=photo&staff=1', 'agx_staff=tok-staff')).status).toBe(200);
  });
  it('nobody signed in', async () => {
    expect((await send('/api/uploads?kind=photo', '')).status).toBe(401);
  });
});

describe('a device signed in twice', () => {
  it("a student's photo is theirs even when an app account is signed in too", async () => {
    const r = await send('/api/uploads?kind=photo&as=student', 'agx_sid=tok-user; agx_stu=tok-stu');
    expect(r.status).toBe(200);
    const ins = db.seen.find((q) => /insert into uploads/.test(q.sql));
    expect(ins.params.slice(0, 2)).toEqual([null, 3]);
  });
});

describe('a staff sign-in that ended', () => {
  it('is refused on the server, and the page is told so it can show the sign-in', async () => {
    // the session row is gone after an hour with nothing done, so the cookie no longer matches
    expect((await send('/api/uploads?kind=photo&staff=1', 'agx_staff=tok-old')).status).toBe(401);
    globalThis.window ??= new EventTarget();
    const { signedOut } = await import('../client/src/lib/api.js');
    const heard = [];
    globalThis.window.addEventListener('agx-401', (e) => heard.push(e.detail.path));
    signedOut({ status: 401 }, '/api/uploads?kind=photo&staff=1');
    signedOut({ status: 200 }, '/staff/me');
    expect(heard).toEqual(['/api/uploads?kind=photo&staff=1']);
  });
});

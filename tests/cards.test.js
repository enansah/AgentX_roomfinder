// Saved cards that renew a plan: saving the provider's code, charging once, failures, and the bank asking for approval
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const db = vi.hoisted(() => ({}));
vi.mock('../server/src/db.js', async () => {
  const { fakeDb } = await import('./fakeDb.js');
  Object.assign(db, fakeDb());
  return { query: (...a) => db.query(...a), pool: { connect: (...a) => db.pool.connect(...a) }, dbIsUp: async () => true };
});
const sendSms = vi.hoisted(() => vi.fn(async () => true));
vi.mock('../server/src/lib/sms.js', () => ({ sendSms }));
vi.mock('../server/src/lib/push.js', () => ({ sendPush: vi.fn(async () => {}), pushHostelStaff: vi.fn(async () => {}), hostelSender: vi.fn(async () => null), fromHostel: () => undefined }));

const { runRenewals, saveCard } = await import('../server/src/lib/cards.js');
const { netBill, coverBill } = await import('../server/src/lib/hostelPlan.js');
const DAY = 864e5;

// one landlord whose paid time ended a minute ago, with a saved card
let card, pays, answer, sent;
beforeEach(() => {
  db.reset();
  sendSms.mockClear();
  sent = [];
  pays = [];
  card = {
    id: 1, user_id: 7, hostel_id: null, auth_code: 'AUTH_x', email: 'user-7@example.com', brand: 'visa', last4: '4081', auto_on: true,
    try_key: null, tries: 0, try_from: null, remind_key: null, to_id: 7, to_phone: '0240000000',
    joined: new Date(Date.now() - 90 * DAY), plan_paid_until: new Date(Date.now() - 60e3),
  };
  answer = { status: true, data: { status: 'success', currency: 'GHS', amount: 4996 } };
  vi.stubGlobal('fetch', vi.fn(async (url, o) => (sent.push({ url: String(url), body: o?.body && JSON.parse(o.body) }), { ok: true, status: 200, json: async () => answer })));
  db.on(/from saved_cards c left join users u/, () => [{ ...card }]);
  db.on(/insert into payments/, ([ref, user_id, purpose, qty, amount, charge, total, , , renew_key]) => {
    if (pays.some((p) => p.renew_key === renew_key && p.status !== 'failed')) throw Object.assign(new Error('dup'), { code: '23505' });
    pays.push({ id: pays.length + 1, ref, user_id, purpose, qty, amount, charge, total, network: 'card', auto: true, renew_key, status: 'pending', created_at: new Date() });
    return [pays.at(-1)];
  });
  db.on(/update saved_cards set try_key/, ([, key, tries, from]) => (Object.assign(card, { try_key: key, tries, try_from: from }), [{ id: 1 }]));
  db.on(/update payments set status = 'failed'/, ([ref, why]) => (Object.assign(pays.find((p) => p.ref === ref), { status: 'failed', fail_reason: why }), []));
  db.on(/update payments set status = 'success'/, ([ref]) => [Object.assign(pays.find((p) => p.ref === ref), { status: 'success' })]);
});
afterEach(() => vi.unstubAllGlobals());
const charges = () => sent.filter((x) => /charge_authorization/.test(x.url));
const texts = () => sendSms.mock.calls.map((c) => c[1]).join('\n');

describe('card renewals', () => {
  it('charges the price and the payment charge, once', async () => {
    expect((await runRenewals()).paid).toBe(1);
    await runRenewals();
    expect(charges()).toHaveLength(1);
    expect(charges()[0].body).toMatchObject({ authorization_code: 'AUTH_x', amount: 4996, currency: 'GHS' });
    expect(texts()).toMatch(/was charged GH₵49\.96/);
  });

  it('does not charge before the paid time ends, and reminds once in the last 3 days', async () => {
    card.plan_paid_until = new Date(Date.now() + 2 * DAY);
    db.on(/update saved_cards set remind_key/, ([, key]) => ((card.remind_key = key), [{ id: 1 }]));
    expect((await runRenewals()).reminded).toBe(1);
    expect((await runRenewals()).reminded).toBe(0);
    expect(charges()).toHaveLength(0);
  });

  it('tells them when it fails, and does not try again the same day', async () => {
    answer = { status: true, data: { status: 'failed', gateway_response: 'Insufficient Funds' } };
    expect((await runRenewals()).failed).toBe(1);
    expect(texts()).toMatch(/not enough money.*try again on/);
    expect((await runRenewals()).failed).toBe(0);
    expect(charges()).toHaveLength(1);
  });

  it('keeps the bank page when the bank wants an approval', async () => {
    answer = { status: true, data: { paused: true, authorization_url: 'https://checkout.paystack.com/abc' } };
    expect((await runRenewals()).waiting).toBe(1);
    expect(db.seen.find((q) => /set auth_url/.test(q.sql)).params[1]).toBe('https://checkout.paystack.com/abc');
    expect(pays[0].status).toBe('pending');
    expect(texts()).toMatch(/Your bank wants you to approve/);
  });

  it('does not call an error page a no, and does not charge again while it is unsure', async () => {
    fetch.mockImplementation(async (url, o) => (sent.push({ url: String(url), body: o?.body && JSON.parse(o.body) }), { ok: false, status: 502, json: async () => { throw new Error('html'); } }));
    expect((await runRenewals()).waiting).toBe(1);
    expect(pays[0].status).toBe('pending');
    expect(texts()).toBe('');
    await runRenewals();
    expect(charges()).toHaveLength(1);
  });

  it('asks about the failed try first, and adds its money instead of charging again', async () => {
    db.on(/select \* from payments where user_id = \$1 and auto/, () => [{ ...pays[0], ref: 'AGXP-OLD', total: 49.96, purpose: 'plan' }]);
    pays.push({ id: 1, ref: 'AGXP-OLD', status: 'failed', renew_key: 'old' });
    expect((await runRenewals()).paid).toBe(1);
    expect(charges()).toHaveLength(0);
    expect(sent[0].url).toMatch(/verify\/AGXP-OLD/);
  });

  it('waits when a payment by hand is going on', async () => {
    db.on(/status = 'pending' and not auto/, () => [{ ok: 1 }]);
    await runRenewals();
    expect(charges()).toHaveLength(0);
  });
});

describe('saving a card', () => {
  const p = { ref: 'AGXP-1', network: 'card', auto: false, user_id: 7, hostel_id: null };
  const a = { authorization_code: 'AUTH_new', reusable: true, brand: 'Visa', last4: '4081', exp_month: '12', exp_year: '2030' };
  const saved = () => db.seen.filter((q) => /insert into saved_cards/.test(q.sql)).length;
  it('keeps a reusable card once per payment, and never one that is not reusable', async () => {
    let first = true;
    db.on(/card_saved = true/, () => (first ? ((first = false), [{ id: 1 }]) : []));
    await saveCard(p, { authorization: { ...a, reusable: false } });
    expect(saved()).toBe(0);
    await saveCard(p, { authorization: a });
    await saveCard(p, { authorization: a });
    expect(saved()).toBe(1);
  });
});

describe('a hostel card saved before any bill', () => {
  it('takes what was paid off the bill, and always leaves something to pay', () => {
    expect(netBill(8, 1)).toEqual({ amount: 7, credit: 1 });
    expect(netBill('8.00', null)).toEqual({ amount: 8, credit: 0 });
    expect(netBill(4, 10)).toEqual({ amount: 1, credit: 3 });
  });

  it('charges the bill less the GH₵1', async () => {
    Object.assign(card, { user_id: null, hostel_id: 5, bill: '8.00', plan_credit: '1.00', sem_year: 2026, sem_no: 2, hostel: 'Test Hostel' });
    answer.data.amount = 714;
    expect((await runRenewals()).paid).toBe(1);
    expect(charges()[0].body.amount).toBe(714);
    expect(db.seen.find((q) => /insert into payments/.test(q.sql)).params.at(-1)).toBe(1);
  });
});

describe('money towards a hostel bill', () => {
  const h = { plan: 'pro', bill: '16.00', plan_credit: '8.00', trial: false, sem_year: 2026, sem_no: 2 };
  const cover = (x) => (db.on(/for update/, () => [{ ...h, ...x }]), coverBill(db, 5));
  it('pays the bill only when it covers it all', async () => {
    expect(await cover({})).toMatchObject({ paid: false, left: 8 });
    expect(db.seen.some((q) => /set bill = null/.test(q.sql))).toBe(false);
    expect(await cover({ plan_credit: '16.00' })).toMatchObject({ paid: true, left: 0 });
    expect(db.seen.find((q) => /set bill = null/.test(q.sql)).params[1]).toBe('20262');
    expect(await cover({ bill: null })).toMatchObject({ paid: false, left: 0 });
  });
});

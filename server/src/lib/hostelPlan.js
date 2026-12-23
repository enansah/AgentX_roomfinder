import { PgBoss } from 'pg-boss';
import { query } from '../db.js';
import { sendSms } from './sms.js';
import { fromHostel, pushHostelStaff } from './push.js';
import { cedis } from './rent.js';
import { runMondayPayouts } from './staffPay.js';
import { checkPayouts } from './payments.js';
import { sendPlanWarnings } from './plan.js';
import { cardOf, runRenewals } from './cards.js';
import { dropOldIdFiles } from './idcheck.js';
import { VOICE_DAYS, dropVoice } from './voice.js';
import { sendDue as sendRoomAlerts } from './roomAlerts.js';
import { dropOldGuestChats } from './hostelChat.js';
import { tidyAsks } from './roomAsks.js';

// Hostel plans: a price per bed each semester. The semester a hostel joins in is free.
export const HS_PRICE = { basic: 4, pro: 8 };
export const HS_NAME = { basic: 'Basic', pro: 'Pro' };
export const billFor = (plan, beds) => (HS_PRICE[plan] || HS_PRICE.basic) * beds;
// one number per semester ("2026/27 · Semester 2" is 20262), kept on its payments
export const semKey = (h) => h.sem_year * 10 + h.sem_no;
// a semester ends on the date the hostel gave, else around mid-December (Semester 1) or the end of May the next year (Semester 2)
const utcDay = (d) => (d instanceof Date ? new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())) : new Date(String(d).slice(0, 10) + 'T00:00:00Z'));
export const semEnd = (h) =>
  h.sem_end ? utcDay(h.sem_end) : h.sem_no === 2 ? new Date(Date.UTC(h.sem_year + 1, 4, 31)) : new Date(Date.UTC(h.sem_year, 11, 15));
// adding a card before any bill costs this much; it comes off the next bill
export const CARD_FEE = 1;
// what a bill costs after money already paid for it: { amount, credit }. At least GH₵1 is left, so a card can pay it
export function netBill(bill, credit) {
  const off = Math.max(0, Math.min(Number(credit || 0), Number(bill) - 1));
  return { amount: Math.round((Number(bill) - off) * 100) / 100, credit: off };
}
// when the money a hostel already paid (plan_credit) covers its whole bill, the bill is paid and the rest is kept.
// Call it inside a transaction, after adding money or changing the bill. Returns { h, paid, left }: left is what is still to pay
export async function coverBill(db, id) {
  const { rows } = await db.query('select plan, bill, plan_credit, trial, sem_year, sem_no from hostels where id = $1 for update', [id]);
  const h = rows[0];
  if (!h || h.bill == null) return { h, paid: false, left: 0 };
  if (Number(h.plan_credit) < Number(h.bill)) return { h, paid: false, left: netBill(h.bill, h.plan_credit).amount };
  await db.query('update hostels set bill = null, plan_credit = plan_credit - bill, sem_paid = sem_paid || jsonb_build_object($2::text, plan) where id = $1', [id, String(semKey(h))]);
  return { h, paid: true, left: 0 };
}
// paid tools pause while this semester's bill is unpaid
export const paused = (h) => h.bill != null;

const DAY = 864e5;
const daysTo = (d) => Math.ceil((d.getTime() - Date.now()) / DAY);
const endText = (h) =>
  semEnd(h).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });

// which reminder is due now: 17 days (2 weeks and 3 days) before the free semester ends, 3 days before a bill
export function reminderDue(h) {
  const left = daysTo(semEnd(h));
  const at = h.trial ? 17 : 3;
  if (left > at || left < 0) return null;
  return { key: semKey(h) + '-' + at, left };
}

// offer automatic payment on Overview: in the free semester, then once more from 3 days before it ends
export const askCard = (h) => h.trial && (h.card_ask === 0 || (h.card_ask === 1 && daysTo(semEnd(h)) <= 3));

// the plan as the dashboard shows it: the bill, what pauses, and the reminder banner
export function planState(h, beds, card = null) {
  const due = reminderDue(h);
  const next = h.plan_next || h.plan;
  const about = cedis(netBill(billFor(next, beds), h.plan_credit).amount);
  const pays = card?.on ? ' Your card ending ' + card.last4 + ' pays it then.' : '';
  return {
    bill: h.bill == null ? null : netBill(h.bill, h.plan_credit).amount, // what is left to pay
    credit: Number(h.plan_credit || 0), // comes off this bill, or the next one
    paused: paused(h),
    plan_next: h.plan_next,
    // moving up to Pro now costs the difference for this semester, unless nothing is paid yet
    pro_now: h.trial || h.bill != null ? 0 : billFor('pro', beds) - billFor('basic', beds),
    ends: endText(h),
    remind: due
      ? h.trial
        ? 'Your free semester ends on ' + endText(h) + '. Your first bill, about ' + about + ', comes when you start the next semester.' + pays
        : 'Your next bill, about ' + about + ', comes when you start the next semester, around ' + endText(h) + '.' + pays
      : '',
  };
}

// the daily job: text each manager whose reminder is due, once
export async function sendPlanReminders() {
  const { rows } = await query(
    `select h.*, (select coalesce(sum(beds), 0)::int from hostel_rooms r where r.hostel_id = h.id) as beds,
            (select coalesce(u.phone, u.email) from hostel_staff s join users u on u.id = s.user_id where s.hostel_id = h.id and s.role = 'manager' limit 1) as mphone
       from hostels h`,
  );
  let n = 0;
  for (const h of rows) {
    const due = reminderDue(h);
    if (!due || h.reminded === due.key || !h.mphone) continue;
    const st = planState(h, h.beds, await cardOf('hostel', h.id));
    await sendSms(h.mphone, 'AGENTX: ' + h.name + '. ' + st.remind + ' See Plan in your dashboard.');
    pushHostelStaff(h.id, { from: fromHostel(h), body: 'Your plan: ' + st.remind, url: '/hostel', tag: 'plan' });
    await query('update hostels set reminded = $2 where id = $1', [h.id, due.key]);
    n++;
  }
  return n;
}

// the job queue: starts with the server; reminders every morning at 8, payouts every Monday at 9 (Ghana time is UTC),
// and a payout check every 15 minutes
let boss = null;
export async function startJobs() {
  if (!process.env.DATABASE_URL || boss) return;
  boss = new PgBoss(process.env.DATABASE_URL);
  boss.on('error', (e) => console.error('job queue:', e.message));
  await boss.start();
  await boss.createQueue('plan-reminders');
  await boss.schedule('plan-reminders', '0 8 * * *', null, { tz: 'UTC' });
  await boss.work('plan-reminders', async () => {
    const n = await sendPlanReminders();
    if (n) console.log(`plan reminders sent: ${n}`);
  });
  // every Monday at 9: pay marketers and Support members' shares owed GH₵10 or more
  await boss.createQueue('monday-payouts');
  await boss.schedule('monday-payouts', '0 9 * * 1', null, { tz: 'UTC' });
  await boss.work('monday-payouts', async () => {
    const done = await runMondayPayouts();
    if (done.length) console.log(`monday payouts: ${done.length} sent, ${done.filter((d) => d.status === 'failed').length} failed`);
  });
  // every hour: warn landlords whose plan is unpaid (read only) that their rooms may be removed from the map;
  // the first SMS within the hour it is paused, then one every 3 days until they pay
  await boss.createQueue('landlord-plan-warnings');
  await boss.schedule('landlord-plan-warnings', '0 * * * *', null, { tz: 'UTC' });
  await boss.work('landlord-plan-warnings', async () => {
    const n = await sendPlanWarnings();
    if (n) console.log(`landlord plan warnings sent: ${n}`);
  });
  // every 15 minutes: charge the saved cards whose plan is due, and remind landlords 3 days before
  await boss.createQueue('card-renewals');
  await boss.schedule('card-renewals', '*/15 * * * *', null, { tz: 'UTC' });
  await boss.work('card-renewals', async () => {
    const n = await runRenewals();
    if (n && Object.values(n).some(Boolean)) console.log('card renewals:', JSON.stringify(n));
  });
  // every day at 3: delete landlords' Ghana Card photos and selfies 30 days after their check was approved
  await boss.createQueue('id-files-cleanup');
  await boss.schedule('id-files-cleanup', '0 3 * * *', null, { tz: 'UTC' });
  await boss.work('id-files-cleanup', async () => {
    const n = await dropOldIdFiles();
    if (n) console.log(`landlord ID photos deleted: ${n}`);
  });
  // every 30 minutes: "New rooms" alerts that waited for their one-a-day turn
  await boss.createQueue('room-alerts');
  await boss.schedule('room-alerts', '*/30 * * * *', null, { tz: 'UTC' });
  await boss.work('room-alerts', async () => {
    const n = await sendRoomAlerts();
    if (n) console.log(`new rooms alerts sent: ${n}`);
  });
  // every day at 3:30: delete voice notes 90 days after they were sent
  await boss.createQueue('voice-cleanup');
  await boss.schedule('voice-cleanup', '30 3 * * *', null, { tz: 'UTC' });
  await boss.work('voice-cleanup', async () => {
    let n = 0;
    for (let got = 1; got; n += got) got = await dropVoice(); // 500 at a time
    if (n) console.log(`voice notes deleted after ${VOICE_DAYS} days: ${n}`);
  });
  // every day at 3:45: students' guest chats with hostels go after 90 days with no new message
  await boss.createQueue('guest-chat-cleanup');
  await boss.schedule('guest-chat-cleanup', '45 3 * * *', null, { tz: 'UTC' });
  await boss.work('guest-chat-cleanup', async () => {
    const n = await dropOldGuestChats();
    if (n) console.log(`old hostel guest chats deleted: ${n}`);
  });
  // every hour: forget the number of a person at the house once their link has ended, and drop old finished ones
  await boss.createQueue('room-asks-tidy');
  await boss.schedule('room-asks-tidy', '10 * * * *', null, { tz: 'UTC' });
  await boss.work('room-asks-tidy', tidyAsks);
  // every 15 minutes: ask the provider about payouts still pending, in case its webhook never came
  await boss.createQueue('payout-check');
  await boss.schedule('payout-check', '*/15 * * * *', null, { tz: 'UTC' });
  await boss.work('payout-check', async () => {
    const n = await checkPayouts();
    if (n) console.log(`payout check: ${n} settled`);
  });
}

import { fmtD } from './tenants.js';

// Landlord plan: GH₵49 a month after a free month; plans and SMS are paid by MoMo, or a saved card renews the plan
export const PLAN_PRICE = 49;
export const SMS_PRICE = 0.05; // GH₵5 for 100
export const PLAN_MONTHS = [1, 3, 6, 12];
export const SMS_PACKS = [100, 200, 500];
// boost: [days, price], as set by the owner (the server's BOOSTS in lib/payments.js must match)
export const BOOSTS = [
  [7, 10],
  [14, 18],
  [30, 30],
];
const DAY = 864e5;

// GH₵149.87: money with pesewas, for payments
export const money2 = (n) => 'GH₵' + Number(n || 0).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
// the payment charge the one paying adds on top
export const chargeOf = (a) => Math.round(a * 0.0195 * 100) / 100;

// the day a plan payment of n months would keep the plan on until
export const planUntil = (plan, months) => new Date(Math.max(new Date(plan.paidTo).getTime(), Date.now()) + months * 30 * DAY);

// what the plan card, page and banner say in each state
export function planText(p) {
  const d = (s) => fmtD(new Date(s));
  return {
    free: { title: 'Free month', tag: 'Free month', head: 'Your free month ends on ' + d(p.paidTo), sub: 'Then GH₵49 a month. The pay button shows here when it is due.' },
    paid: { title: 'GH₵49 a month', tag: 'Paid', head: 'Paid until ' + d(p.paidTo), sub: 'Your rooms stay on the map and your tenant tools stay on.' },
    due: {
      title: 'GH₵49 a month',
      tag: 'Payment due',
      head: 'Pay within ' + p.graceLeft + (p.graceLeft === 1 ? ' day' : ' days'),
      sub:
        (p.paidUntil ? 'Your plan ran out on ' : 'Your free month ended on ') +
        d(p.paidTo) +
        '. After ' +
        d(p.graceEnd) +
        ', your account becomes read only and your rooms may be removed from the map.',
    },
    paused: {
      title: 'GH₵49 a month',
      tag: 'Unpaid',
      head: 'Your account is read only',
      sub: "You can't answer room requests, reply to messages, take calls or text your tenants until you pay. Your rooms may be removed from the map if it stays unpaid. Your tenants can still pay rent in the app.",
    },
  }[p.state];
}

// the countdown ring: [number, out of]
export function countdown(p) {
  if (p.state === 'free') return [p.daysLeft, 30];
  if (p.state === 'paid') return [p.daysLeft, Math.max(30, p.daysLeft)];
  if (p.state === 'due') return [p.graceLeft, 7];
  return null;
}

// what the SMS card says
export function smsText(s) {
  const next = new Date();
  next.setMonth(next.getMonth() + 1, 1);
  return (
    (s.incl ? 'Used ' + s.used + ' of ' + s.incl + ' free SMS this month. They start again on ' + fmtD(next) + '.' : 'Your plan is unpaid, so there are no free SMS this month.') +
    (s.extra ? ' ' + s.extra + ' bought SMS left. Bought SMS never run out.' : '')
  );
}

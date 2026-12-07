import Logo from './Logo.jsx';
import { money } from '../lib/rooms.js';

// how each kind of payment is labelled in payment lists, and the line at the foot of its receipt
export const SRC = { app: 'Paid in app', bank: 'Bank transfer', cash: 'Recorded by you', before: 'Before AGENTX' };
export const STAMP = {
  app: 'Confirmed by the payment provider',
  bank: 'Bank transfer · confirmed by the landlord',
  before: 'Paid before AGENTX · recorded by landlord',
  cash: 'Recorded by landlord · not confirmed by the payment provider',
};

// The rent receipt card (landlord and tenant): rows of key and value, the amount, and who confirmed it
export default function ReceiptCard({ rows, amount, source }) {
  return (
    <div className="rc">
      <div className="rc-top">
        <Logo />
        <small>RENT RECEIPT</small>
      </div>
      {rows.map(([k, v]) => (
        <div key={k} className="rc-row">
          <span>{k}</span>
          <b>{v}</b>
        </div>
      ))}
      <div className="rc-total">
        <b>Amount paid</b>
        <b>{typeof amount === 'string' ? amount : money(amount)}</b>
      </div>
      <span className={'rc-stamp' + (source === 'app' ? ' ok' : '')}>{STAMP[source]}</span>
    </div>
  );
}

// share a receipt through the phone's share menu, or copy it; returns true when copied
export async function shareReceipt(p, rows) {
  const text = 'AGENTX rent receipt\n' + rows.map(([k, v]) => k + ': ' + v).join('\n') + '\nAmount paid: ' + money(p.amount) + '\n' + STAMP[p.source];
  try {
    if (navigator.share) await navigator.share({ title: 'Rent receipt ' + p.ref, text });
    else {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {}
  return false;
}

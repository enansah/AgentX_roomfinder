import { useEffect, useRef, useState } from 'react';
import Icon from './Icon.jsx';
import Sheet from './Sheet.jsx';
import PaidBox from './PaidBox.jsx';
import { api } from '../lib/api.js';
import { useToast } from '../lib/toast.jsx';
import { money2, chargeOf } from '../lib/plan.js';
import { NETWORKS } from '../lib/payout.js';
import { fmtD } from '../lib/tenants.js';
import './renewCard.css';

// Payment method: the saved card that renews a plan by itself, or MoMo. Used on Your plan and the hostel's Plan page.
// The card is typed on Paystack's own page; the app only shows its type and last 4 digits.
export const cardText = (c) => (c.brand ? c.brand[0].toUpperCase() + c.brand.slice(1) : 'Card') + ' ···' + c.last4;

// why the last card payment did not go through
const FAIL = {
  low: 'there was not enough money on the card',
  timeout: "it wasn't approved in time",
  cancelled: 'it was cancelled',
};

// base: the plan's address, e.g. /landlord/plan. amount: the price to pay now.
// renews: when the card pays next. lines: what adding a card means. ask: open the card pop-up straight away. btn: the main button's extra class (hostel pages).
export default function RenewCard({ base, card, momo, amount, renews, lines, ask = false, btn = '', onChange }) {
  const [open, setOpen] = useState(ask ? 'add' : ''); // add, off or drop
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const say = useToast();
  const total = amount + chargeOf(amount);
  const show = (k) => (setError(''), setOpen(k));

  // coming back with the browser's Back button: the page may be shown as it was left
  useEffect(() => {
    const on = () => setBusy(false);
    window.addEventListener('pageshow', on);
    return () => window.removeEventListener('pageshow', on);
  }, []);

  const run = async (fn) => {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };
  const go = () => run(async () => window.location.assign((await api(base + '/card', { method: 'POST' })).url));
  const turn = (on) =>
    run(async () => {
      await api(base + '/card', { method: 'PUT', body: { on } });
      await onChange();
      say(on ? 'Automatic renewal is on.' : 'Automatic renewal is off.');
      setBusy(false);
      setOpen('');
    });
  const drop = () =>
    run(async () => {
      await api(base + '/card', { method: 'DELETE' });
      await onChange();
      say('Card removed.');
      setBusy(false);
      setOpen('');
    });

  const net = momo && (NETWORKS.find(([k]) => k === momo.network) || [])[1];
  return (
    <div className="pcard">
      <div className="pcard-row">
        <span className="lh-grow">
          <small>Payment method</small>
          <b>{card ? cardText(card) : net ? net + ' ··' + momo.phone.slice(-4) : 'MoMo'}</b>
          <small>{card ? (card.on ? renews : 'Automatic renewal is off') : 'You approve each payment yourself'}</small>
        </span>
        {!card && (
          <button className="btn ghost sm" onClick={() => show('add')}>
            Add card
          </button>
        )}
      </div>

      {/* the bank wants an approval, or the last try failed */}
      {card?.approve ? (
        <div className="pcard-note">
          <span>Your bank wants you to approve this payment.</span>
          <a className={'btn sm ' + btn} href={card.approve}>
            Approve
          </a>
        </div>
      ) : (
        card?.fail && (
          <p className="pcard-note">
            The last card payment failed: {FAIL[card.fail] || 'the bank said no'}. {card.on && card.again ? 'We will try again on ' + fmtD(new Date(card.again)) + '. ' : ''}You can pay by
            MoMo or change the card.
          </p>
        )
      )}

      {card && (
        <div className="pcard-acts">
          <button className="btn ghost sm" onClick={() => show('add')}>
            Change card
          </button>
          <button className="btn ghost sm" onClick={() => (card.on ? show('off') : turn(true))} disabled={busy}>
            {card.on ? 'Turn off renewal' : 'Turn on renewal'}
          </button>
          <button className="btn ghost sm" onClick={() => show('drop')}>
            Remove
          </button>
        </div>
      )}
      {error && !open && (
        <p className="err" role="alert">
          {error}
        </p>
      )}

      {open === 'add' && (
        <Sheet
          title={card ? 'Change card' : 'Pay by card and renew automatically'}
          onClose={() => !busy && setOpen('')}
          foot={
            <button className={'btn grow ' + btn} onClick={go} disabled={busy}>
              {busy ? 'Opening Paystack…' : 'Continue to pay ' + money2(total)}
            </button>
          }
        >
          <div className="pcard-sheet">
            <ul>
              {lines(money2(total), !!card).map((t) => (
                <li key={t}>
                  <Icon name="check" size={16} />
                  <span>{t}</span>
                </li>
              ))}
              <li>
                <Icon name="lock" size={16} />
                <span>You type the card on Paystack's secure page. AGENTX never sees the card number.</span>
              </li>
            </ul>
            {error && (
              <p className="err" role="alert">
                {error}
              </p>
            )}
          </div>
        </Sheet>
      )}

      {(open === 'off' || open === 'drop') && card && (
        <Sheet
          title={open === 'off' ? 'Turn off renewal?' : 'Remove this card?'}
          onClose={() => !busy && setOpen('')}
          foot={
            <>
              <button className="btn sec grow" onClick={() => setOpen('')} disabled={busy}>
                Keep it
              </button>
              <button className={'btn grow ' + btn} onClick={open === 'off' ? () => turn(false) : drop} disabled={busy}>
                {busy ? 'Please wait…' : open === 'off' ? 'Turn off' : 'Remove'}
              </button>
            </>
          }
        >
          <div className="pcard-sheet">
            <p>
              {cardText(card)} won't be charged again. Time you already paid for stays. {open === 'off' ? 'You can turn it back on any time.' : 'After that you pay by MoMo or add a card again.'}
            </p>
            {error && (
              <p className="err" role="alert">
                {error}
              </p>
            )}
          </div>
        </Sheet>
      )}
    </div>
  );
}

// what Paystack sent back in the address: ?card=<reference>, and &cancel=1 when they stopped
export const cardBack = () => {
  const q = new URLSearchParams(window.location.search);
  return q.get('card') ? { ref: q.get('card'), cancel: q.get('cancel') === '1' } : null;
};

// back from Paystack's page: check the payment, then show it approved or say it did not go through
export function CardResult({ back, text, btn = '', onPaid, onClose, onRetry }) {
  const [paid, setPaid] = useState(null);
  const [fail, setFail] = useState(back.cancel ? 'cancelled' : '');
  const timer = useRef(null);
  useEffect(() => {
    let on = true;
    let tries = 0;
    if (back.cancel) {
      api('/payments/' + back.ref + '/cancel', { method: 'POST' }).catch(() => {});
      return;
    }
    const look = async () => {
      try {
        const { payment: p } = await api('/payments/' + back.ref);
        if (!on) return;
        if (p.status === 'success') {
          setPaid({ ref: p.ref, total: p.total, text: text(p) + (p.cardSaved ? '' : " This card can't renew by itself, so we will remind you when to pay.") });
          return onPaid(p);
        }
        if (p.status === 'failed') return setFail(p.reason || 'declined');
      } catch (e) {
        if (!on) return;
        if (e.status === 404) return setFail('declined');
      }
      if (++tries > 20) return setFail('check');
      timer.current = setTimeout(look, 2000);
    };
    look();
    return () => ((on = false), clearTimeout(timer.current));
  }, []);

  return (
    <Sheet title="Card payment" onClose={onClose}>
      {paid ? (
        <PaidBox paid={paid} onDone={onClose} className={'btn grow lpp-go ' + btn} />
      ) : fail ? (
        <div className="pf-box" role="alert">
          <span className={'pf-ic ' + (fail === 'check' ? 'wait' : 'no')}>
            <Icon name={fail === 'check' ? 'info' : 'close'} />
          </span>
          <b>{fail === 'check' ? 'We are checking with your bank' : fail === 'cancelled' ? 'Card payment cancelled' : 'Payment not approved'}</b>
          <span>
            {fail === 'check'
              ? 'The payment is not confirmed yet. If money left your account, your plan updates by itself once it is confirmed.'
              : fail === 'cancelled'
                ? 'No card was added.'
                : 'The card payment did not go through. Try again or use another card.'}
          </span>
          <div className="pf-acts">
            {fail !== 'check' && (
              <button className="btn sec grow" onClick={onClose}>
                Close
              </button>
            )}
            <button className={'btn grow ' + btn} onClick={fail === 'check' ? onClose : onRetry} autoFocus>
              {fail === 'check' ? 'Done' : 'Try again'}
            </button>
          </div>
        </div>
      ) : (
        <div className="lpp-wait" role="status">
          <span className="spin" />
          <b>Checking your payment</b>
          <small>This takes a few seconds.</small>
        </div>
      )}
    </Sheet>
  );
}

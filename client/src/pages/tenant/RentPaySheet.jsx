import { useEffect, useRef, useState } from 'react';
import Sheet from '../../components/Sheet.jsx';
import Icon from '../../components/Icon.jsx';
import MomoOtp from '../../components/MomoOtp.jsx';
import { FAILS } from '../../components/PaySheet.jsx';
import { api } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.jsx';
import { useToast } from '../../lib/toast.jsx';
import { typePhone } from '../../lib/phone.js';
import { NETWORKS, networkFor } from '../../lib/payout.js';
import { Mark } from '../../components/PayoutFields.jsx';
import { money2, chargeOf } from '../../lib/plan.js';
import { money } from '../../lib/rooms.js';
import { fromYmd, coverText } from '../../lib/tenants.js';
import { useBack } from '../../lib/back.js';

const MONTHS = [1, 2, 3, 6];
const MAX_AHEAD = 6; // the Rent Act limits rent advance to 6 months
const netName = (k) => (NETWORKS.find(([v]) => v === k) || [0, 'MoMo'])[1];
const digits = (x) => String(x || '').replace(/\D/g, '');

// months from the tenancy's first month up to and including this month
function monthsSoFar(start) {
  const n = new Date();
  return Math.max(0, (n.getFullYear() - start.getFullYear()) * 12 + n.getMonth() - start.getMonth() + 1);
}

// Pay rent by MoMo: pick months and number, check the payment, approve on the phone, then the receipt
export default function RentPaySheet({ t, onClose, onPaid }) {
  const { user } = useAuth();
  const say = useToast();
  const start = fromYmd(t.start);
  const [months, setMonths] = useState(1);
  const [net, setNet] = useState(networkFor(user.phone) || 'mtn');
  const [phone, setPhone] = useState(typePhone(user.phone || ''));
  const [view, setView] = useState('pick'); // pick, review
  // phone Back on Review goes back to choosing the amount
  useBack(() => setView('pick'), view === 'review');
  const [step, setStep] = useState(0); // 0 choose, 1 waiting for the PIN, 2 did not go through
  const [fail, setFail] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const ref = useRef(null);
  const [otp, setOtp] = useState(false); // the network asked for a one-time code first
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);

  const full = /^0\d{9}$/.test(phone.replace(/\s/g, ''));
  const pn = full ? networkFor(phone) : '';
  const mis = full && pn !== net;
  const own = full && !mis && digits(phone) === digits(user.phone); // the name we know is the account holder's own
  const sub = t.rent * months;
  const total = Math.round((sub + chargeOf(sub)) * 100) / 100;
  const covers = coverText(start, t.paid_months, months);
  const tooFar = (n) => t.paid_months + n - monthsSoFar(start) > MAX_AHEAD;
  const short = netName(pn).replace(/ (MoMo|Cash|Money)$/, '');
  const misText = pn
    ? 'This is ' + (pn === 'telecel' ? 'a ' : 'an ') + short + ' number, not ' + netName(net) + '.'
    : 'This number is not on MTN, Telecel or AirtelTigo.';

  const pick = (n) => (setMonths(n), setError(tooFar(n) ? 'That pays more than 6 months ahead. The Rent Act limits advance to 6 months.' : ''));

  // step 1 to step 2: check the number first
  const next = () => {
    if (!full) return setError('Enter the 10-digit MoMo number you are paying from');
    if (mis) return;
    if (tooFar(months)) return setError('That pays more than 6 months ahead. The Rent Act limits advance to 6 months.');
    setError('');
    setView('review');
  };

  // ask the server how the payment is going until it is done
  const poll = () => {
    timer.current = setTimeout(async () => {
      if (!ref.current) return;
      try {
        const { payment: p } = await api('/payments/' + ref.current);
        if (p.status === 'success') {
          ref.current = null;
          onPaid(p.receipt);
        } else if (p.status === 'failed' || p.status === 'checking') {
          ref.current = null;
          setFail(p.status === 'checking' ? 'check' : FAILS[p.reason] ? p.reason : 'declined');
          setStep(2);
        } else (setOtp(p.status === 'otp'), poll());
      } catch {
        poll();
      }
    }, 2000);
  };

  // send the MoMo prompt
  const submit = async () => {
    if (!full || mis) return setView('pick');
    setError('');
    setBusy(true);
    try {
      // while developing, localStorage "agxSim" makes the stand-in answer declined, low, timeout or check
      const sim = import.meta.env.DEV ? localStorage.getItem('agxSim') || undefined : undefined;
      const { payment } = await api('/rent/pay', { method: 'POST', body: { months, network: net, phone, sim } });
      ref.current = payment.ref;
      setOtp(false);
      setStep(1);
      poll();
    } catch (e) {
      // no payout account yet: the landlord has been asked; bank transfer is below the sheet
      if (e.code === 'no_payout') return (onClose(), say(e.message));
      setError(e.message);
      if (e.code === 'too_far') setView('pick');
    } finally {
      setBusy(false);
    }
  };

  // stop waiting for the prompt
  const cancel = () => {
    if (ref.current) api('/payments/' + ref.current + '/cancel', { method: 'POST' }).catch(() => {});
    ref.current = null;
    setOtp(false);
    clearTimeout(timer.current);
    setStep(0);
    say('Payment cancelled. No money was taken.');
  };
  const close = () => {
    if (step === 1) cancel();
    onClose();
  };

  const F = FAILS[fail] || FAILS.declined;
  const isCheck = fail === 'check';
  const pickView = step === 0 && view === 'pick';
  const reviewView = step === 0 && view === 'review';

  return (
    <Sheet
      title={step === 1 ? 'Approve the payment' : view === 'review' ? 'Check and pay' : 'Pay rent'}
      onClose={close}
      className="rp-sheet"
      foot={
        pickView ? (
          <button className={'btn pri grow rp-big' + (mis ? ' off' : '')} onClick={next}>
            Next <Icon name="arrow" size={18} />
          </button>
        ) : reviewView ? (
          <>
            <button className="btn sec rp-big" onClick={() => (setView('pick'), setError(''))}>
              <Icon name="back" size={18} /> Back
            </button>
            <button className="btn pri grow rp-big" onClick={submit} disabled={busy}>
              <Icon name="cash" size={18} /> {busy ? 'Please wait…' : 'Pay ' + money2(total)}
            </button>
          </>
        ) : step === 1 ? (
          <button className="btn sec grow" onClick={cancel}>
            Cancel payment
          </button>
        ) : null
      }
    >
      {pickView && (
        <div className="rp-col">
          <div className="rp-grp">
            <span className="lbl">How many months?</span>
            <div className="segs">
              {MONTHS.map((n) => (
                <button key={n} className={'seg' + (months === n ? ' on' : '')} onClick={() => pick(n)} aria-pressed={months === n}>
                  {n === 1 ? '1 month' : n + ' months'}
                </button>
              ))}
            </div>
            <span className="hint">Covers {covers}. The Rent Act limits advance to 6 months.</span>
          </div>
          <div className="rp-grp">
            <span className="lbl">Pay from</span>
            <div className="hs-pnets">
              {NETWORKS.map(([k, label]) => {
                return (
                  <button
                    key={k}
                    className={'hs-pnet' + (net === k ? ' on' : '')}
                    onClick={() => (setNet(k), setError(''))}
                    role="radio"
                    aria-checked={net === k}
                  >
                    <span className="hs-pnet-dot" />
                    <Mark k={k} />
                    <b>{label}</b>
                    <span className="hs-pnet-tick">
                      <Icon name="check" size={18} />
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
          <label className="hs-f">
            <span className="lbl">Your MoMo number</span>
            <input
              className="in"
              type="tel"
              inputMode="tel"
              value={phone}
              onChange={(e) => (setPhone(typePhone(e.target.value)), setError(''))}
              placeholder="024 000 1111"
            />
          </label>
          {own && (
            <span className="hs-pp-name">
              <Icon name="check" size={16} />
              <span>
                <b>{user.name}</b> · name on this MoMo account
              </span>
            </span>
          )}
          {mis && (
            <div className="hs-pp-mis">
              <Icon name="info" size={16} />
              <span className="hs-grow">{misText}</span>
              {pn && (
                <button className="hs-pp-switch" onClick={() => setNet(pn)}>
                  Switch to {netName(pn)}
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {reviewView && (
        <div className="rp-col">
          <div className="hs-tx">
            <div className="hs-tx-to">
              <span className="hs-tx-av">
                <Icon name="home" />
              </span>
              <span className="hs-grow">
                <small>Paying to</small>
                <b>{t.landlord}</b>
                <small>Verified landlord account</small>
              </span>
              <span className="hs-tx-tag">
                <Icon name="shield" size={12} />
                Landlord account
              </span>
            </div>
            <div className="hs-tx-row">
              <span>From</span>
              <b>{(own ? user.name + ' · ' : '') + netName(net) + ' ···' + digits(phone).slice(-4)}</b>
            </div>
            <div className="hs-tx-row">
              <span>Reference</span>
              <b>Rent · {t.type ? t.type + ', ' + t.area : t.room}</b>
            </div>
            <div className="hs-tx-row">
              <span>
                Rent
                <small>
                  {months === 1 ? '1 month' : months + ' months'} × {money(t.rent)} · {covers}
                </small>
              </span>
              <b>{money(sub)}</b>
            </div>
            <div className="hs-tx-row">
              <span>Payment charge</span>
              <b>{money2(chargeOf(sub))}</b>
            </div>
            <div className="hs-tx-total">
              <span>Total you pay</span>
              <b>{money2(total)}</b>
            </div>
            <small className="hs-tx-note">Paid straight to your landlord. AGENTX never holds your money.</small>
          </div>
          <small className="hs-tx-safe">
            <Icon name="shield" size={16} />
            You approve the payment on your phone with your MoMo PIN.
          </small>
        </div>
      )}

      {step === 1 && otp && <MomoOtp url={'/payments/' + ref.current} phone={phone} onSent={() => setOtp(false)} />}
      {step === 1 && !otp && (
        <div className="lpp-wait">
          <span className="spin" />
          <b>Check your phone</b>
          <span>
            A prompt for {money2(total)} was sent to {phone}. Enter your MoMo PIN to approve.
          </span>
        </div>
      )}

      {step === 2 && (
        <div className="pf-box" role="alert">
          <span className={'pf-ic ' + F[1]}>
            <Icon name={F[0]} />
          </span>
          <b>{F[2]}</b>
          <span>{F[3]}</span>
          <div className="pf-acts">
            <button
              className="btn pri grow"
              onClick={() => (isCheck ? (onClose(), say('We will text you as soon as your network confirms.')) : (setStep(0), setFail('')))}
            >
              {F[4]}
            </button>
            {isCheck ? (
              <button
                className="btn sec grow"
                onClick={() => (onClose(), say('Thanks. The AGENTX team will check this payment with your network and text you.'))}
              >
                Report a problem
              </button>
            ) : (
              <button className="btn sec grow" onClick={onClose}>
                Close
              </button>
            )}
          </div>
        </div>
      )}

      {error && <span className="err">{error}</span>}
    </Sheet>
  );
}

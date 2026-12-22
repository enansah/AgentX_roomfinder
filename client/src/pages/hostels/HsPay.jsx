import { useEffect, useRef, useState } from 'react';
import Icon from '../../components/Icon.jsx';
import MomoOtp from '../../components/MomoOtp.jsx';
import { FAILS } from '../../components/PaySheet.jsx';
import { api } from '../../lib/api.js';
import { useToast } from '../../lib/toast.jsx';
import { typePhone } from '../../lib/phone.js';
import { NETWORKS, networkFor } from '../../lib/payout.js';
import { Mark } from '../../components/PayoutFields.jsx';
import { money2, chargeOf } from '../../lib/plan.js';
import { money } from '../../lib/rooms.js';
import '../landlord/plan.css';
import { useBack } from '../../lib/back.js';

const netName = (k) => (k === 'bank' ? 'Bank' : (NETWORKS.find(([v]) => v === k) || [0, 'MoMo'])[1]);
const digits = (x) => String(x || '').replace(/\D/g, '');
const last4 = (x) => '···' + digits(x).slice(-4);
const when = () => new Date().toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

// where the hostel's fees go, in one line: "MTN MoMo ···1234" or "GCB Bank ···4321"
export const payoutAcct = (p) => (p ? (p.kind === 'bank' ? p.bank + ' ' + last4(p.number) : netName(p.network) + ' ' + last4(p.number)) : '');

// Pay your fees: pick MoMo or bank, check, approve with the MoMo PIN (or send from a bank app), then the receipt
export default function HsPaySheet({ h, me, amount, waiting, onClose, onDone }) {
  const say = useToast();
  const po = h.payout;
  const [net, setNet] = useState(networkFor(me.phone) || 'mtn');
  const [phone, setPhone] = useState(typePhone(me.phone || ''));
  const [view, setView] = useState('pick'); // pick, review
  const [step, setStep] = useState(0); // 0 choose, 1 receipt, 2 did not go through, 3 waiting for the PIN
  const [fail, setFail] = useState('');
  const [bref, setBref] = useState('');
  const [done, setDone] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const ref = useRef(null);
  const [otp, setOtp] = useState(false); // the network asked for a one-time code first
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);

  const isBank = net === 'bank';
  const full = /^0\d{9}$/.test(digits(phone));
  const pn = full ? networkFor(phone) : '';
  const mis = !isBank && full && pn !== net;
  const own = full && !mis && digits(phone) === digits(me.phone); // the name we know is the student's own
  const charge = chargeOf(amount);
  const total = Math.round((amount + charge) * 100) / 100;
  const payRef = 'Fee · Room ' + me.room + ' · Bed ' + me.bed;
  const toName = h.name;
  const toAcct = payoutAcct(po);
  const short = netName(pn).replace(/ (MoMo|Cash|Money)$/, '');
  const misText = pn
    ? 'This is ' + (pn === 'telecel' ? 'a ' : 'an ') + short + ' number, not ' + netName(net) + '.'
    : 'This number is not on MTN, Telecel or AirtelTigo.';
  const bkNo = po?.kind === 'bank' ? po.number : typePhone(po?.number || '');
  const fromText = (own ? me.name + ' · ' : '') + netName(net) + ' ' + last4(phone);

  // step 1 to step 2: check the number first
  const next = () => {
    if (!isBank && !full) return setError('Enter the 10-digit MoMo number you are paying from');
    if (mis) return;
    setError('');
    setView('review');
  };

  // ask the server how the payment is going until it is done
  const poll = () => {
    timer.current = setTimeout(async () => {
      if (!ref.current) return;
      try {
        const { payment: p } = await api('/student/pay/' + ref.current);
        if (p.status === 'success') {
          setDone({ from: fromText, id: p.ref, when: when(), total: money2(p.total) });
          ref.current = null;
          setStep(1);
          onDone();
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

  // MoMo: send the prompt. Bank: tell the hostel the transfer was sent, so they can confirm it
  const confirm = async () => {
    setError('');
    if (isBank) {
      const r = bref.trim();
      if (!r) return setError('Enter the transaction ID from your bank app');
      setBusy(true);
      try {
        await api('/student/claims', { method: 'POST', body: { via: 'transfer', amount, ref: r } });
        setDone({ bank: true, from: 'Your bank account', id: r, when: when(), total: money2(amount) });
        setStep(1);
        onDone();
      } catch (e) {
        setError(e.message);
      }
      return setBusy(false);
    }
    if (!full || mis) return setView('pick');
    setBusy(true);
    try {
      // while developing, localStorage "agxSim" makes the stand-in answer declined, low, timeout or check
      const sim = import.meta.env.DEV ? localStorage.getItem('agxSim') || undefined : undefined;
      const { payment } = await api('/student/pay', { method: 'POST', body: { network: net, phone, sim } });
      ref.current = payment.ref;
      setOtp(false);
      setStep(3);
      poll();
    } catch (e) {
      if (e.code === 'no_payout') return (onClose(), say(e.message));
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  // stop waiting for the prompt
  const cancel = () => {
    if (ref.current) api('/student/pay/' + ref.current + '/cancel', { method: 'POST' }).catch(() => {});
    ref.current = null;
    setOtp(false);
    clearTimeout(timer.current);
    setStep(0);
    say('Payment cancelled. No money was taken.');
  };
  const close = () => {
    if (step === 3) cancel();
    onClose();
  };
  // phone Back closes it, or goes back from Review
  useBack(close);
  useBack(() => setView('pick'), view === 'review');
  const copyNo = () => {
    try {
      navigator.clipboard.writeText(digits(bkNo));
    } catch {
      /* the number is on screen to type */
    }
    say('Number copied.');
  };

  const F = FAILS[fail] || FAILS.declined;
  const isCheck = fail === 'check';
  const title =
    step === 1
      ? done?.bank
        ? 'Bank transfer sent'
        : 'Payment receipt'
      : step === 3
        ? 'Approve the payment'
        : view === 'review'
          ? isBank
            ? 'Send from your bank'
            : 'Check and pay'
          : 'Pay your fees';

  return (
    <div className="hs-modal-bg" onClick={close}>
      <div className="hs-modal hs-paypop" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="hs-mh">
          <span className="hs-pp-ic">
            <Icon name="cash" />
          </span>
          <span className="hs-grow">
            <b>{title}</b>
            <small>{h.name} · Semester fee</small>
          </span>
          <button className="ib gh" onClick={close} aria-label="Close">
            <Icon name="close" />
          </button>
        </div>

        {/* step 1: how to pay */}
        {step === 0 && view === 'pick' && (
          <>
            {waiting > 0 && (
              <div className="hs-pp-wait">
                <Icon name="info" size={16} />
                <span>
                  You have a bank transfer of {money(waiting)} waiting for the hostel to confirm. Only pay again if the hostel says they did not get it.
                </span>
              </div>
            )}
            <span className="lbl">Pay from</span>
            <div className="hs-pnets">
              {[...NETWORKS.map(([k]) => k), 'bank'].map((k) => {
                return (
                  <button
                    key={k}
                    className={'hs-pnet' + (net === k ? ' on' : '')}
                    onClick={() => (setNet(k), setError(''))}
                    role="radio"
                    aria-checked={net === k}
                  >
                    <span className="hs-pnet-dot" />
                    {k === 'bank' ? (
                      <span className="po-logo po-bank">
                        <Icon name="bank" size={16} />
                      </span>
                    ) : (
                      <Mark k={k} />
                    )}
                    <b>{k === 'bank' ? 'Bank transfer' : netName(k)}</b>
                    <span className="hs-pnet-tick">
                      <Icon name="check" size={18} />
                    </span>
                  </button>
                );
              })}
            </div>
            {!isBank && (
              <>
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
                      <b>{me.name}</b> · name on this MoMo account
                    </span>
                  </span>
                )}
                {!full && <small className="hs-pp-hint">The name on the account shows once the number is complete.</small>}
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
              </>
            )}
            {isBank && <small className="hs-pp-hint">Next shows the hostel account to send to from your bank app.</small>}
            {error && <span className="err">{error}</span>}
            <button className={'btn block hs-btn' + (mis ? ' off' : '')} onClick={next}>
              Next <Icon name="arrow" size={18} />
            </button>
          </>
        )}

        {/* step 2: check, then pay (MoMo) or send from the bank app */}
        {step === 0 && view === 'review' && (
          <>
            {!isBank ? (
              <div className="hs-tx">
                <div className="hs-tx-to">
                  <span className="hs-tx-av">
                    <Icon name="home" />
                  </span>
                  <span className="hs-grow">
                    <small>Paying to</small>
                    <b>{toName}</b>
                    <small>{toAcct}</small>
                  </span>
                  <span className="hs-tx-tag">
                    <Icon name="shield" size={12} />
                    Hostel account
                  </span>
                </div>
                <div className="hs-tx-row">
                  <span>From</span>
                  <b>{fromText}</b>
                </div>
                <div className="hs-tx-row">
                  <span>Reference</span>
                  <b>{payRef}</b>
                </div>
                <div className="hs-tx-row">
                  <span>Amount</span>
                  <b>{money2(amount)}</b>
                </div>
                <div className="hs-tx-row">
                  <span>Payment charge</span>
                  <b>{money2(charge)}</b>
                </div>
                <div className="hs-tx-total">
                  <span>Total you pay</span>
                  <b>{money2(total)}</b>
                </div>
              </div>
            ) : (
              <>
                <div className="hs-tx">
                  <div className="hs-tx-to">
                    <span className="hs-tx-av">
                      <Icon name="bank" />
                    </span>
                    <span className="hs-grow">
                      <small>Send from your bank app to</small>
                      <b>{toName}</b>
                      <small>{po?.kind === 'bank' ? po.bank + ' account' : netName(po?.network) + ' wallet · banks can send to MoMo'}</small>
                    </span>
                    <span className="hs-tx-tag">
                      <Icon name="shield" size={12} />
                      Hostel account
                    </span>
                  </div>
                  <div className="hs-tx-row">
                    <span>{po?.kind === 'bank' ? 'Account number' : 'Wallet number'}</span>
                    <b className="hs-tx-copy">
                      {bkNo}
                      <button className="ib gh" onClick={copyNo} aria-label="Copy the number">
                        <Icon name="copy" size={16} />
                      </button>
                    </b>
                  </div>
                  <div className="hs-tx-row">
                    <span>
                      Reference<small>Type this in your bank app</small>
                    </span>
                    <b>{payRef}</b>
                  </div>
                  <div className="hs-tx-total">
                    <span>Amount to send</span>
                    <b>{money2(amount)}</b>
                  </div>
                  <small className="hs-tx-note">It counts once the hostel sees it and confirms.</small>
                </div>
                <label className="hs-f">
                  <span className="lbl">Bank transaction ID</span>
                  <input
                    className="in"
                    value={bref}
                    onChange={(e) => (setBref(e.target.value.slice(0, 30)), setError(''))}
                    placeholder="From your bank app’s receipt"
                  />
                </label>
              </>
            )}
            {error && <span className="err">{error}</span>}
            <div className="hs-pp-btns">
              <button className="btn sec" onClick={() => (setView('pick'), setError(''))}>
                <Icon name="back" size={18} /> Back
              </button>
              <button className="btn hs-btn hs-pp-go" onClick={confirm} disabled={busy}>
                <Icon name="cash" size={18} /> {busy ? 'Please wait…' : isBank ? 'I’ve sent the money' : 'Pay ' + money2(total)}
              </button>
            </div>
            <small className="hs-tx-safe">
              <Icon name="shield" size={16} />
              {isBank
                ? 'Only send to the account shown here, never to a number someone texts you.'
                : 'You approve the payment on your phone with your MoMo PIN.'}
            </small>
          </>
        )}

        {/* waiting for the MoMo PIN */}
        {step === 3 && (
          <>
            {otp ? (
              <MomoOtp url={'/student/pay/' + ref.current} phone={phone} onSent={() => setOtp(false)} />
            ) : (
              <div className="lpp-wait">
                <span className="spin" />
                <b>Check your phone</b>
                <span>
                  A prompt for {money2(total)} was sent to {phone}. Enter your MoMo PIN to approve.
                </span>
              </div>
            )}
            <button className="btn sec block" onClick={cancel}>
              Cancel payment
            </button>
          </>
        )}

        {/* it did not go through */}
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

        {/* the receipt */}
        {step === 1 && done && (
          <>
            <div className={'hs-tx-done' + (done.bank ? ' wait' : '')}>
              <span className="hs-tx-check">
                <Icon name="check" />
              </span>
              <b>{done.bank ? 'Sent to the hostel' : 'Payment approved'}</b>
              <small>{done.bank ? done.total + ' by bank transfer · it counts once the hostel confirms' : done.total + ' to ' + toName}</small>
            </div>
            <div className="hs-tx">
              <div className="hs-tx-row">
                <span>Paid from</span>
                <b>{done.from}</b>
              </div>
              <div className="hs-tx-row">
                <span>Paid to</span>
                <b>{toAcct}</b>
              </div>
              <div className="hs-tx-row">
                <span>Reference</span>
                <b>{payRef}</b>
              </div>
              <div className="hs-tx-row">
                <span>Date</span>
                <b>{done.when}</b>
              </div>
              <div className="hs-tx-row">
                <span>Transaction ID</span>
                <b>{done.id}</b>
              </div>
              <div className="hs-tx-row">
                <span>Status</span>
                <b>{done.bank ? 'Waiting for the hostel' : 'Paid'}</b>
              </div>
            </div>
            <button className="btn block hs-btn" onClick={onClose}>
              Done
            </button>
          </>
        )}
      </div>
    </div>
  );
}

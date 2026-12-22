import { useEffect, useRef, useState } from 'react';
import Icon from '../../components/Icon.jsx';
import MomoOtp from '../../components/MomoOtp.jsx';
import PaidBox from '../../components/PaidBox.jsx';
import RenewCard from '../../components/RenewCard.jsx';
import { FAILS } from '../../components/PaySheet.jsx';
import { api } from '../../lib/api.js';
import { typePhone } from '../../lib/phone.js';
import { networkFor } from '../../lib/payout.js';
import { money2, chargeOf, SMS_PRICE } from '../../lib/plan.js';
import { money } from '../../lib/rooms.js';
import { HS_PLANS, hsFeats, hsSave } from '../../lib/hostels.js';
import '../landlord/plan.css';
import { useBack } from '../../lib/back.js';

const CARD_FEE = 1; // saving a card with no bill waiting; comes off the next bill (the server's CARD_FEE must match)
const SMS_PER = { basic: 2, pro: 6 };
const bedsOf = (h) => h.rooms.reduce((a, r) => a + r.beds, 0);
const fmtDay = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

// a small "Pro" tag and a button to the Plan page, for Pro tools on Basic
export function ProLock({ text, onPlan }) {
  return (
    <div className="hs-prolock">
      <span className="hs-protag">Pro</span>
      <small>{text}</small>
      <button className="btn sec sm" onClick={onPlan}>
        Switch to Pro
      </button>
    </div>
  );
}

// Plan: the free semester or the bill, Basic and Pro, SMS left, and payments
// ask: open the card pop-up (Try again after a card payment that failed)
export function PlanTab({ h, run, say, onPay, ask = 0 }) {
  const beds = bedsOf(h);
  const pi = h.plan_info;
  const [busy, setBusy] = useState(false);
  const sem2 = h.sem.no === 2;

  // switch plan: free now, or pay the difference to move up to Pro
  const pick = async (k) => {
    if (k === 'pro' && h.plan === 'basic' && pi.pro_now > 0) return onPay('pro');
    setBusy(true);
    try {
      const d = await run('/plan', 'POST', { plan: k });
      say(d.say);
    } catch (e) {
      say(e.message);
    }
    setBusy(false);
  };

  // SMS this semester: the plan's (used first), then bought ones
  const s = h.sms;
  const per = SMS_PER[h.plan] || 2;
  const bar = s.incl + s.extra ? Math.round((s.left / (s.incl + s.extra)) * 100) : 0;
  const hero = h.trial
    ? {
        t: 'Free until the end of ' + (sem2 ? 'second' : 'first') + ' semester',
        p: 'Ends around ' + pi.ends + ". You're billed only when the next semester starts.",
        s: "We'll remind you 2 weeks and 3 days before. Stopping deletes nothing, only paid tools pause.",
      }
    : {
        t: 'Your launch price is locked in',
        p: 'Billed at the start of each semester by MoMo or your card, when fees are coming in.',
        s: 'We remind you 3 days before each bill.',
      };
  // what each payment was for; plan payments keep their semester as a number (20272 is 2027/28 · Semester 2)
  const semOf = (k) => Math.floor(k / 10) + '/' + String((Math.floor(k / 10) + 1) % 100).padStart(2, '0') + ' · Semester ' + (k % 10);
  const what = (r) => (r.kept && r.purpose !== 'hcard' ? 'Towards your plan' : r.purpose === 'hsms' ? r.qty + ' SMS' : r.purpose === 'hcard' ? 'Card added' : (r.purpose === 'hpro' ? 'Move up to Pro · ' : 'Plan for ') + semOf(r.qty));

  return (
    <>
      <h2 className="hs-h2 hs-h2i hs-h2d">
        <span className="hs-h2-ic">
          <Icon name="tag" />
        </span>
        Plan
      </h2>

      {/* this semester's bill, while it is unpaid */}
      {pi.paused && (
        <div className="hs-card hs-billcard">
          <span className="hs-grow">
            <b>
              {HS_PLANS[h.plan].name} for {h.semester}: {money(pi.bill)}
            </b>
            <small>
              {pi.credit > 0 && money(pi.credit) + ' you already paid is taken off. '}
              Sending SMS, fees in the app and adding students are paused until it is paid. Your records are safe.
            </small>
          </span>
          <button className="btn hs-btn" onClick={() => onPay('bill')}>
            <Icon name="cash" size={16} /> Pay {money(pi.bill)}
          </button>
        </div>
      )}

      <div className="hs-freehero">
        <span className="hs-fh-ic">
          <Icon name="sparkle" />
        </span>
        <span className="hs-fh-t">
          <b>{hero.t}</b>
          <span>{hero.p}</span>
          <small>{hero.s}</small>
        </span>
      </div>

      {/* payment method: a card that pays each new semester, or MoMo */}
      <div className="hs-card">
        <RenewCard
          key={ask}
          base={'/hostels/' + h.id + '/plan'}
          card={h.card}
          momo={h.receipts.find((r) => r.network !== 'card')}
          amount={pi.bill ?? CARD_FEE}
          renews={pi.paused ? 'Pays this semester' : 'Pays when you start the next semester'}
          ask={ask > 0}
          btn="hs-btn"
          lines={(total, change) => [
            pi.paused ? 'You pay for ' + h.semester + ' now (' + total + ').' : 'You pay ' + money(CARD_FEE) + ' now to ' + (change ? 'save the new card' : 'save the card') + '. It comes off your next bill.',
            (pi.paused ? 'After that the card pays' : 'The card pays by itself each time you start a new semester: the price per bed for all your beds.') + ' We remind you 3 days before the semester ends.',
            'Turn it off any time on the Plan page.',
          ]}
          onChange={() => run('')}
        />
      </div>

      {/* Basic and Pro */}
      <div className="hs-plans">
        {['basic', 'pro'].map((k) => {
          const P = HS_PLANS[k];
          const cur = h.plan === k;
          const next = h.plan_next === k;
          return (
            <div key={k} className={'hs-plan' + (k === 'pro' ? ' pop' : '') + (cur ? ' on' : '')}>
              <span className="hs-plan-top">
                <b>{P.name}</b>
                {P.tag && <span className="hs-plan-tag">{P.tag}</span>}
              </span>
              <span className="hs-pricerow">
                <s className="hs-was">{money(P.was)}</s>
                <span className="hs-price">{money(P.per)}</span>
                <span className="hs-save">{hsSave(k)}</span>
              </span>
              <small className="hs-per">per bed, each semester</small>
              <small>
                About {money(P.per * beds)} a semester for your {beds} beds
              </small>
              <span className="hs-feats">
                {hsFeats(k, h.pay_parts || 1).map((t) => (
                  <span key={t}>
                    <Icon name="check" size={16} />
                    {t}
                  </span>
                ))}
              </span>
              {cur && !h.plan_next && <span className="hs-chip ok">Your plan</span>}
              {cur && h.plan_next && (
                <>
                  <span className="hs-chip">Your plan until the end of this semester</span>
                  <button className="btn sec block" onClick={() => pick(k)} disabled={busy}>
                    Keep {P.name}
                  </button>
                </>
              )}
              {next && <span className="hs-chip ok">Starts next semester</span>}
              {!cur && !next && (
                <button className="btn sec block" onClick={() => pick(k)} disabled={busy}>
                  Switch to {P.name}
                  {k === 'pro' && pi.pro_now > 0 ? ' · ' + money2(pi.pro_now) : ''}
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* SMS this semester */}
      <div className="hs-card hs-smscard">
        <div className="hs-smscard-h">
          <span className="hs-h2-ic">
            <Icon name="phone" />
          </span>
          <span className="hs-grow">
            <b>SMS this semester</b>
            <small>
              {HS_PLANS[h.plan].name} includes {per} SMS per bed each semester: {s.incl} for your {beds} beds.
              {per < SMS_PER.pro ? ' Pro includes ' + SMS_PER.pro + ' per bed.' : ''}
            </small>
          </span>
        </div>
        <div className="hs-smscard-n">
          <b>{s.left}</b>
          <small>SMS left</small>
        </div>
        <span className="hs-smsm-bar">
          <span style={{ width: bar + '%' }}></span>
        </span>
        <small className="hs-note">
          Used {s.used} of {s.incl} included{s.extra ? ' · ' + s.extra + ' bought SMS left' : ''}. Included SMS start again each semester. Bought SMS carry
          over. Notices in the app are always free.
        </small>
        <button className="btn block hs-btn" onClick={() => onPay('sms')}>
          <Icon name="plus" size={16} /> Buy more SMS
        </button>
      </div>

      {/* plan and SMS payments, each with its reference */}
      {h.receipts.length > 0 && (
        <div className="hs-card hs-compose">
          <b>Payments to AGENTX</b>
          <div className="hs-list">
            {h.receipts.map((r) => (
              <div key={r.ref} className="hs-kv hs-rcpt">
                <span>
                  {what(r)}
                  <small>
                    {fmtDay(r.paid_at)} · Ref {r.ref}
                  </small>
                </span>
                <b>{money2(r.total)}</b>
              </div>
            ))}
          </div>
        </div>
      )}
      <small className="hs-note">Launch prices for hostels that join now.</small>
    </>
  );
}

// a payment that did not finish a bill: say where the money went
export const leftText = (left) => (left ? 'We got your payment. ' + money(left) + ' is left to pay for this semester.' : 'This was already paid, so the money comes off your next bill.');

// Pay AGENTX by MoMo: more SMS, this semester's bill, or moving up to Pro. Choose, approve with the PIN, done.
export function HsBuySheet({ h, kind, me, onClose, onPaid, say }) {
  const beds = bedsOf(h);
  const [k, setK] = useState(2);
  const [phone, setPhone] = useState(typePhone(me?.phone || ''));
  const [step, setStep] = useState(0); // 0 choose, 1 waiting for the PIN, 2 did not go through, 3 approved
  const [paid, setPaid] = useState(null); // the approved payment: { ref, total, text }
  const [fail, setFail] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const ref = useRef(null);
  const [otp, setOtp] = useState(false); // the network asked for a one-time code first
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);

  const P = HS_PLANS[h.plan];
  const cnt = k * beds;
  const sub = kind === 'sms' ? Math.round(cnt * SMS_PRICE * 100) / 100 : kind === 'bill' ? h.plan_info.bill || 0 : h.plan_info.pro_now;
  const chg = chargeOf(sub);
  const total = Math.round((sub + chg) * 100) / 100;
  const title = kind === 'sms' ? 'Buy more SMS' : kind === 'bill' ? 'Pay your plan' : 'Move up to Pro';
  const lead =
    kind === 'sms'
      ? 'Extra SMS are sold per bed, at GH₵0.05 each. You have ' + h.sms.left + ' left. Bought SMS never run out at the end of a semester.'
      : kind === 'bill'
        ? P.name + ' for ' + h.semester + ': ' + beds + ' beds at ' + money(P.per) + ' each.' + (h.plan_info.credit ? ' ' + money(h.plan_info.credit) + ' you already paid is taken off.' : '') + ' Everything paused turns back on once it is paid.'
        : 'Pro starts now. You pay the difference for ' + h.semester + ': ' + beds + ' beds at ' + money(HS_PLANS.pro.per - HS_PLANS.basic.per) + ' more each.';
  const label = kind === 'sms' ? cnt + ' SMS' : kind === 'bill' ? P.name + ' · ' + beds + ' beds' : 'Pro for this semester';
  const okText = (p) =>
    p.left != null
      ? leftText(p.left)
      : kind === 'sms'
      ? cnt + ' SMS added. You now have ' + (h.sms.left + cnt) + ' SMS.'
      : kind === 'bill'
        ? 'Plan paid. Everything is back on.'
        : 'You are now on Pro.';

  // ask the server how the payment is going until it is done
  const poll = () => {
    timer.current = setTimeout(async () => {
      if (!ref.current) return;
      try {
        const { payment: p } = await api('/payments/' + ref.current);
        if (p.status === 'success') {
          ref.current = null;
          setPaid({ ref: p.ref, total: p.total, text: okText(p) });
          setStep(3);
          onPaid();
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

  // send the MoMo prompt; the network comes from the number
  const pay = async () => {
    const d = phone.replace(/\D/g, '');
    if (!/^0\d{9}$/.test(d)) return setErr('Enter a 10-digit MoMo number starting with 0');
    const network = networkFor(d);
    if (!network) return setErr('This number is not on MTN, Telecel or AirtelTigo.');
    setErr('');
    setBusy(true);
    try {
      // while developing, localStorage "agxSim" makes the stand-in answer declined, low, timeout or check
      const sim = import.meta.env.DEV ? localStorage.getItem('agxSim') || undefined : undefined;
      const { payment } = await api('/hostels/' + h.id + '/plan/pay', { method: 'POST', body: { kind, k, phone: d, network, sim } });
      ref.current = payment.ref;
      setOtp(false);
      setStep(1);
      poll();
    } catch (e) {
      setErr(e.message);
    }
    setBusy(false);
  };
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
  // phone Back closes it
  useBack(close);
  const F = FAILS[fail] || FAILS.declined;

  return (
    <div className="hs-modal-bg" onClick={close}>
      <div className="hs-modal hs-paypop" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="hs-mh">
          <span className="hs-pp-ic">
            <Icon name={kind === 'sms' ? 'phone' : 'tag'} />
          </span>
          <b className="hs-grow">{title}</b>
          <button className="ib gh" onClick={close} aria-label="Close">
            <Icon name="close" />
          </button>
        </div>

        {/* choose, then pay */}
        {step === 0 && (
          <>
            <small className="hs-note">{lead}</small>
            {kind === 'sms' && (
              <div className="hs-smspk">
                {[1, 2, 4].map((n) => (
                  <button key={n} className={k === n ? 'on' : ''} onClick={() => setK(n)}>
                    <b>+{n} per bed</b>
                    <span>{n * beds} SMS</span>
                    <em>{money2(n * beds * SMS_PRICE)}</em>
                  </button>
                ))}
              </div>
            )}
            <div className="hs-f">
              <span className="lbl">MoMo number</span>
              <input
                className="in"
                type="tel"
                inputMode="tel"
                value={phone}
                onChange={(e) => setPhone(typePhone(e.target.value))}
                placeholder="024 123 4567"
                aria-label="MoMo number"
              />
            </div>
            <div className="lpp-sum">
              <div>
                <span>{label}</span>
                <b>{money2(sub)}</b>
              </div>
              <div>
                <span>Payment charge</span>
                <b>{money2(chg)}</b>
              </div>
              <div className="t">
                <span>Total</span>
                <b>{money2(total)}</b>
              </div>
            </div>
            {err && <span className="err">{err}</span>}
            <div className="hs-so-f">
              <button className="btn ghost grow" onClick={close}>
                Cancel
              </button>
              <button className="btn grow hs-btn" onClick={pay} disabled={busy}>
                Pay {money2(total)}
              </button>
            </div>
          </>
        )}

        {/* waiting for the MoMo PIN */}
        {step === 1 && otp && <MomoOtp url={'/payments/' + ref.current} phone={phone} onSent={() => setOtp(false)} onCancel={cancel} />}
        {step === 1 && !otp && (
          <div className="hs-smswait">
            <span className="spin"></span>
            <b>Check your phone</b>
            <span>
              A prompt for {money2(total)} was sent to {phone}. Enter your MoMo PIN to approve.
            </span>
            <button className="btn ghost" onClick={cancel}>
              Cancel
            </button>
          </div>
        )}

        {/* approved */}
        {step === 3 && <PaidBox paid={paid} onDone={onClose} className="btn grow hs-btn" />}

        {/* it did not go through */}
        {step === 2 && (
          <div className="pf-box" role="alert">
            <span className={'pf-ic ' + F[1]}>
              <Icon name={F[0]} />
            </span>
            <b>{F[2]}</b>
            <span>{F[3]}</span>
            <div className="pf-acts">
              <button className="btn pri grow" onClick={() => (fail === 'check' ? close() : setStep(0))}>
                {F[4]}
              </button>
              {fail !== 'check' && (
                <button className="btn sec grow" onClick={close}>
                  Close
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

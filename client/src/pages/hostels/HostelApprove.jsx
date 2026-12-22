import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import Icon from '../../components/Icon.jsx';
import LegalBox from '../../components/LegalBox.jsx';
import PayoutFields, { payoutBody, payoutStart } from '../../components/PayoutFields.jsx';
import { api } from '../../lib/api.js';
import { money } from '../../lib/rooms.js';
import { HS_PLANS, hsInitials, hsLook, sizeName } from '../../lib/hostels.js';
import './hostels.css';

// The owner's approve page, opened from the SMS or email link: staff listed the hostel, the owner checks it, can change the fees,
// picks a plan and approves (or says it isn't theirs). No app or account needed first.
export default function HostelApprove() {
  const { token } = useParams();
  const [h, setH] = useState(null);
  const [gone, setGone] = useState(''); // the link was used, expired or never existed
  const [fees, setFees] = useState({});
  const [plan, setPlan] = useState('pro');
  const [agree, setAgree] = useState(false);
  const [po, setPo] = useState(() => payoutStart(null, '', () => 'mtn'));
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null); // { approved, name, porter }
  const [legal, setLegal] = useState('');

  // what the porter entered
  useEffect(() => {
    api('/hostels/approve/' + token)
      .then((d) => {
        setH(d.hostel);
        setFees(Object.fromEntries(d.hostel.sizes.map((s) => [s.beds, String(s.fee || '')])));
      })
      .catch((e) => setGone(e.message));
  }, [token]);

  // payout details are optional: sent only when a number is typed
  const poOn = po.kind === 'bank' ? !!(po.bank || po.acct) : !!po.phone.trim();
  const answer = async (approve) => {
    setErr('');
    if (approve) {
      const bad = h.sizes.find((s) => !(Number(fees[s.beds]) > 0));
      if (bad) return setErr('Enter the fee for ' + sizeName(bad.beds));
      if (!agree) return setErr('Tick the box to confirm you own or manage this hostel');
    }
    setBusy(true);
    try {
      const d = approve
        ? await api('/hostels/approve/' + token, {
            method: 'POST',
            body: { fees, plan, agreed: true, payout: poOn ? payoutBody(po) : null },
          })
        : await api('/hostels/approve/' + token + '/reject', { method: 'POST' });
      setDone({ approved: approve, name: d.name, porter: d.porter });
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  // after answering, or a link that no longer works
  if (done || gone)
    return (
      <div className="hs-root hs-apv-page">
        <div className="hs-apv hs-apv-done">
          <Icon name={done?.approved ? 'check' : 'shield'} size={28} />
          <h2>{done ? (done.approved ? done.name + ' is approved' : 'Thanks for telling us') : 'This link does not work'}</h2>
          <p>
            {done
              ? done.approved
                ? 'Students can now request beds. ' + done.porter + ' stays on as porter. Sign in with the number or email we sent the link to.'
                : done.name + ' was removed and ' + done.porter + ' was told.'
              : gone}
          </p>
          <Link className="btn hs-btn" to={done?.approved ? '/hostels/sign-in' : '/hostels'} replace>
            {done?.approved ? 'Sign in to your hostel' : 'Go to AGENTX Hostels'}
          </Link>
        </div>
      </div>
    );
  if (!h) return <div className="hs-root hs-apv-page" />;

  return (
    <div className="hs-root hs-apv-page" style={hsLook(h)}>
      <div className="hs-apv">
        <div className="hs-apv-h">
          <small>
            <Icon name="shield" size={14} /> Opened from the link we sent you · no app needed
          </small>
          {h.logo_url ? <img className="hs-logo lg" src={h.logo_url} alt="" /> : <span className="hs-logo lg">{hsInitials(h.name)}</span>}
          <h2>Approve {h.name}</h2>
          <p>{h.by} (porter) listed this hostel and said you are the owner. Check it, change anything that is wrong, then approve.</p>
        </div>

        <div className="hs-apv-sum">
          <span>
            <b>School</b>
            {h.campus}
          </span>
          <span>
            <b>GPS address</b>
            {h.gps || 'Not added yet'}
          </span>
          <span>
            <b>Rooms</b>
            {h.beds} beds in {h.rooms} rooms
          </span>
        </div>

        {/* fees the porter entered; the owner can change them */}
        <div className="hs-f">
          <span className="lbl">Fee per bed, each semester</span>
          <span className="hint">Entered by {h.by.split(' ')[0]}. You can change them now or later in Fees.</span>
          {h.sizes.map((s) => (
            <label key={s.beds} className="hs-apv-fee">
              <span>{sizeName(s.beds)}</span>
              <span className="hs-money">
                GH₵
                <input
                  inputMode="numeric"
                  value={fees[s.beds] || ''}
                  onChange={(e) => setFees({ ...fees, [s.beds]: e.target.value.replace(/\D/g, '').slice(0, 6) })}
                  aria-label={'Fee for ' + sizeName(s.beds)}
                />
              </span>
            </label>
          ))}
        </div>

        <div className="hs-f">
          <span className="lbl">Plan</span>
          <div className="hs-apv-plans">
            {['basic', 'pro'].map((k) => (
              <button key={k} className={'seg' + (plan === k ? ' on' : '')} onClick={() => setPlan(k)}>
                {HS_PLANS[k].name} · {money(HS_PLANS[k].per)} per bed (was {money(HS_PLANS[k].was)})
              </button>
            ))}
          </div>
          <span className="hint">Your first semester is free.</span>
        </div>

        <button className={'hs-agree' + (agree ? ' on' : '')} onClick={() => setAgree(!agree)} role="checkbox" aria-checked={agree}>
          <span className="hs-tick">
            <Icon name="check" size={14} />
          </span>
          I own or manage this hostel and agree to the AGENTX terms
        </button>
        <span className="lg-links">
          Read the{' '}
          <button className="lgd-link" onClick={() => setLegal('terms')}>
            manager terms
          </button>{' '}
          and{' '}
          <button className="lgd-link" onClick={() => setLegal('privacy')}>
            privacy policy
          </button>
        </span>

        {/* optional now; can be added later in Fees */}
        <div className="hs-f">
          <span className="lbl">Where student fees are paid to</span>
          <span className="hint">Optional now. You can add it later in Fees.</span>
          <PayoutFields v={po} set={(o) => setPo({ ...po, ...o })} />
        </div>
        <small className="hs-note">Before your first payout, AGENTX asks for your Ghana Card and a face check, because payments go to you.</small>

        {err && <span className="err">{err}</span>}
        <div className="hs-foot">
          <button className="btn ghost grow" onClick={() => answer(false)} disabled={busy}>
            Not my hostel
          </button>
          <button className="btn grow hs-btn" onClick={() => answer(true)} disabled={busy}>
            <Icon name="check" size={16} />
            {busy ? 'Please wait…' : 'Approve'}
          </button>
        </div>
      </div>
      {legal && <LegalBox start={legal} who="manager" onClose={() => setLegal('')} />}
    </div>
  );
}

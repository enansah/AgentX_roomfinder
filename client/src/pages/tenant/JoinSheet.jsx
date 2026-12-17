import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import StepSheet, { OtpBoxes } from '../../components/StepSheet.jsx';
import PhoneField from '../../components/PhoneField.jsx';
import Icon from '../../components/Icon.jsx';
import { api } from '../../lib/api.js';
import { money } from '../../lib/rooms.js';
import { fmtD, initialsOf } from '../../lib/tenants.js';
import { useAuth, rememberTenant } from '../../lib/auth.jsx';
import { useToast } from '../../lib/toast.jsx';

// Join here: find the invite by phone, "is this your room?", a code, then "Welcome home"
export default function JoinSheet({ onClose }) {
  const nav = useNavigate();
  const say = useToast();
  const { setUser } = useAuth();
  const [step, setStep] = useState(0);
  const [phone, setPhone] = useState('');
  const [inv, setInv] = useState(null);
  const [code, setCode] = useState('');
  const [devCode, setDevCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const post = (path, body) => api('/join/' + path, { method: 'POST', body: { phone, ...body } });

  const next = async () => {
    if (step === 3) return onClose(), nav('/rent');
    setError('');
    setBusy(true);
    try {
      if (step === 0) {
        setInv((await post('find')).invite);
        setStep(1);
      } else if (step === 1) {
        setDevCode((await post('code')).devCode || '');
        setCode('');
        setStep(2);
      } else {
        const d = await post('verify', { code });
        setUser(d.user);
        rememberTenant(d.user);
        setStep(3);
      }
    } catch (e) {
      setError(e.message);
      if (step === 2) setCode('');
    } finally {
      setBusy(false);
    }
  };

  // the details are wrong: ask the landlord to check and send the invite again
  const wrong = async () => {
    try {
      const d = await post('wrong');
      say('Thanks. We asked ' + d.landlord + ' to check your details and send the invite again.');
    } catch (e) {
      say(e.message);
    }
    onClose();
  };

  return (
    <StepSheet
      page
      label="Join from an invite"
      stepText={step === 3 ? 'All done' : 'Step ' + (step + 1) + ' of 3'}
      pct={[20, 55, 85, 100][step]}
      segs={3}
      filled={Math.min(step + 1, 3)}
      onClose={onClose}
      error={error}
      canBack={step === 1 || step === 2}
      onBack={() => (setStep(step - 1), setError(''))}
      nextLabel={['Find my invite', 'Yes, this is my room', 'Join AGENTX', 'Open My rent'][step]}
      onNext={next}
      busy={busy}
    >
      {step === 0 && (
        <div className="ij-in ij-mid">
          <span className="ij-hero">
            <Icon name="mail" />
          </span>
          <h2 className="ij-h">Your landlord invited you</h2>
          <p className="ij-p">They already added your room. Enter your phone number and we will find it for you.</p>
          <PhoneField label="Your phone number" value={phone} onChange={setPhone} hint="" autoFocus />
          <ul className="ij-perks">
            {['Free to join. No agent fees.', 'Pay rent by MoMo and get a receipt every time.', 'About a minute. No forms to fill.'].map((p) => (
              <li key={p}>
                <Icon name="check" size={16} />
                {p}
              </li>
            ))}
          </ul>
        </div>
      )}

      {step === 1 && inv && (
        <div className="ij-in">
          <h2 className="ij-h">Hi {inv.first}, is this your room?</h2>
          <div className="ij-invite">
            <div className="ij-ll">
              <span className="ij-av">{initialsOf(inv.landlord)}</span>
              <div>
                <b>{inv.landlord}</b>
                <small>{inv.booked ? 'accepted your request' : 'added you as a tenant'}</small>
              </div>
              {inv.verified && (
                <span className="ij-ok">
                  <Icon name="shield" size={14} />
                  Verified
                </span>
              )}
            </div>
            <div className="ij-room">
              <span className="ij-room-ic">
                <Icon name="door" />
              </span>
              <div>
                <b>{inv.room}</b>
                <small>{money(inv.rent)} a month</small>
              </div>
            </div>
            <div className="ij-facts">
              <div>
                <small>{inv.booked ? 'Accepted on' : 'Moved in'}</small>
                <b>{fmtD(new Date(inv.since))}</b>
              </div>
              <div>
                <small>{inv.booked ? 'Link works until' : 'Rent paid until'}</small>
                <b>{fmtD(new Date(inv.until))}</b>
              </div>
            </div>
          </div>
          <button className="ij-wrong" onClick={wrong}>
            Something is not right
          </button>
        </div>
      )}

      {step === 2 && (
        <div className="ij-in">
          <span className="ij-hero">
            <Icon name="phone" />
          </span>
          <h2 className="ij-h">Last step</h2>
          <p className="ij-p">
            We sent a 6-digit code to <b>{phone}</b>. It shows this phone is yours.
          </p>
          <OtpBoxes value={code} onChange={setCode} devCode={devCode} />
        </div>
      )}

      {step === 3 && (
        <div className="ij-in ij-done">
          <span className="ij-tick">
            <Icon name="check" />
          </span>
          <h2 className="ij-h">Welcome home, {inv?.first}!</h2>
          <p className="ij-p">Your room, rent and receipts are ready in My rent. Pay by MoMo whenever you are ready.</p>
          <ul className="ij-perks">
            <li>
              <Icon name="bell" size={16} />A reminder before rent is due.
            </li>
            <li>
              <Icon name="file" size={16} />
              Your past payments are already there.
            </li>
          </ul>
        </div>
      )}
    </StepSheet>
  );
}

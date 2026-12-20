import { useState } from 'react';
import StepSheet, { OtpBoxes } from '../../components/StepSheet.jsx';
import PhoneField from '../../components/PhoneField.jsx';
import LegalBox from '../../components/LegalBox.jsx';
import Icon from '../../components/Icon.jsx';
import { api } from '../../lib/api.js';
import { phoneOk } from '../../lib/phone.js';
import { useAuth, rememberTenant } from '../../lib/auth.jsx';

// "Tell landlords who you are": a guest's name and phone, then a code. It makes their renter identity once,
// so every landlord they chat with or call sees the same name. A number that already has an account just signs in.
// title and perk change the words for other renter buttons (like Notify me); the account made is the same
export default function WhoSheet({ onDone, onClose, title = 'Tell landlords who you are', perk = 'Free in-app call and chat' }) {
  const { setUser } = useAuth();
  const [step, setStep] = useState(0);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [code, setCode] = useState('');
  const [devCode, setDevCode] = useState('');
  const [back, setBack] = useState(false); // the number already has an AGENTX account
  const [signIn, setSignIn] = useState(false); // "Already have an account?": just the number, then the code
  const [legal, setLegal] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // step 1: send the code (a number with an account gets a sign-in code instead); step 2: check it
  const next = async () => {
    setError('');
    if (step === 0 && signIn) {
      if (!phoneOk(phone)) return setError('Enter a 10-digit phone number starting with 0.');
    } else if (step === 0) {
      if (name.trim().length < 3) return setError('Enter your full name as it is on your Ghana Card.');
      if (!phoneOk(phone)) return setError('Enter a 10-digit phone number starting with 0.');
      if (!agreed) return setError('Tick the box to agree to the terms.');
    }
    if (step === 1 && code.length < 6) return setError('Enter the 6-digit code.');
    setBusy(true);
    try {
      if (step === 0) {
        let d;
        if (signIn) {
          d = await api('/auth/code', { method: 'POST', body: { phone, purpose: 'signin' } });
          setBack(true);
          setDevCode(d.devCode || '');
          setStep(1);
          return;
        }
        try {
          d = await api('/auth/code', { method: 'POST', body: { phone, purpose: 'signup' } });
          setBack(false);
        } catch (e) {
          if (!/already has an AGENTX account/.test(e.message)) throw e;
          d = await api('/auth/code', { method: 'POST', body: { phone, purpose: 'signin' } });
          setBack(true);
        }
        setDevCode(d.devCode || '');
        setStep(1);
      } else {
        const body = back ? { phone, code, purpose: 'signin' } : { phone, code, purpose: 'signup', role: 'tenant', name, agreed: true };
        const d = await api('/auth/verify', { method: 'POST', body });
        rememberTenant(d.user);
        setUser(d.user);
        onDone();
      }
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <StepSheet
      label={signIn ? 'Sign in' : title}
      stepText={'Step ' + (step + 1) + ' of 2'}
      pct={step ? 75 : 35}
      segs={2}
      filled={step + 1}
      onClose={onClose}
      error={error}
      canBack={step === 1}
      onBack={() => (setStep(0), setCode(''), setError(''))}
      nextLabel={step ? (back ? 'Sign in and continue' : 'Continue') : 'Send me a code'}
      onNext={next}
      busy={busy}
    >
      {step === 0 && signIn && (
        <div className="ij-in who-in">
          <span className="ij-hero">
            <Icon name="user" />
          </span>
          <h2 className="ij-h">Welcome back</h2>
          <p className="ij-p">Sign in with the phone number on your AGENTX account. No password needed.</p>
          <PhoneField label="Your phone number" value={phone} onChange={setPhone} hint="" />
          <p className="who-switch">
            New to AGENTX?{' '}
            <button type="button" className="agree-link" onClick={() => (setSignIn(false), setError(''))}>
              Create a renter account
            </button>
          </p>
        </div>
      )}

      {step === 0 && !signIn && (
        <div className="ij-in who-in">
          <span className="ij-hero">
            <Icon name="user" />
          </span>
          <h2 className="ij-h">{title}</h2>
          <label className="ij-field">
            <span className="lbl">Your full name</span>
            <input className="in" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Ama Mensah" autoComplete="name" />
          </label>
          <PhoneField label="Your phone number" value={phone} onChange={setPhone} hint="" />
          <label className="agree">
            <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
            <span>
              I agree to the AGENTX{' '}
              <button type="button" className="agree-link" onClick={(e) => (e.preventDefault(), setLegal('terms'))}>
                Terms of use
              </button>{' '}
              and{' '}
              <button type="button" className="agree-link" onClick={(e) => (e.preventDefault(), setLegal('privacy'))}>
                Privacy policy
              </button>
            </span>
          </label>
          <ul className="ij-perks">
            <li>
              <Icon name="check" size={16} />
              {perk}
            </li>
          </ul>
          <p className="who-switch">
            Already have an account?{' '}
            <button type="button" className="agree-link" onClick={() => (setSignIn(true), setError(''))}>
              Sign in
            </button>
          </p>
          {legal && <LegalBox start={legal} who="renter" onClose={() => setLegal('')} />}
        </div>
      )}

      {step === 1 && (
        <div className="ij-in who-in">
          <span className="ij-hero">
            <Icon name="phone" />
          </span>
          <h2 className="ij-h">{back ? 'Welcome back' : 'Check your number'}</h2>
          <p className="ij-p">
            {back ? 'This number already has an AGENTX account. ' : ''}We sent a 6-digit code to <b>{phone}</b>.
          </p>
          <OtpBoxes value={code} onChange={setCode} devCode={devCode} />
        </div>
      )}
    </StepSheet>
  );
}

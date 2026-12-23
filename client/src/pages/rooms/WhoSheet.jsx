import { useState } from 'react';
import StepSheet, { OtpBoxes } from '../../components/StepSheet.jsx';
import PhoneField from '../../components/PhoneField.jsx';
import LegalBox from '../../components/LegalBox.jsx';
import Icon from '../../components/Icon.jsx';
import KeepBox from '../../components/KeepBox.jsx';
import GoogleBtn from '../../components/GoogleBtn.jsx';
import { api } from '../../lib/api.js';
import { keepStart, saveKeep } from '../../lib/keep.js';
import { loginOk } from '../../lib/phone.js';
import { useAuth, rememberTenant } from '../../lib/auth.jsx';

// "Tell landlords who you are": a guest's name and number or email, then a code. It makes their renter identity once,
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
  const [via, setVia] = useState(''); // signing in: where the code went, 'email' or 'phone' (the email first when the account has both)
  const [sent, setSent] = useState({ via: '', to: '', other: null }); // how the code went, where, and the other way to try
  const [back, setBack] = useState(false); // the number already has an AGENTX account
  const [signIn, setSignIn] = useState(false); // "Already have an account?": just the number, then the code
  const [keep, setKeep] = useState(keepStart); // Keep me signed in (signing in only)
  const [legal, setLegal] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const mail = phone.includes('@'); // they typed an email
  // a code went out: keep how, where and the other way, for step 2
  const gotCode = (d) => (setDevCode(d.devCode || ''), setSent({ via: d.via || '', to: d.to || phone, other: d.other || null }), setVia(d.way || ''));

  // "Try a different way": the code goes to the account's other number or email
  const tryOther = async () => {
    setError('');
    setCode('');
    setBusy(true);
    try {
      gotCode(await api('/auth/code', { method: 'POST', body: { login: phone, purpose: 'signin', via: sent.other } }));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  // Continue with Google: signs in, or makes the renter account (name and terms as with a number)
  const google = async (credential) => {
    setError('');
    if (!signIn && !agreed) return setError('Tick the box to agree to the terms.');
    setBusy(true);
    try {
      const body = signIn ? { credential, side: 'homes', keep } : { credential, purpose: 'signup', role: 'tenant', name, agreed: true };
      const d = await api('/auth/google', { method: 'POST', body });
      if (signIn) saveKeep(keep);
      rememberTenant(d.user);
      setUser(d.user);
      onDone();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  // step 1: send the code (a number with an account gets a sign-in code instead); step 2: check it
  const next = async () => {
    setError('');
    if (step === 0 && signIn) {
      if (!loginOk(phone)) return setError('Enter your phone number or email.');
    } else if (step === 0) {
      if (name.trim().length < 3) return setError('Enter your full name as it is on your Ghana Card.');
      if (!loginOk(phone)) return setError('Enter your phone number or email. A Ghana number has 10 digits starting with 0.');
      if (!agreed) return setError('Tick the box to agree to the terms.');
    }
    if (step === 1 && code.length < 6) return setError('Enter the 6-digit code.');
    setBusy(true);
    try {
      if (step === 0) {
        let d;
        if (signIn) {
          d = await api('/auth/code', { method: 'POST', body: { login: phone, purpose: 'signin' } });
          setBack(true);
          gotCode(d);
          setStep(1);
          return;
        }
        try {
          d = await api('/auth/code', { method: 'POST', body: { login: phone, purpose: 'signup' } });
          setBack(false);
        } catch (e) {
          if (!/already has an AGENTX account/.test(e.message)) throw e;
          d = await api('/auth/code', { method: 'POST', body: { login: phone, purpose: 'signin', via: mail ? undefined : 'phone' } });
          setBack(true);
        }
        gotCode(d);
        setStep(1);
      } else {
        const body = back
          ? { login: phone, via: via || undefined, code, purpose: 'signin', keep }
          : { login: phone, code, purpose: 'signup', role: 'tenant', name, agreed: true };
        const d = await api('/auth/verify', { method: 'POST', body });
        if (back) saveKeep(keep);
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
      onBack={() => (setStep(0), setCode(''), setVia(''), setError(''))}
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
          <p className="ij-p">Sign in with the phone number or email on your AGENTX account. No password needed.</p>
          <PhoneField label="Phone number or email" value={phone} onChange={setPhone} hint="" world email />
          <KeepBox on={keep} set={setKeep} />
          <GoogleBtn onToken={google} busy={busy} />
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
          <PhoneField label="Your phone number or email" value={phone} onChange={setPhone} hint="" world email />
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
          <GoogleBtn onToken={google} busy={busy} text="signup_with" />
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
            <Icon name={sent.via === 'email' ? 'mail' : 'phone'} />
          </span>
          <h2 className="ij-h">{back ? 'Welcome back' : sent.via === 'email' ? 'Check your email' : 'Check your number'}</h2>
          <p className="ij-p">
            {back && !signIn ? (mail ? 'This email' : 'This number') + ' already has an AGENTX account. ' : ''}We sent a 6-digit code{' '}
            {sent.via === 'email' ? 'by email' : sent.via === 'whatsapp' ? 'by WhatsApp' : ''} to <b>{back ? sent.to || phone : phone.trim()}</b>.
          </p>
          <OtpBoxes value={code} onChange={setCode} devCode={devCode} />
          {back && sent.other && (
            <button type="button" className="link-btn code-other" onClick={tryOther} disabled={busy}>
              Try a different way
            </button>
          )}
          {/* signing up with a number that has an account: this is their sign-in, so the box is here */}
          {back && !signIn && <KeepBox on={keep} set={setKeep} />}
        </div>
      )}
    </StepSheet>
  );
}

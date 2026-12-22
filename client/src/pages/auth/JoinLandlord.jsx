import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import AuthCard from '../../components/AuthCard.jsx';
import PhoneField from '../../components/PhoneField.jsx';
import CodeField from '../../components/CodeField.jsx';
import GoogleBtn from '../../components/GoogleBtn.jsx';
import LegalBox from '../../components/LegalBox.jsx';
import { ID_STEPS, CardStep, FaceStep, DoneStep, WaitStep, VerifyLater, saveCard } from '../../components/IdSteps.jsx';
import { api } from '../../lib/api.js';
import { loginOk } from '../../lib/phone.js';
import { useAuth } from '../../lib/auth.jsx';
import { useToast } from '../../lib/toast.jsx';

// Create a landlord account: name → number or email and its code, or Google (the account is made here) → Ghana Card → face check → verified
export default function JoinLandlord() {
  const nav = useNavigate();
  const { user, setUser } = useAuth();
  const say = useToast();
  const [step, setStep] = useState(0);
  // a marketer's link (/join/MK-YAW24) fills in their code
  const mk = (useSearchParams()[0].get('mk') || '').toUpperCase().slice(0, 12);
  const [f, setF] = useState({ name: '', marketerCode: mk, agreed: false, phone: '', code: '', card: '', photo: null });
  const [face, setFace] = useState(0);
  const [waiting, setWaiting] = useState(false); // the selfie went to AGENTX staff for review
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [devCode, setDevCode] = useState('');
  const [sent, setSent] = useState({ via: '', to: '' }); // how the code went: SMS (Ghana), WhatsApp (abroad) or email
  const [legal, setLegal] = useState('');
  const set =(k) => (v) => setF((x) => ({ ...x, [k]: v }));

  // ask the server to send a code to the number or email
  const sendCode = async () => {
    const d = await api('/auth/code', { method: 'POST', body: { login: f.phone, purpose: 'signup' } });
    setDevCode(d.devCode || '');
    setSent({ via: d.via || '', to: f.phone.trim() }); // in full, so a typing mistake shows
  };

  // Sign up with Google instead of a number: the account is made straight away, then the Ghana Card step
  const google = async (credential) => {
    setError('');
    setBusy(true);
    try {
      const d = await api('/auth/google', {
        method: 'POST',
        body: { credential, purpose: 'signup', role: 'landlord', name: f.name, marketerCode: f.marketerCode, agreed: f.agreed },
      });
      setUser(d.user);
      setStep(3);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  // what the main button does on each step
  const next = async () => {
    setError('');
    if (step === 0) {
      if (f.name.trim().length < 3) return setError('Enter your full name as it is on your Ghana Card.');
      if (!f.agreed) return setError('Tick the box to agree to the terms.');
      // a marketer code must be one a marketer uses
      if (f.marketerCode.trim()) {
        const d = await api('/auth/marketer-code?code=' + encodeURIComponent(f.marketerCode.trim())).catch(() => ({ ok: true }));
        if (!d.ok) return setError('No marketer uses that code. Check it, or leave it empty.');
      }
      return setStep(1);
    }
    if (step === 4) {
      if (face < 100) return setError('Finish the face check');
      return setStep(5);
    }
    if (step === 5 && waiting) {
      say("Account created. We'll message you when your Ghana Card check is done.");
      return nav('/landlord');
    }
    if (step === 5) {
      say('Account verified.');
      return nav('/landlord');
    }

    setBusy(true);
    try {
      if (step === 1) {
        if (!loginOk(f.phone)) throw new Error('Enter your phone number or email. A Ghana number has 10 digits starting with 0.');
        await sendCode();
        setStep(2);
      } else if (step === 2) {
        if (f.code.length !== 6) throw new Error('Enter the 6-digit code.');
        const d = await api('/auth/verify', {
          method: 'POST',
          body: { login: f.phone, code: f.code, purpose: 'signup', role: 'landlord', name: f.name, marketerCode: f.marketerCode, agreed: f.agreed },
        });
        setUser(d.user);
        setStep(3);
      } else if (step === 3) {
        await saveCard(f.card, f.photo);
        setStep(4);
      }
    } catch (e) {
      setError(e.message);
      if (step === 2) set('code')('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthCard
      title={step === 5 ? (waiting ? 'Waiting for review' : 'You are verified') : 'Create your account'}
      stepLabel={step === 5 ? (waiting ? 'Sent' : 'All done') : `Step ${step + 1} of 5`}
      progress={Math.round(((step + 1) / 6) * 100)}
      segs={5}
      filled={Math.min(step + 1, 5)}
      steps={ID_STEPS}
      current={step}
      icon={['user', 'phone', 'chat', 'file'][step]}
      error={error}
      busy={busy}
      onBack={step === 1 || step === 2 || (step === 4 && face < 100) ? () => (setError(''), setStep(step - 1)) : null}
      nextLabel={['Next', 'Send code', 'Check code', 'Next', 'Next', 'Continue'][step]}
      nextDisabled={step === 4 && face < 100}
      onNext={next}
      // the step list: go back to a finished step; once the account is made, name, phone and code are locked
      onStep={(i) => (setError(''), setStep(i))}
      canStep={(i) => step < 5 && (step < 3 || i >= 3)}
      footer={
        step === 0 && (
          <p className="auth-switch">
            Already have an account? <Link to="/sign-in">Sign in</Link>
          </p>
        )
      }
    >
      {/* step 1: name, marketer code and terms */}
      {step === 0 && (
        <>
          <p className="auth-lead">A Ghana Card and face check keep fake landlords out.</p>
          <label className="field">
            <span className="field-label">Full name (as on your Ghana Card)</span>
            <input value={f.name} onChange={(e) => set('name')(e.target.value)} placeholder="Ama Mensah" autoComplete="name" autoFocus />
          </label>
          <label className="field">
            <span className="field-label">Marketer code (optional)</span>
            <input value={f.marketerCode} onChange={(e) => set('marketerCode')(e.target.value.toUpperCase())} placeholder="MK-YAW24" />
          </label>
          {mk && (
            <p className="auth-switch">
              Run a hostel? <Link to={'/hostels/list?mk=' + encodeURIComponent(mk)}>List your hostel instead</Link>
            </p>
          )}
          <label className="agree">
            <input type="checkbox" checked={f.agreed} onChange={(e) => set('agreed')(e.target.checked)} />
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
          {legal && <LegalBox start={legal} onClose={() => setLegal('')} />}
        </>
      )}

      {/* step 2: phone number or email */}
      {step === 1 && (
        <>
          <PhoneField label="Phone number or email" value={f.phone} onChange={set('phone')} autoFocus world email />
          <GoogleBtn onToken={google} busy={busy} text="signup_with" />
        </>
      )}

      {/* step 3: the code */}
      {step === 2 && <CodeField phone={sent.to} via={sent.via} value={f.code} onChange={set('code')} onResend={() => sendCode().catch((e) => setError(e.message))} devCode={devCode} />}

      {/* step 4: Ghana Card */}
      {step === 3 && <CardStep card={f.card} onCard={(v) => (set('card')(v), setError(''))} photo={f.photo} onPhoto={(p) => (set('photo')(p), setError(''))} />}

      {/* step 5: face check */}
      {step === 4 && <FaceStep face={face} setFace={setFace} onError={setError} onVerified={(u, pending) => (pending ? (setWaiting(true), setStep(5)) : setUser(u))} />}

      {/* verified */}
      {step === 5 && (waiting ? <WaitStep name={f.name} /> : <DoneStep name={f.name} role={user?.role} />)}

      {/* the account already exists here, so the checks can wait */}
      {(step === 3 || step === 4) && face < 100 && (
        <VerifyLater
          onLater={() => {
            say('Account created. Verify your Ghana Card any time in Account.');
            nav('/landlord');
          }}
        />
      )}
    </AuthCard>
  );
}

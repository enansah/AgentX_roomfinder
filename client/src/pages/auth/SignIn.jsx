import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import AuthCard from '../../components/AuthCard.jsx';
import PhoneField from '../../components/PhoneField.jsx';
import CodeField from '../../components/CodeField.jsx';
import { api } from '../../lib/api.js';
import { phoneOk, typePhone } from '../../lib/phone.js';
import { useAuth, homeFor, hasSide, rememberTenant } from '../../lib/auth.jsx';

// Sign in with a phone number and an SMS code. No password.
export default function SignIn() {
  const nav = useNavigate();
  const [params] = useSearchParams();
  const { user, setUser } = useAuth();
  // coming from the Hostels side with the same number: start at the code, sent straight away
  const from = useLocation().state;
  const [step, setStep] = useState(from?.phone ? 1 : 0);
  const [phone, setPhone] = useState(from?.phone ? typePhone(from.phone) : '');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [devCode, setDevCode] = useState('');

  // ask the server to text a code to the phone
  const sendCode = async () => {
    const d = await api('/auth/code', { method: 'POST', body: { phone, purpose: 'signin' } });
    setDevCode(d.devCode || '');
  };
  const sent = useRef(false);
  useEffect(() => {
    if (!from?.phone || sent.current) return;
    sent.current = true;
    sendCode().catch((e) => setError(e.message));
  }, []);

  // already signed in on this side: go straight to their pages
  if (user && hasSide(user, 'homes') && (step === 0 || from?.phone)) return <Navigate to={from?.next || homeFor(user)} replace />;

  // step 1 sends the code, step 2 checks it and signs in
  const next = async () => {
    setError('');
    setBusy(true);
    try {
      if (step === 0) {
        if (!phoneOk(phone)) throw new Error('Enter a 10-digit phone number starting with 0.');
        await sendCode();
        setStep(1);
      } else {
        if (code.length !== 6) throw new Error('Enter the 6-digit code.');
        const d = await api('/auth/verify', { method: 'POST', body: { phone, code, purpose: 'signin', side: 'homes' } });
        setUser(d.user);
        rememberTenant(d.user);
        nav(from?.next || params.get('next') || homeFor(d.user), { replace: true });
      }
    } catch (e) {
      setError(e.message);
      if (step === 1) setCode('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthCard
      title="Sign in"
      stepLabel={`Step ${step + 1} of 2`}
      progress={step === 0 ? 50 : 100}
      segs={2}
      filled={step + 1}
      icon={step === 0 ? 'phone' : 'lock'}
      error={error}
      busy={busy}
      onBack={step === 1 ? () => (from?.phone ? nav('/', { replace: true }) : (setError(''), setCode(''), setStep(0))) : null}
      nextLabel={step === 0 ? 'Send code' : 'Sign in'}
      onNext={next}
      footer={
        step === 0 && (
          <p className="auth-switch">
            New to AGENTX? <Link to="/landlord/join">Create an account</Link>
          </p>
        )
      }
    >
      {step === 0 && (
        <>
          <div className="auth-hello">
            <b>Welcome back</b>
            <span>Sign in with the phone number on your AGENTX account. No password needed.</span>
          </div>
          <PhoneField value={phone} onChange={setPhone} autoFocus />
        </>
      )}
      {step === 1 && <CodeField phone={phone} value={code} onChange={setCode} onResend={() => sendCode().catch((e) => setError(e.message))} devCode={devCode} />}
    </AuthCard>
  );
}

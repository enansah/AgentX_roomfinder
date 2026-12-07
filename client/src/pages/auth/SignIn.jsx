import { useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import AuthCard from '../../components/AuthCard.jsx';
import PhoneField from '../../components/PhoneField.jsx';
import CodeField from '../../components/CodeField.jsx';
import { api } from '../../lib/api.js';
import { phoneOk } from '../../lib/phone.js';
import { useAuth, homeFor, rememberTenant } from '../../lib/auth.jsx';

// Sign in with a phone number and an SMS code. No password.
export default function SignIn() {
  const nav = useNavigate();
  const [params] = useSearchParams();
  const { user, setUser } = useAuth();
  const [step, setStep] = useState(0);
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [devCode, setDevCode] = useState('');

  // already signed in: go straight to their pages
  if (user && step === 0) return <Navigate to={homeFor(user)} replace />;

  // ask the server to text a code to the phone
  const sendCode = async () => {
    const d = await api('/auth/code', { method: 'POST', body: { phone, purpose: 'signin' } });
    setDevCode(d.devCode || '');
  };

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
        const d = await api('/auth/verify', { method: 'POST', body: { phone, code, purpose: 'signin' } });
        setUser(d.user);
        rememberTenant(d.user);
        nav(params.get('next') || homeFor(d.user), { replace: true });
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
      icon={step === 0 ? 'phone' : 'lock'}
      error={error}
      busy={busy}
      onBack={step === 1 ? () => (setError(''), setCode(''), setStep(0)) : null}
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

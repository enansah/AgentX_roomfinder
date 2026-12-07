import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import AuthCard from '../../components/AuthCard.jsx';
import PhoneField from '../../components/PhoneField.jsx';
import CodeField from '../../components/CodeField.jsx';
import Icon from '../../components/Icon.jsx';
import LegalBox from '../../components/LegalBox.jsx';
import { api } from '../../lib/api.js';
import { phoneOk } from '../../lib/phone.js';
import { useAuth } from '../../lib/auth.jsx';

// Ghana Card and face check steps are added with the face check page later
const STEPS = ['Your details', 'Phone number', 'SMS code', 'Done'];

// Create a landlord account: details → phone → code → welcome
export default function JoinLandlord() {
  const nav = useNavigate();
  const { setUser } = useAuth();
  const [step, setStep] = useState(0);
  const [f, setF] = useState({ name: '', marketerCode: '', agreed: false, phone: '', code: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [devCode, setDevCode] = useState('');
  const [legal, setLegal] = useState('');
  const set =(k) => (v) => setF((x) => ({ ...x, [k]: v }));

  // ask the server to text a code to the phone
  const sendCode = async () => {
    const d = await api('/auth/code', { method: 'POST', body: { phone: f.phone, purpose: 'signup' } });
    setDevCode(d.devCode || '');
  };

  // what the main button does on each step
  const next = async () => {
    setError('');
    if (step === 0) {
      if (f.name.trim().length < 3) return setError('Enter your full name as it is on your Ghana Card.');
      if (!f.agreed) return setError('Tick the box to agree to the terms.');
      return setStep(1);
    }
    if (step === 3) return nav('/landlord');

    setBusy(true);
    try {
      if (step === 1) {
        if (!phoneOk(f.phone)) throw new Error('Enter a 10-digit phone number starting with 0.');
        await sendCode();
        setStep(2);
      } else if (step === 2) {
        if (f.code.length !== 6) throw new Error('Enter the 6-digit code.');
        const d = await api('/auth/verify', {
          method: 'POST',
          body: { phone: f.phone, code: f.code, purpose: 'signup', role: 'landlord', name: f.name, marketerCode: f.marketerCode, agreed: f.agreed },
        });
        setUser(d.user);
        setStep(3);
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
      title={step === 3 ? 'Account created' : 'Create your account'}
      stepLabel={step === 3 ? 'All done' : `Step ${step + 1} of 3`}
      progress={[25, 50, 75, 100][step]}
      steps={STEPS}
      current={step}
      icon={['user', 'phone', 'lock', 'check'][step]}
      error={error}
      busy={busy}
      onBack={step === 1 || step === 2 ? () => (setError(''), setStep(step - 1)) : null}
      nextLabel={['Next', 'Send code', 'Check code', 'Continue'][step]}
      onNext={next}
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

      {/* step 2: phone */}
      {step === 1 && <PhoneField value={f.phone} onChange={set('phone')} autoFocus />}

      {/* step 3: SMS code */}
      {step === 2 && <CodeField phone={f.phone} value={f.code} onChange={set('code')} onResend={() => sendCode().catch((e) => setError(e.message))} devCode={devCode} />}

      {/* done */}
      {step === 3 && (
        <div className="auth-done">
          <h2>Welcome, {f.name.trim().split(' ')[0]}!</h2>
          <p>Your landlord account is ready. Next, check your Ghana Card and face so tenants can trust your rooms.</p>
          <span className="chip warn">
            <Icon name="shield" size={16} /> Not verified yet
          </span>
        </div>
      )}
    </AuthCard>
  );
}

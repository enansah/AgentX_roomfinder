import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import AuthCard from '../../components/AuthCard.jsx';
import PhoneField from '../../components/PhoneField.jsx';
import CodeField from '../../components/CodeField.jsx';
import KeepBox from '../../components/KeepBox.jsx';
import GoogleBtn from '../../components/GoogleBtn.jsx';
import { api } from '../../lib/api.js';
import { keepStart, saveKeep } from '../../lib/keep.js';
import { loginOk, showPhone } from '../../lib/phone.js';
import { useAuth, homeFor, hasSide, rememberTenant } from '../../lib/auth.jsx';
import Icon from '../../components/Icon.jsx';
import { useBack } from '../../lib/back.js';

// Sign in with a phone number or email and a 6-digit code, or with Google. No password.
export default function SignIn() {
  const nav = useNavigate();
  const [params] = useSearchParams();
  const { user, setUser } = useAuth();
  // coming from the Hostels side with the same number: start at the code, sent straight away
  const from = useLocation().state;
  const [step, setStep] = useState(from?.phone ? 1 : 0);
  const [phone, setPhone] = useState(from?.phone ? showPhone(from.phone) : ''); // the number or email typed
  const [via, setVia] = useState(''); // where the code went: 'email' or 'phone' (the email first when the account has both)
  const [sent, setSent] = useState({ via: '', to: '', other: null }); // how it went (sms, whatsapp, email), where, and the other way to try
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [devCode, setDevCode] = useState('');
  const [keep, setKeep] = useState(keepStart); // Keep me signed in
  const [pick, setPick] = useState(false); // "Create an account": find a room or rent one out

  // ask the server to send a code (pick 'phone' or 'email' for "Try a different way")
  const sendCode = async (pick = via) => {
    const d = await api('/auth/code', { method: 'POST', body: { login: phone, purpose: 'signin', via: pick || undefined } });
    setDevCode(d.devCode || '');
    setSent({ via: d.via || '', to: d.to || phone, other: d.other || null });
    setVia(d.way || '');
  };
  const asked = useRef(false);
  useEffect(() => {
    if (!from?.phone || asked.current) return;
    asked.current = true;
    sendCode().catch((e) => setError(e.message));
  }, []);

  // signed in (code or Google): go to their pages
  const done = (d) => {
    saveKeep(keep);
    setUser(d.user);
    rememberTenant(d.user);
    nav(from?.next || params.get('next') || homeFor(d.user), { replace: true });
  };

  // Continue with Google: signs in the account linked to it, with no code
  const google = async (credential) => {
    setError('');
    setBusy(true);
    try {
      done(await api('/auth/google', { method: 'POST', body: { credential, side: 'homes', keep } }));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  // already signed in on this side: go straight to their pages
  if (user && hasSide(user, 'homes') && (step === 0 || from?.phone)) return <Navigate to={from?.next || homeFor(user)} replace />;

  // step 1 sends the code, step 2 checks it and signs in
  const next = async () => {
    setError('');
    setBusy(true);
    try {
      if (step === 0) {
        if (!loginOk(phone)) throw new Error('Enter your phone number or email.');
        await sendCode();
        setStep(1);
      } else {
        if (code.length !== 6) throw new Error('Enter the 6-digit code.');
        done(await api('/auth/verify', { method: 'POST', body: { login: phone, via: via || undefined, code, purpose: 'signin', side: 'homes', keep } }));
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
      onBack={step === 1 ? () => (from?.phone ? nav('/', { replace: true }) : (setError(''), setCode(''), setVia(''), setStep(0))) : null}
      nextLabel={step === 0 ? 'Send code' : 'Sign in'}
      onNext={next}
      footer={
        step === 0 && (
          <p className="auth-switch">
            New to AGENTX?{' '}
            <button type="button" className="auth-link" onClick={() => setPick(true)}>
              Create an account
            </button>
          </p>
        )
      }
    >
      {step === 0 && (
        <>
          <div className="auth-hello">
            <b>Welcome back</b>
            <span>Sign in with the phone number or email on your AGENTX account. No password needed.</span>
          </div>
          <PhoneField label="Phone number or email" value={phone} onChange={setPhone} autoFocus world email hint="We send you a sign-in code." />
          <KeepBox on={keep} set={setKeep} />
          <GoogleBtn onToken={google} busy={busy} />
        </>
      )}
      {pick && <JoinPick onClose={() => setPick(false)} go={(to) => nav(to)} />}
      {step === 1 && (
        <>
        <CodeField
          phone={sent.to}
          via={sent.via}
          value={code}
          onChange={setCode}
          onResend={() => sendCode().catch((e) => setError(e.message))}
          onOther={sent.other ? () => (setCode(''), setError(''), sendCode(sent.other).catch((e) => setError(e.message))) : null}
          devCode={devCode}
        />
        {/* they came straight to the code (from Hostels), so the box is here */}
        {from?.phone && <KeepBox on={keep} set={setKeep} />}
        </>
      )}
    </AuthCard>
  );
}

// "Create an account": renters make theirs on the map (name, phone, code); landlords go to their sign-up.
// Drawn on the page body so the sign-in card's buttons never sit on top of it.
function JoinPick({ onClose, go }) {
  useBack(onClose);
  // centre it on the white sign-in card (from its icon to its button), or on the screen when it doesn't fit there
  const box = useRef(null);
  const [pad, setPad] = useState(null);
  useLayoutEffect(() => {
    const fit = () => {
      const body = document.querySelector('.auth-body')?.getBoundingClientRect();
      const foot = document.querySelector('.auth-foot')?.getBoundingClientRect();
      const h = box.current?.offsetHeight || 0;
      if (!body || !foot) return setPad(null);
      const card = { left: body.left, right: body.right };
      const top = Math.max(0, body.top);
      const bottom = Math.min(foot.bottom, innerHeight);
      if (bottom - top < h + 24) return setPad(null);
      setPad({ paddingTop: Math.max(12, top), paddingBottom: Math.max(12, innerHeight - bottom), paddingLeft: Math.max(16, card.left), paddingRight: Math.max(16, innerWidth - card.right) });
    };
    fit();
    addEventListener('resize', fit);
    return () => removeEventListener('resize', fit);
  }, []);
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return createPortal(
    <div className="dlg-bg" style={pad || undefined} onClick={onClose}>
      <div ref={box} className="dlg join-pick" role="dialog" aria-modal="true" aria-label="Create an account" onClick={(e) => e.stopPropagation()}>
        <h2>Create an account</h2>
        <div className="dlg-msg">What would you like to do?</div>
        <button className="jp-opt" onClick={() => go('/rooms?join=1')} autoFocus>
          <span className="jp-ic">
            <Icon name="search" />
          </span>
          <span className="jp-t">
            <b>Find a room</b>
            <small>Call and chat with landlords, get alerts for new rooms</small>
          </span>
        </button>
        <button className="jp-opt" onClick={() => go('/landlord/join')}>
          <span className="jp-ic land">
            <Icon name="plus" />
          </span>
          <span className="jp-t">
            <b>Rent out a room</b>
            <small>List your rooms and collect rent</small>
          </span>
        </button>
        <button className="btn sec" onClick={onClose}>
          Cancel
        </button>
      </div>
    </div>,
    document.body,
  );
}

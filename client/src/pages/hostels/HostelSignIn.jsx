import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import AuthCard from '../../components/AuthCard.jsx';
import Icon from '../../components/Icon.jsx';
import PhoneField from '../../components/PhoneField.jsx';
import CodeField from '../../components/CodeField.jsx';
import KeepBox from '../../components/KeepBox.jsx';
import GoogleBtn from '../../components/GoogleBtn.jsx';
import { api } from '../../lib/api.js';
import { keepStart, saveKeep } from '../../lib/keep.js';
import { useAuth } from '../../lib/auth.jsx';
import { useToast } from '../../lib/toast.jsx';
import { loginOk, showPhone } from '../../lib/phone.js';
import { hsInitials, rememberManager, setCurHostel } from '../../lib/hostels.js';
import './hostels.css';

// Manager sign-in: phone or email, then the code (or Google), then which hostel when the account runs more than one
export default function HostelSignIn() {
  const { setUser } = useAuth();
  const nav = useNavigate();
  const say = useToast();
  // coming from the Homes side with the same number: start at the code, sent straight away;
  // next: the hostel page they were opening (e.g. a student's chat from a phone alert), else the dashboard
  const from = useLocation().state;
  const [step, setStep] = useState(from?.phone ? 2 : 1);
  const [phone, setPhone] = useState(from?.phone ? showPhone(from.phone) : ''); // the number or email typed
  const [via, setVia] = useState(''); // where the code went: 'email' or 'phone' (the email first when the account has both)
  const [sent, setSent] = useState({ via: '', to: '', other: null }); // how the code went, where, and the other way to try
  const [code, setCode] = useState('');
  const [devCode, setDevCode] = useState('');
  const [keep, setKeep] = useState(keepStart); // Keep me signed in
  const [mine, setMine] = useState([]);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  // send the code ("Hostel not found" when no hostel uses the number or email); pick 'phone' or 'email' for "Try a different way"
  const sendCode = async (pick = via) => {
    const d = await api('/hostels/code', { method: 'POST', body: { login: phone, for: 'signin', via: pick || undefined } });
    setDevCode(d.devCode || '');
    setSent({ via: d.via || '', to: d.to || phone, other: d.other || null });
    setVia(d.way || '');
  };

  const asked = useRef(false);
  useEffect(() => {
    if (!from?.phone || asked.current) return;
    asked.current = true;
    sendCode().catch((e) => setErr(e.message));
  }, []);

  // signed in (code or Google): open the hostel, or ask which one
  const signedIn = async (d) => {
    saveKeep(keep);
    setUser(d.user);
    const { hostels, approve = [] } = await api('/hostels/mine');
    // an owner whose only hostel is waiting for them: its approve page
    if (!hostels.length && approve.length) return nav('/hostels/approve/' + approve[0].token, { replace: true });
    if (hostels.length > 1) {
      setMine(hostels);
      setStep(3);
    } else if (hostels.length) enter(hostels[0]);
    else setErr('Hostel not found');
  };

  // picked SMS/WhatsApp or email, or Google: same busy and error handling
  const run = async (job) => {
    setErr('');
    setBusy(true);
    try {
      await job();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };
  const google = (credential) => run(async () => signedIn(await api('/auth/google', { method: 'POST', body: { credential, side: 'hostels', keep } })));

  // open one hostel's dashboard
  const enter = (h) => {
    setCurHostel(h.id);
    rememberManager(true);
    say('Signed in to ' + h.name + '.');
    nav(from?.next || '/hostel', { replace: true });
  };

  const next = async () => {
    setErr('');
    if (step === 1 && !loginOk(phone)) return setErr('Enter your phone number or email');
    setBusy(true);
    try {
      if (step === 1) {
        await sendCode();
        setStep(2);
      } else {
        await signedIn(await api('/auth/verify', { method: 'POST', body: { login: phone, via: via || undefined, code, purpose: 'signin', side: 'hostels', keep } }));
      }
    } catch (e) {
      if (step === 2) setCode('');
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  // same frame as the Homes sign-in, in AGENTX teal; a hostel's own colour starts on its dashboard
  return (
    <AuthCard
      title={step === 3 ? 'Choose a hostel' : 'Sign in to your hostel'}
      stepLabel={step === 3 ? 'Signed in' : `Step ${step} of 2`}
      progress={step === 1 ? 50 : 100}
      segs={2}
      filled={Math.min(step, 2)}
      icon={step === 2 ? 'lock' : 'users'}
      error={err}
      busy={busy}
      onBack={
        step === 2 ? () => (from?.phone ? nav('/hostels', { replace: true }) : (setStep(1), setCode(''), setVia(''), setErr(''))) : null
      }
      nextLabel={step === 2 ? 'Sign in' : 'Send code'}
      onNext={next}
      noNext={step === 3}
      closeTo="/hostels"
      footer={
        step === 1 && (
          <p className="auth-switch">
            Hostel not on AGENTX yet? <Link to="/hostels/list">List my hostel</Link>
          </p>
        )
      }
    >
      {step === 1 && (
        <>
          <div className="auth-hello">
            <b>Manage my hostel</b>
            <span>Use the phone number or email of the hostel manager or a staff member. Porters sign in here with their own.</span>
          </div>
          <PhoneField value={phone} onChange={setPhone} autoFocus label="Phone number or email" world email hint="We send you a sign-in code." />
          <KeepBox on={keep} set={setKeep} />
          <GoogleBtn onToken={google} busy={busy} />
        </>
      )}
      {step === 2 && (
        <>
        <CodeField
          phone={sent.to}
          via={sent.via}
          value={code}
          onChange={setCode}
          onResend={() => sendCode().catch((e) => setErr(e.message))}
          onOther={sent.other ? () => (setCode(''), setErr(''), sendCode(sent.other).catch((e) => setErr(e.message))) : null}
          devCode={devCode}
        />
        {/* they came straight to the code (from Homes), so the box is here */}
        {from?.phone && <KeepBox on={keep} set={setKeep} />}
        </>
      )}

      {/* this number runs more than one hostel */}
      {step === 3 && (
        <>
          <p className="auth-lead">This account runs more than one hostel. Which one do you want to open?</p>
          <div className="hs-cplist" style={{ '--hc': '#0e6e8c' }}>
            {mine.map((h) => (
              <button type="button" key={h.id} className="hs-cprow" onClick={() => enter(h)}>
                {h.logo_url ? <img className="hs-logo" src={h.logo_url} alt="" /> : <span className="hs-logo">{hsInitials(h.name)}</span>}
                <span className="hs-grow">
                  <b>{h.name}</b>
                  <small>
                    {h.campus} · {h.role === 'manager' ? 'Manager' : 'Porter'}
                  </small>
                </span>
                <Icon name="next" size={16} />
              </button>
            ))}
          </div>
        </>
      )}
    </AuthCard>
  );
}

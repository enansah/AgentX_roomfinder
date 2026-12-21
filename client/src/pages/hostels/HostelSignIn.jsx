import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import AuthCard from '../../components/AuthCard.jsx';
import Icon from '../../components/Icon.jsx';
import PhoneField from '../../components/PhoneField.jsx';
import CodeField from '../../components/CodeField.jsx';
import { api } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.jsx';
import { useToast } from '../../lib/toast.jsx';
import { phoneOk, typePhone } from '../../lib/phone.js';
import { hsInitials, rememberManager, setCurHostel } from '../../lib/hostels.js';
import './hostels.css';

// Manager sign-in: phone, then the SMS code, then which hostel when the number runs more than one
export default function HostelSignIn() {
  const { setUser } = useAuth();
  const nav = useNavigate();
  const say = useToast();
  // coming from the Homes side with the same number: start at the code, sent straight away;
  // next: the hostel page they were opening (e.g. a student's chat from a phone alert), else the dashboard
  const from = useLocation().state;
  const [step, setStep] = useState(from?.phone ? 2 : 1);
  const [phone, setPhone] = useState(from?.phone ? typePhone(from.phone) : '');
  const [code, setCode] = useState('');
  const [devCode, setDevCode] = useState('');
  const [mine, setMine] = useState([]);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  // send the code; "Hostel not found" when no hostel uses the number
  const sendCode = async () => {
    const d = await api('/hostels/code', { method: 'POST', body: { phone, for: 'signin' } });
    setDevCode(d.devCode || '');
  };

  const sent = useRef(false);
  useEffect(() => {
    if (!from?.phone || sent.current) return;
    sent.current = true;
    sendCode().catch((e) => setErr(e.message));
  }, []);

  // open one hostel's dashboard
  const enter = (h) => {
    setCurHostel(h.id);
    rememberManager(true);
    say('Signed in to ' + h.name + '.');
    nav(from?.next || '/hostel', { replace: true });
  };

  const next = async () => {
    setErr('');
    if (step === 1 && !phoneOk(phone)) return setErr('Enter a 10-digit phone number starting with 0');
    setBusy(true);
    try {
      if (step === 1) {
        await sendCode();
        setStep(2);
      } else {
        const d = await api('/auth/verify', { method: 'POST', body: { phone, code, purpose: 'signin', side: 'hostels' } });
        setUser(d.user);
        const { hostels, approve = [] } = await api('/hostels/mine');
        // an owner whose only hostel is waiting for them: its approve page
        if (!hostels.length && approve.length) return nav('/hostels/approve/' + approve[0].token, { replace: true });
        if (hostels.length > 1) {
          setMine(hostels);
          setStep(3);
        } else if (hostels.length) enter(hostels[0]);
        else setErr('Hostel not found');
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
      onBack={step === 2 ? () => (from?.phone ? nav('/hostels', { replace: true }) : (setStep(1), setCode(''), setErr(''))) : null}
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
            <span>Use the phone number of the hostel manager or a staff member. Porters sign in here with their own number.</span>
          </div>
          <PhoneField value={phone} onChange={setPhone} autoFocus label="Manager or staff phone number" />
        </>
      )}
      {step === 2 && <CodeField phone={phone} value={code} onChange={setCode} onResend={() => sendCode().catch((e) => setErr(e.message))} devCode={devCode} />}

      {/* this number runs more than one hostel */}
      {step === 3 && (
        <>
          <p className="auth-lead">This number runs more than one hostel. Which one do you want to open?</p>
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

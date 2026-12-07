import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Icon from '../../components/Icon.jsx';
import CodeField from '../../components/CodeField.jsx';
import { api } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.jsx';
import { useToast } from '../../lib/toast.jsx';
import { phoneOk, typePhone } from '../../lib/phone.js';
import { hsInitials, hsLook, rememberManager, setCurHostel } from '../../lib/hostels.js';
import './hostels.css';

// Manager sign-in: phone, then the SMS code, then which hostel when the number runs more than one
export default function HostelSignIn() {
  const { setUser } = useAuth();
  const nav = useNavigate();
  const say = useToast();
  const [step, setStep] = useState(1);
  const [phone, setPhone] = useState('');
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

  // open one hostel's dashboard
  const enter = (h) => {
    setCurHostel(h.id);
    rememberManager(true);
    say('Signed in to ' + h.name + '.');
    nav('/hostel', { replace: true });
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
        const d = await api('/auth/verify', { method: 'POST', body: { phone, code, purpose: 'signin' } });
        setUser(d.user);
        const { hostels } = await api('/hostels/mine');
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

  const title = step === 3 ? 'Choose a hostel' : step === 2 ? 'Enter the code we sent' : 'Sign in to your hostel';
  const lead =
    step === 1 ? 'Use the phone number of the hostel manager or a staff member.' : step === 2 ? 'We sent it by SMS. It takes a few seconds to arrive.' : '';

  return (
    <div className="hs-root">
      <div className="hs-page hs-mspage">
        <div className="hs-bar">
          <button className="hs-back" onClick={() => (step === 2 ? (setStep(1), setCode(''), setErr('')) : nav('/hostels'))} aria-label="Back">
            <Icon name="back" />
          </button>
          <b>Manage my hostel</b>
        </div>
        <div className="hs-scroll hs-flow-wrap">
          <div className="hs-in hs-narrow hs-flow">
            <span className="hs-hero">
              <Icon name="users" />
            </span>
            <h2 className="hs-h2">{title}</h2>
            {lead && <p className="hs-lead">{lead}</p>}

            {step === 1 && (
              <>
                <label className="hs-f">
                  <span className="lbl">Manager or staff phone number</span>
                  <input
                    className="in"
                    type="tel"
                    inputMode="tel"
                    value={phone}
                    onChange={(e) => setPhone(typePhone(e.target.value))}
                    onKeyDown={(e) => e.key === 'Enter' && next()}
                    placeholder="027 700 0000"
                    autoFocus
                  />
                </label>
                <small className="hs-note">Porters sign in here with their own number.</small>
              </>
            )}
            {step === 2 && (
              <CodeField phone={phone} value={code} onChange={setCode} onResend={() => sendCode().catch((e) => setErr(e.message))} devCode={devCode} />
            )}

            {err && <span className="err">{err}</span>}

            {/* this number runs more than one hostel */}
            {step === 3 && (
              <>
                <p className="hs-lead">This number runs more than one hostel. Which one do you want to open?</p>
                <div className="hs-cplist">
                  {mine.map((h) => (
                    <button key={h.id} className="hs-cprow" onClick={() => enter(h)} style={hsLook(h)}>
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
            {step !== 3 && (
              <button className="btn block hs-btn" onClick={next} disabled={busy}>
                {step === 2 ? 'Sign in' : 'Send code'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

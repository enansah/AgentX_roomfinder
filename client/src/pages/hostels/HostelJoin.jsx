import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import Icon from '../../components/Icon.jsx';
import Logo from '../../components/Logo.jsx';
import CodeField from '../../components/CodeField.jsx';
import LegalBox from '../../components/LegalBox.jsx';
import { api } from '../../lib/api.js';
import { useToast } from '../../lib/toast.jsx';
import { phoneOk, typePhone } from '../../lib/phone.js';
import { savedStudent, saveStudent } from '../../lib/hostels.js';
import './hostels.css';
import { useBack } from '../../lib/back.js';

// Student join and sign-in.
// Join here: hostel code + phone → 6-digit code, the AGENTX terms and "Keep me signed in" → the house rules → the dashboard.
// Log in here: phone → code with "Keep me signed in" → the dashboard. Continue as: the code only. Neither shows the rules.
export default function HostelJoin() {
  const nav = useNavigate();
  const say = useToast();
  const st = useLocation().state || {};
  const [mode, setMode] = useState(st.mode === 'signin' ? 'signin' : 'join');
  const [step, setStep] = useState(st.step || 1);
  const cont = !!st.cont; // Continue as: the code was sent from the welcome page
  const [code, setCode] = useState('');
  const [phone, setPhone] = useState(st.phone ? typePhone(st.phone) : '');
  const [otp, setOtp] = useState('');
  const [devCode, setDevCode] = useState(st.devCode || '');
  const [keep, setKeep] = useState(false);
  const [terms, setTerms] = useState(false);
  const [needTerms, setNeedTerms] = useState(!!st.terms);
  const [rules, setRules] = useState(st.rules || []);
  const [hostel, setHostel] = useState(st.hostel || '');
  const [rAgree, setRAgree] = useState(false);
  const [first, setFirst] = useState(!!st.first);
  const [me, setMe] = useState(st.me || null);
  const [legal, setLegal] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const signin = mode === 'signin';
  const body = () => ({ mode, code, phone });
  // a kept student stays kept when they come back with Continue as
  const keepNow = cont ? !!savedStudent()?.keep : keep;

  // send the 6-digit code (also "Send a new code")
  const send = async () => {
    const d = await api('/student/code', { method: 'POST', body: body() });
    setDevCode(d.devCode || '');
    setNeedTerms(!!d.terms);
    setHostel(d.hostel);
  };
  // into the dashboard, remembered on this phone
  const finish = (m, isFirst) => {
    saveStudent({ ...m, keep: keepNow, left: false });
    say(
      (!isFirst ? 'Welcome back, ' : 'Welcome to ' + m.hostel + ', ') +
        m.name.split(' ')[0] +
        '.' +
        (isFirst && keepNow ? " You'll stay signed in on this phone." : ''),
    );
    nav('/hostels/student', { replace: true });
  };

  const next = async () => {
    setErr('');
    if (step === 1 && signin && !phoneOk(phone)) return setErr('Enter a 10-digit phone number starting with 0');
    if (step === 2 && otp.length !== 6) return setErr('Enter the 6-digit code.');
    if (step === 2 && needTerms && !terms) return setErr('Tick the box to agree to the AGENTX terms');
    if (step === 3 && !rAgree) return setErr('Tick the box to say you have read the rules');
    setBusy(true);
    try {
      if (step === 1) {
        await send();
        setOtp('');
        setStep(2);
      } else if (step === 2) {
        const d = await api('/student/verify', { method: 'POST', body: { ...body(), otp, keep: keepNow, terms } });
        if (d.left) {
          saveStudent({ ...d.me, keep: keepNow, left: true });
          nav('/hostels/student', { replace: true });
        } else if (d.rules) {
          setRules(d.rules);
          setFirst(d.first);
          setMe(d.me);
          setStep(3);
          document.querySelector('.hs-scroll')?.scrollTo(0, 0);
        } else finish(d.me, d.first);
      } else {
        await api('/student/rules', { method: 'POST', body: { agree: true } });
        finish(me || savedStudent(), first);
      }
    } catch (e) {
      if (step === 2) setOtp('');
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };
  // Back (the arrow or the phone's) goes one step back: rules → code → phone number; what was typed stays.
  // The code was used up on the way to the rules, so going back there asks for a new one (Resend).
  const toCode = () => (setErr(''), setOtp(''), setRAgree(false), setStep(2));
  useBack(() => (setErr(''), setStep(1)), step === 2 && !cont);
  useBack(toCode, step === 3);
  const back = () => {
    setErr('');
    if (step === 3) return toCode();
    if (step === 2 && !cont) return setStep(1);
    nav('/hostels', { replace: true });
  };
  const swap = () => {
    setMode(signin ? 'join' : 'signin');
    setErr('');
  };

  // steps for the header bar on tablets and PCs (Log in here and Continue as have two)
  const total = signin || cont ? 2 : 3;

  return (
    // hs-join: AGENTX teal while signing in; the hostel's own colour shows on the dashboard
    <div className="hs-root hs-join">
      <div className="hs-page pg-glow">
        {/* top bar; on tablets and PCs the page's teal header bar with the logo, step count and progress */}
        <div className="hs-bar">
          <button className="hs-back" onClick={back} aria-label="Back">
            <Icon name="back" />
          </button>
          <span className="hs-jn-logo">
            <Logo />
          </span>
          <b>{signin ? 'Student sign in' : 'Join your hostel'}</b>
          <small className="hs-jn-step">
            Step {Math.min(step, total)} of {total}
          </small>
          {/* one part per step: done and current steps filled, the rest a faint track */}
          <span className="hs-jn-bar">
            {Array.from({ length: total }, (_, i) => (
              <i key={i} className={i < Math.min(step, total) ? 'on' : ''} />
            ))}
          </span>
        </div>
        <div className="hs-scroll hs-flow-wrap">
          <div className="hs-in hs-narrow hs-flow">
            <span className="hs-hero">
              <Icon name="school" />
            </span>

            {/* step 1: the hostel code (joining) and the phone number */}
            {step === 1 && (
              <>
                {!signin ? (
                  <>
                    <h2 className="hs-h2 hs-jn-mid">Enter your hostel's code</h2>
                    <p className="hs-lead hs-jn-mid">Find it on the QR poster or in the SMS from your manager.</p>
                    <label className="hs-f">
                      <span className="lbl">Hostel code</span>
                      <input
                        className="in"
                        value={code}
                        onChange={(e) => setCode(e.target.value.replace(/[^A-Za-z0-9-]/g, '').slice(0, 16))}
                        placeholder="e.g. UNITY-KNUST"
                        autoCapitalize="off"
                        style={{ letterSpacing: 1 }}
                        autoFocus
                      />
                    </label>
                  </>
                ) : (
                  <>
                    <h2 className="hs-h2">Sign in with your number</h2>
                    <p className="hs-lead">Type the phone number on your hostel's list. If it has an account, we'll send it a 6-digit code.</p>
                  </>
                )}
                <label className="hs-f">
                  <span className="lbl">Your phone number</span>
                  <input
                    className="in"
                    type="tel"
                    inputMode="tel"
                    value={phone}
                    onChange={(e) => setPhone(typePhone(e.target.value))}
                    onKeyDown={(e) => e.key === 'Enter' && next()}
                    placeholder="024 000 1111"
                    autoFocus={signin}
                  />
                </label>
              </>
            )}

            {/* step 2: the code, then "Keep me signed in" (not for Continue as) and the terms the first time */}
            {step === 2 && (
              <>
                <h2 className="hs-h2 hs-jn-mid">Enter the code we sent</h2>
                <CodeField
                  phone={phone}
                  value={otp}
                  onChange={(v) => (setOtp(v), setErr(''))}
                  onResend={() => send().catch((e) => setErr(e.message))}
                  devCode={devCode}
                />
                {!cont && (
                  <button className={'hs-agree hs-keep' + (keep ? ' on' : '')} onClick={() => setKeep(!keep)} role="checkbox" aria-checked={keep}>
                    <span className="hs-tick">
                      <Icon name="check" size={14} />
                    </span>
                    <span className="hs-keep-t">
                      Keep me signed in on this phone
                      <small>Leave it off on a shared phone.</small>
                    </span>
                  </button>
                )}
                {needTerms && (
                  <>
                    <button className={'hs-agree' + (terms ? ' on' : '')} onClick={() => (setTerms(!terms), setErr(''))} role="checkbox" aria-checked={terms}>
                      <span className="hs-tick">
                        <Icon name="check" size={14} />
                      </span>
                      I agree to the AGENTX Terms of use and Privacy policy
                    </button>
                    <span className="lg-links">
                      Read the{' '}
                      <button className="lgd-link" onClick={() => setLegal('terms')}>
                        student terms
                      </button>{' '}
                      and{' '}
                      <button className="lgd-link" onClick={() => setLegal('privacy')}>
                        privacy policy
                      </button>
                    </span>
                  </>
                )}
                {/* already agreed once: a reminder with the links, nothing to tick */}
                {!needTerms && (
                  <small className="hs-jn-terms">
                    By continuing you agree to the{' '}
                    <button className="lgd-link" onClick={() => setLegal('terms')}>
                      Terms
                    </button>{' '}
                    and{' '}
                    <button className="lgd-link" onClick={() => setLegal('privacy')}>
                      Privacy
                    </button>
                  </small>
                )}
              </>
            )}

            {/* step 3 (Join here only): the house rules; the student is added once they accept */}
            {step === 3 && (
              <>
                <span className="hs-rstep">
                  <Icon name="shield" size={14} />
                  Last step
                </span>
                <h2 className="hs-h2">Read {hostel || 'your hostel'}’s house rules</h2>
                <ol className="hs-ol hs-gate-ol hs-jn-rules">
                  {rules.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ol>
                <button className={'hs-agree' + (rAgree ? ' on' : '')} onClick={() => (setRAgree(!rAgree), setErr(''))} role="checkbox" aria-checked={rAgree}>
                  <span className="hs-tick">
                    <Icon name="check" size={14} />
                  </span>
                  I have read the rules and I will follow them
                </button>
              </>
            )}

            {err && <span className="err">{err}</span>}
            <button className="btn block hs-btn" onClick={next} disabled={busy}>
              {step === 3 ? 'Accept and join my hostel' : step === 2 ? 'Open my hostel' : 'Send code'}
            </button>
            {step === 1 && (
              <button className="hs-swl" onClick={swap}>
                {signin ? "First time here? Join with your hostel's code" : 'Already joined? Sign in with your number'}
              </button>
            )}
          </div>
        </div>
      </div>
      {legal && <LegalBox start={legal} who="student" onClose={() => setLegal('')} />}
    </div>
  );
}

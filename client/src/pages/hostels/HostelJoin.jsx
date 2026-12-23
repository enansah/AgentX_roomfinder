import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import Icon from '../../components/Icon.jsx';
import Logo from '../../components/Logo.jsx';
import CodeField from '../../components/CodeField.jsx';
import CodeBoxes from '../../components/CodeBoxes.jsx';
import PhoneField from '../../components/PhoneField.jsx';
import GoogleBtn from '../../components/GoogleBtn.jsx';
import LegalBox from '../../components/LegalBox.jsx';
import { api } from '../../lib/api.js';
import { askKeep, keepStart, saveKeep } from '../../lib/keep.js';
import { useToast } from '../../lib/toast.jsx';
import { anyPhoneOk, loginOk, showPhone } from '../../lib/phone.js';
import { savedStudent, saveStudent } from '../../lib/hostels.js';
import './hostels.css';
import { useBack } from '../../lib/back.js';

// Student join and sign-in.
// Join here: hostel code + phone → 6-digit code, the AGENTX terms and "Keep me signed in" → other ways to sign in (Google or an
// email, optional) → the house rules → the dashboard.
// Log in here: "Keep me signed in", then Google, or a number or email → code → the dashboard. Continue as: the code only.
// Neither shows the rules. A student with an email gets the code there first, with "Try a different way" to their number.
export default function HostelJoin() {
  const nav = useNavigate();
  const say = useToast();
  const st = useLocation().state || {};
  const [mode, setMode] = useState(st.mode === 'signin' ? 'signin' : 'join');
  const [step, setStep] = useState(st.step || 1);
  const cont = !!st.cont; // Continue as: the code was sent from the welcome page
  const [code, setCode] = useState('');
  const [phone, setPhone] = useState(st.phone ? showPhone(st.phone) : ''); // a number (joining) or a number or email (signing in)
  const [sent, setSent] = useState(st.sent || { to: '', via: '', other: null }); // where the code went, how, and the other way
  const [via, setVia] = useState(st.sent?.way || ''); // 'email' or 'phone': where the code went
  const [otp, setOtp] = useState('');
  const [devCode, setDevCode] = useState(st.devCode || '');
  const [keep, setKeep] = useState(keepStart);
  const [ask] = useState(askKeep); // not asked again once they kept it ticked
  const [terms, setTerms] = useState(false);
  const [needTerms, setNeedTerms] = useState(!!st.terms);
  const [rules, setRules] = useState(st.rules || []);
  const [hostel, setHostel] = useState(st.hostel || '');
  const [rAgree, setRAgree] = useState(false);
  const [first, setFirst] = useState(!!st.first);
  const [me, setMe] = useState(st.me || null);
  const [skipLink, setSkipLink] = useState(false); // they already have an email or Google: no "Other ways to sign in" step
  const [email, setEmail] = useState(''); // step 3: an email to add, its code and where it went
  const [eSent, setESent] = useState('');
  const [eCode, setECode] = useState('');
  const [eDev, setEDev] = useState('');
  const [legal, setLegal] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const signin = mode === 'signin';
  const body = () => ({ mode, code, phone, via: via || undefined });
  // a kept student stays kept when they come back with Continue as
  const was = savedStudent();
  const keepNow = cont ? !!was?.keep && !was.until : keep;
  // remembered on this phone while they are signed in: with no end date, or for the 12 hours when the box is not ticked
  const kept = () => ({ keep: true, until: keepNow ? 0 : Date.now() + 12 * 36e5 });
  // "Keep me signed in": on the code step when joining, on the first step for Log in here
  const keepBox = ask && (
    <button className={'hs-agree hs-keep' + (keep ? ' on' : '')} onClick={() => setKeep(!keep)} role="checkbox" aria-checked={keep}>
      <span className="hs-tick">
        <Icon name="check" size={14} />
      </span>
      <span className="hs-keep-t">
        Keep me signed in on this phone
        <small>Untick it on a shared phone. You are then signed out after 12 hours.</small>
      </span>
    </button>
  );

  // send the 6-digit code (also "Send a new code"; pick 'phone' or 'email' for "Try a different way")
  const send = async (pick = via) => {
    const d = await api('/student/code', { method: 'POST', body: { ...body(), via: pick || undefined } });
    setDevCode(d.devCode || '');
    setNeedTerms(!!d.terms);
    setHostel(d.hostel);
    setSent({ to: d.to, via: d.via, other: d.other || null });
    setVia(d.way || '');
  };
  // signed in (code or Google): a student who left sees their last semester; joining shows the other ways and the rules next
  const after = (d) => {
    if (!cont) saveKeep(keep); // Continue as doesn't ask
    if (d.left) {
      saveStudent({ ...d.me, ...kept(), left: true });
      nav('/hostels/student', { replace: true });
    } else if (d.rules) {
      setRules(d.rules);
      setFirst(d.first);
      setMe(d.me);
      setSkipLink(!!d.linked);
      setStep(d.linked ? 4 : 3);
      document.querySelector('.hs-scroll')?.scrollTo(0, 0);
    } else finish(d.me, d.first);
  };
  // run one request with the button busy; errors show under the form
  const run = async (fn) => {
    setErr('');
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };
  // Log in here with Google: the student linked it before (kept signed in when they ticked the box)
  const google = (credential) => run(async () => after(await api('/student/google', { method: 'POST', body: { credential, keep } })));
  // step 3: link Google, then the rules
  const linkGoogle = (credential) =>
    run(async () => {
      await api('/student/me/google', { method: 'POST', body: { credential } });
      say('Google linked. You can sign in with it next time.');
      setStep(4);
    });
  // into the dashboard, remembered on this phone
  const finish = (m, isFirst) => {
    saveStudent({ ...m, ...kept(), left: false });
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
    if (step === 1 && signin && !loginOk(phone)) return setErr('Enter your phone number or email.');
    if (step === 1 && !signin && !anyPhoneOk(phone)) return setErr('Enter your phone number. A Ghana number has 10 digits starting with 0.');
    if (step === 2 && otp.length !== 6) return setErr('Enter the 6-digit code.');
    if (step === 2 && needTerms && !terms) return setErr('Tick the box to agree to the AGENTX terms');
    if (step === 3 && eSent && eCode.length !== 6) return setErr('Enter the 6-digit code.');
    if (step === 4 && !rAgree) return setErr('Tick the box to say you have read the rules');
    setBusy(true);
    try {
      if (step === 1) {
        await send();
        setOtp('');
        setStep(2);
      } else if (step === 2) {
        after(await api('/student/verify', { method: 'POST', body: { ...body(), otp, keep: keepNow, terms } }));
      } else if (step === 3) {
        // an email typed: send its code, then check it; nothing typed: skip to the rules
        if (!email.trim()) setStep(4);
        else if (!eSent) {
          const d = await api('/student/me/email/code', { method: 'POST', body: { email } });
          setEDev(d.devCode || '');
          setESent(d.to);
          setECode('');
        } else {
          await api('/student/me/email', { method: 'POST', body: { email, code: eCode } });
          say('Email added. You can sign in with it next time.');
          setStep(4);
        }
      } else {
        await api('/student/rules', { method: 'POST', body: { agree: true } });
        finish(me || savedStudent(), first);
      }
    } catch (e) {
      if (step === 2) setOtp('');
      if (step === 3) setECode('');
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };
  // Back (the arrow or the phone's) goes one step back: rules → other ways → code → phone number; what was typed stays.
  // The code was used up on the way, so going back there asks for a new one (Resend).
  const toCode = () => (setErr(''), setOtp(''), setRAgree(false), setStep(2));
  const toLink = () => (setErr(''), setRAgree(false), setStep(3));
  useBack(() => (setErr(''), setStep(1)), step === 2 && !cont);
  useBack(toCode, step === 3);
  useBack(skipLink ? toCode : toLink, step === 4);
  const back = () => {
    setErr('');
    if (step === 4) return skipLink ? toCode() : toLink();
    if (step === 3) return toCode();
    if (step === 2 && !cont) return setStep(1);
    nav('/hostels', { replace: true });
  };
  const swap = () => {
    setMode(signin ? 'join' : 'signin');
    setErr('');
  };

  // steps for the header bar on tablets and PCs (Log in here and Continue as have two; joining has four, or three
  // when they already added an email or Google)
  const total = signin || cont ? 2 : skipLink ? 3 : 4;
  const shown = Math.min(skipLink && step === 4 ? 3 : step, total);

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
            Step {shown} of {total}
          </small>
          {/* one part per step: done and current steps filled, the rest a faint track */}
          <span className="hs-jn-bar">
            {Array.from({ length: total }, (_, i) => (
              <i key={i} className={i < shown ? 'on' : ''} />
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
                    <h2 className="hs-h2 hs-jn-mid">Sign in to your hostel</h2>
                    {/* Google first, for a student who linked it */}
                    <GoogleBtn onToken={google} busy={busy} or="after" />
                  </>
                )}
                <PhoneField
                  className="hs-f"
                  labelClass="lbl"
                  label={signin ? 'Your phone number or email' : 'Your phone number'}
                  value={phone}
                  onChange={(v) => (setPhone(v), setErr(''))}
                  onKeyDown={(e) => e.key === 'Enter' && next()}
                  placeholder="024 000 1111"
                  hint=""
                  world
                  email={signin}
                />
                {/* Log in here: asked on this step, so it also covers Continue with Google (which skips the code) */}
                {signin && !cont && keepBox}
              </>
            )}

            {/* step 2: the code, then "Keep me signed in" (joining only) and the terms the first time */}
            {step === 2 && (
              <>
                <h2 className="hs-h2 hs-jn-mid">Enter the code we sent</h2>
                <CodeField
                  phone={sent.to || phone}
                  via={sent.via}
                  value={otp}
                  onChange={(v) => (setOtp(v), setErr(''))}
                  onResend={() => send().catch((e) => setErr(e.message))}
                  onOther={sent.other ? () => (setOtp(''), setErr(''), send(sent.other).catch((e) => setErr(e.message))) : null}
                  devCode={devCode}
                />
                {!cont && !signin && keepBox}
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

            {/* step 3 (Join here only, optional): link Google or add an email to sign in with later */}
            {step === 3 && (
              <>
                <h2 className="hs-h2 hs-jn-mid">Other ways to sign in</h2>
                <p className="hs-lead hs-jn-mid">Optional. Use them to sign in if you change your number or are away from Ghana.</p>
                {!eSent && <GoogleBtn onToken={linkGoogle} busy={busy} or="after" waitText="Linking your Google account" />}
                {!eSent ? (
                  <label className="hs-f">
                    <span className="lbl">Your email</span>
                    <input
                      className="in"
                      type="email"
                      inputMode="email"
                      value={email}
                      onChange={(e) => (setEmail(e.target.value.trim()), setErr(''))}
                      onKeyDown={(e) => e.key === 'Enter' && next()}
                      placeholder="you@example.com"
                      autoComplete="email"
                    />
                    <small className="hs-ed-hint">We send a code to check it is yours.</small>
                  </label>
                ) : (
                  <div className="hs-f">
                    <span className="lbl">6-digit code emailed to {eSent}</span>
                    <CodeBoxes value={eCode} onChange={(c) => (setECode(c), setErr(''))} onKeyDown={(e) => e.key === 'Enter' && next()} />
                    {eDev && <small className="hs-ed-hint">Test code: {eDev} (no real email while developing).</small>}
                    <button type="button" className="link-btn" onClick={() => (setESent(''), setECode(''), setErr(''))}>
                      Use another email
                    </button>
                  </div>
                )}
              </>
            )}

            {/* step 4 (Join here only): the house rules; the student is added once they accept */}
            {step === 4 && (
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
              {step === 4
                ? 'Accept and join my hostel'
                : step === 3
                  ? eSent
                    ? 'Confirm my email'
                    : email.trim()
                      ? 'Send code to my email'
                      : 'Skip for now'
                  : step === 2
                    ? 'Open my hostel'
                    : 'Send code'}
            </button>
            {step === 1 && (
              <button className="hs-swl" onClick={swap}>
                {signin ? "First time here? Join with your hostel's code" : 'Already joined? Sign in here'}
              </button>
            )}
          </div>
        </div>
      </div>
      {legal && <LegalBox start={legal} who="student" onClose={() => setLegal('')} />}
    </div>
  );
}

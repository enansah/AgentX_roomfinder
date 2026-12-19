import { useEffect, useState } from 'react';
import Icon from '../../components/Icon.jsx';
import PwInput from './PwInput.jsx';
import Logo from '../../components/Logo.jsx';
import Arcs from '../../components/Arcs.jsx';
import LegalBox from '../../components/LegalBox.jsx';
import CodeBoxes from '../../components/CodeBoxes.jsx';
import { useIconPop } from '../../lib/iconPop.js';
import { api } from '../../lib/api.js';
import { useToast } from '../../lib/toast.jsx';
import { typePhone } from '../../lib/phone.js';
import { staffPath } from '../../lib/site.js';

const ROLES = [
  ['support', 'Staff', 'user'],
  ['manager', 'Manager', 'shield'],
];
const STEPS = {
  in: ['Step 1 of 2 · staff email and password', 'Step 2 of 2 · the code sent to your phone'],
  reset: ['Step 1 of 3 · your staff email', 'Step 2 of 3 · the code sent to your phone', 'Step 3 of 3 · a new password'],
  up: ['Step 1 of 3 · your invite', 'Step 2 of 3 · your details', 'Step 3 of 3 · check your phone'],
};
const NEXT = { in: ['Next', 'Sign in'], reset: ['Send code', 'Check code', 'Save new password'], up: ['Check invite', 'Send code', 'Create account'] };
const TITLE = { in: 'Staff sign in', reset: 'Reset your password', up: 'Set up your staff account' };
const SWITCH = { in: ['Got an invite?', 'Set up your staff account'], reset: ['Remembered it?', 'Back to sign in'], up: ['Already set up?', 'Sign in'] };

// invite codes look like AGX-7K2Q
const typeInvite = (v) => {
  const c = v.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const body = (c.startsWith('AGX') ? c.slice(3) : c).slice(0, 4);
  return c.length > 3 || v.includes('-') ? 'AGX-' + body : c;
};
// 0 to 4: long enough, a capital, a number, a symbol
const pwScore = (pw) => [/.{8,}/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(pw || '')).length;

// six code boxes over one hidden input
export function OtpBoxes({ value, onChange, devCode, onResend }) {
  const [wait, setWait] = useState(30);
  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);
  return (
    <>
      <CodeBoxes value={value} onChange={onChange} />
      {devCode && <small className="dev-note">Development: no SMS is sent yet. Your code is {devCode}.</small>}
      <button type="button" className="sx-forgot sx-resend" onClick={() => (setWait(30), onResend())} disabled={wait > 0}>
        {wait > 0 ? `Send a new code in ${wait}s` : 'Send a new code'}
      </button>
    </>
  );
}

// the four-bar password meter and its hint
function PwMeter({ pw }) {
  const s = pwScore(pw);
  return (
    <div className="sx-meter">
      <div>
        {[1, 2, 3, 4].map((i) => (
          <i key={i} className={i <= s ? (s < 2 ? 'weak' : s < 4 ? 'ok' : 'strong') : ''} />
        ))}
      </div>
      <span className="hint">
        {!pw
          ? 'Use 8 or more characters with a capital letter, a number and a symbol.'
          : s < 2
            ? 'Weak password'
            : s < 4
              ? 'Okay. Add a capital, a number or a symbol.'
              : 'Strong password'}
      </span>
    </div>
  );
}

// Staff site front: sign in (email, password, phone code), forgot password, and setting up an account from an invite
export default function StaffSignIn({ onIn, wait }) {
  const say = useToast();
  const linkToken = new URLSearchParams(window.location.search).get('reset') || '';
  const [mode, setMode] = useState(linkToken ? 'reset' : 'in');
  const [step, setStep] = useState(linkToken ? 2 : 0);
  const popRef = useIconPop(mode + step, true); // each step's pieces come in one after another and their icons bounce
  const heroRef = useIconPop('hero', true); // on opening, the words on the left come in and the shield bounces
  const [token, setToken] = useState(linkToken);
  const [role, setRole] = useState('support');
  const [f, setF] = useState({ email: '', pw: '', pw2: '', code: '', invite: '', name: '', phone: '' });
  const [joinRole, setJoinRole] = useState('support');
  const [end, setEnd] = useState('');
  const [devCode, setDevCode] = useState('');
  const [err, setErr] = useState('');
  // signed out after an hour with nothing done (StaffSite): say so once
  const [idle] = useState(() => {
    const was = sessionStorage.getItem('agx-staff-idle') === '1';
    sessionStorage.removeItem('agx-staff-idle');
    return was;
  });
  const [busy, setBusy] = useState(false);
  const [legal, setLegal] = useState(''); // the staff terms or privacy pop-up
  const set = (k) => (e) => setF({ ...f, [k]: k === 'phone' ? typePhone(e.target.value) : k === 'invite' ? typeInvite(e.target.value) : e.target.value });

  // the manager's reset link opens straight on "a new password"; drop it from the address
  useEffect(() => {
    if (linkToken) window.history.replaceState(null, '', staffPath('home'));
  }, [linkToken]);

  // change between sign in, reset and set up
  const goMode = (m) => {
    setMode(m);
    setStep(0);
    setErr('');
    setDevCode('');
    setToken('');
    setF({ ...f, pw: '', pw2: '', code: '', invite: '', name: '', phone: '' });
  };

  // send (or resend) the phone code for the current flow
  const sendCode = async () => {
    const d =
      mode === 'in'
        ? await api('/staff/sign-in', { method: 'POST', body: { email: f.email, pw: f.pw, role } })
        : mode === 'reset'
          ? await api('/staff/reset/code', { method: 'POST', body: { email: f.email } })
          : await api('/staff/join/code', { method: 'POST', body: { code: f.invite, email: f.email, name: f.name, phone: f.phone, pw: f.pw, pw2: f.pw2 } });
    setDevCode(d.devCode || '');
    if (d.phoneEnd) setEnd(d.phoneEnd);
  };

  const next = async () => {
    setErr('');
    setBusy(true);
    try {
      if (mode === 'in') {
        if (step === 0) {
          await sendCode();
          setF({ ...f, code: '' });
          return setStep(1);
        }
        const d = await api('/staff/sign-in/verify', { method: 'POST', body: { email: f.email, pw: f.pw, role, code: f.code } });
        say(d.me.role === 'manager' ? 'Signed in as a manager.' : 'Signed in to the staff site.');
        return onIn(d.me);
      }
      if (mode === 'reset') {
        if (step === 0) {
          await sendCode();
          setF({ ...f, code: '' });
          return setStep(1);
        }
        if (step === 1) {
          const d = await api('/staff/reset/check', { method: 'POST', body: { email: f.email, code: f.code } });
          setToken(d.token);
          setF({ ...f, pw: '', pw2: '' });
          return setStep(2);
        }
        await api('/staff/reset/save', { method: 'POST', body: { token, pw: f.pw, pw2: f.pw2 } });
        say('Password changed. Sign in with your new password.');
        return goMode('in');
      }
      // setting up from an invite
      if (step === 0) {
        const d = await api('/staff/join/check', { method: 'POST', body: { code: f.invite, email: f.email } });
        setJoinRole(d.role);
        setF({ ...f, name: f.name || d.name });
        return setStep(1);
      }
      if (step === 1) {
        await sendCode();
        setF({ ...f, code: '' });
        return setStep(2);
      }
      const d = await api('/staff/join', {
        method: 'POST',
        body: { code: f.invite, email: f.email, name: f.name, phone: f.phone, pw: f.pw, pw2: f.pw2, smsCode: f.code },
      });
      say('Welcome to the team, ' + d.me.name.split(' ')[0] + '.');
      onIn(d.me);
    } catch (e) {
      // a wrong code empties the boxes for another try
      if (/code/i.test(e.message) && ((mode === 'in' && step === 1) || (mode === 'reset' && step === 1) || (mode === 'up' && step === 2)))
        setF({ ...f, code: '' });
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  const codeStep = (mode === 'in' && step === 1) || (mode === 'reset' && step === 1) || (mode === 'up' && step === 2);
  const enter = (e) => e.key === 'Enter' && next();
  const dots = mode === 'in' ? 2 : 3;

  return (
    <div className="sx-out">
      <Arcs />
      <div className="sx-hero" ref={heroRef}>
        <Arcs />
        <div className="sx-brand">
          <span className="sx-shield">
            <Icon name="shield" />
          </span>
          <b>
            <Logo />
            <span>Staff</span>
          </b>
        </div>
        <b className="sx-big">
          Keep <span>AGENTX</span> safe and honest.
        </b>
        <span className="sx-lead">The team site for checking reports and helping people.</span>
      </div>

      <div className="card sx-card" ref={popRef}>
        <div>
          <b className="sx-ct">{TITLE[mode]}</b>
          <div className="sx-cs">{STEPS[mode][step]}</div>
        </div>
        <div className="sx-dots">
          {Array.from({ length: dots }, (_, i) => (
            <i key={i} className={'sx-step' + (i <= step ? ' on' : '')} />
          ))}
        </div>

        {/* sign in: role, email and password */}
        {mode === 'in' && step === 0 && (
          <>
            <div className="sx-f">
              <span className="lbl">Sign in as</span>
              <div className="segs">
                {ROLES.map(([v, label, ic]) => (
                  <button key={v} className={'seg' + (role === v ? ' on' : '')} onClick={() => setRole(v)}>
                    <Icon name={ic} size={16} />
                    {label}
                  </button>
                ))}
              </div>
              {role === 'support' && <span className="hint">Check reports and help people in live chat.</span>}
            </div>
            <label className="sx-f">
              <span className="lbl">Staff email</span>
              <input
                className="in"
                type="email"
                value={f.email}
                onChange={set('email')}
                onKeyDown={enter}
                placeholder={role === 'manager' ? 'kwesi@myagentxrent.com' : 'akosua@myagentxrent.com'}
                autoComplete="username"
              />
            </label>
            <label className="sx-f">
              <span className="lbl">Password</span>
              <PwInput value={f.pw} onChange={set('pw')} onKeyDown={enter} placeholder="••••••••" autoComplete="current-password" />
            </label>
            <button className="sx-forgot" onClick={() => goMode('reset')}>
              Forgot password?
            </button>
          </>
        )}

        {/* forgot password: the staff email */}
        {mode === 'reset' && step === 0 && (
          <>
            <label className="sx-f">
              <span className="lbl">Staff email</span>
              <input
                className="in"
                type="email"
                value={f.email}
                onChange={set('email')}
                onKeyDown={enter}
                placeholder="akosua@myagentxrent.com"
                autoComplete="username"
              />
              <span className="hint">We send a 6-digit code to the phone on your staff account.</span>
            </label>
            <div className="sx-lost">
              <b>Lost your phone too?</b>
              <span>
                Ask your manager to reset your password from the Team page. If you are the manager, contact the AGENTX owner. They check your ID first.
              </span>
            </div>
          </>
        )}

        {/* the phone code (sign in, reset and set up) */}
        {codeStep && (
          <>
            <span className="sx-sent">
              {mode === 'up' ? (
                <>
                  Enter the 6-digit code sent to <b>{f.phone}</b>.
                </>
              ) : (
                <>
                  Enter the 6-digit code sent to the staff phone ending <b>••{end}</b>.
                </>
              )}
            </span>
            <OtpBoxes value={f.code} onChange={(code) => setF({ ...f, code })} devCode={devCode} onResend={() => sendCode().catch((e) => setErr(e.message))} />
          </>
        )}

        {/* set up and sign in: the staff terms, in a pop-up so the form stays filled */}
        {((mode === 'up' && step === 2) || (mode === 'in' && step === 0)) && (
          <span className="sx-terms">
            {mode === 'up' ? 'By creating your account you agree to the ' : 'By signing in you agree to the '}
            <button type="button" className="agree-link" onClick={() => setLegal('terms')}>
              staff terms
            </button>{' '}
            and{' '}
            <button type="button" className="agree-link" onClick={() => setLegal('privacy')}>
              privacy policy
            </button>
            .
          </span>
        )}

        {/* reset: the new password */}
        {mode === 'reset' && step === 2 && (
          <>
            <label className="sx-f">
              <span className="lbl">New password</span>
              <PwInput value={f.pw} onChange={set('pw')} placeholder="At least 8 characters" autoComplete="new-password" autoFocus />
            </label>
            <PwMeter pw={f.pw} />
            <label className="sx-f">
              <span className="lbl">Type the new password again</span>
              <PwInput value={f.pw2} onChange={set('pw2')} onKeyDown={enter} placeholder="••••••••" autoComplete="new-password" />
              <span className="hint">You will be signed out on every other device.</span>
            </label>
          </>
        )}

        {/* set up: the invite */}
        {mode === 'up' && step === 0 && (
          <>
            <div className="sx-warn">
              <Icon name="shield" size={18} />
              <span>Staff accounts are invite only. A manager sends you an invite code by email. Nobody can join without one.</span>
            </div>
            <label className="sx-f">
              <span className="lbl">Invite code</span>
              <input className="in sx-code" value={f.invite} onChange={set('invite')} onKeyDown={enter} placeholder="AGX-7K2Q" autoCapitalize="characters" />
            </label>
            <label className="sx-f">
              <span className="lbl">Work email</span>
              <input
                className="in"
                type="email"
                value={f.email}
                onChange={set('email')}
                onKeyDown={enter}
                placeholder="name@myagentxrent.com"
                autoComplete="email"
              />
              <span className="hint">Must be the email the invite was sent to.</span>
            </label>
          </>
        )}

        {/* set up: their details */}
        {mode === 'up' && step === 1 && (
          <>
            <div className="sx-ok">
              <Icon name="check" size={18} />
              <span>
                Invite accepted. You are joining as <b>{joinRole === 'manager' ? 'Manager' : 'Support team'}</b>.
              </span>
            </div>
            <label className="sx-f">
              <span className="lbl">Full name</span>
              <input className="in" value={f.name} onChange={set('name')} placeholder="Akosua Boateng" autoComplete="name" />
            </label>
            <label className="sx-f">
              <span className="lbl">Phone number</span>
              <input className="in" type="tel" inputMode="tel" value={f.phone} onChange={set('phone')} placeholder="024 123 4567" autoComplete="tel" />
              <span className="hint">Sign-in codes are sent here.</span>
            </label>
            <label className="sx-f">
              <span className="lbl">Create a password</span>
              <PwInput value={f.pw} onChange={set('pw')} placeholder="At least 8 characters" autoComplete="new-password" />
            </label>
            <PwMeter pw={f.pw} />
            <label className="sx-f">
              <span className="lbl">Type the password again</span>
              <PwInput value={f.pw2} onChange={set('pw2')} onKeyDown={enter} placeholder="••••••••" autoComplete="new-password" />
            </label>
          </>
        )}

        {idle && !err && step === 0 && (
          <span className="sx-idle" role="status">
            You were signed out after an hour of no activity.
          </span>
        )}
        {err && <span className="err">{err}</span>}

        <div className="sx-btns">
          {step > 0 && !(mode === 'reset' && step === 2) && (
            <button className="btn ghost" onClick={() => (setStep(step - 1), setErr(''))}>
              Back
            </button>
          )}
          <button className="btn pri grow" onClick={next} disabled={busy || wait}>
            {busy || wait ? 'Please wait…' : NEXT[mode][step]}
            {!busy && <Icon name="next" size={18} />}
          </button>
        </div>
        <div className="sx-switch">
          {SWITCH[mode][0]} <button onClick={() => goMode(mode === 'in' ? 'up' : 'in')}>{SWITCH[mode][1]}</button>
        </div>
      </div>
      {legal && <LegalBox start={legal} who="staff" onClose={() => setLegal('')} />}
    </div>
  );
}

import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import Icon from '../../components/Icon.jsx';
import Sheet from '../../components/Sheet.jsx';
import HelpChat from '../../components/HelpChat.jsx';
import SignOutAsk from '../../components/SignOutAsk.jsx';
import PhoneAlerts from '../../components/PhoneAlerts.jsx';
import PhoneField from '../../components/PhoneField.jsx';
import CodeField from '../../components/CodeField.jsx';
import GoogleBtn from '../../components/GoogleBtn.jsx';
import LegalBox from '../../components/LegalBox.jsx';
import AppearanceCard from '../../components/AppearanceCard.jsx';
import { AboutMeReviews } from '../../components/Reviews.jsx';
import { api } from '../../lib/api.js';
import { useAuth, hasRole } from '../../lib/auth.jsx';
import { savedIds } from '../../lib/find.js';
import { useToast } from '../../lib/toast.jsx';
import { uploadFile } from '../../lib/upload.js';
import { showPhone } from '../../lib/phone.js';
import { usePayoutCode } from '../../lib/usePayoutCode.js';
import { networkFor, payoutLine } from '../../lib/payout.js';
import PayoutFields, { PayoutCode, payoutBody, payoutStart } from '../../components/PayoutFields.jsx';
import { toHostels } from '../../lib/sides.js';
import { useLiveOpen } from '../../lib/liveHours.js';

const initialsOf = (name) =>
  String(name || '')
    .split(' ')
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

const TITLES = {
  profile: 'Edit profile',
  phone: 'Phone number',
  email: 'Email',
  payout: 'Where rent is paid to',
  notifs: 'Notifications',
  reports: 'My reports',
  terms: 'Terms & privacy',
  delete: 'Delete account',
};

// Account (landlords and tenants): profile, identity, settings and sign out
export default function Account() {
  const { user, setUser, signOut } = useAuth();
  const nav = useNavigate();
  const say = useToast();
  const [data, setData] = useState(null);
  const [loadErr, setLoadErr] = useState('');
  const [sheet, setSheet] = useState('');
  const liveOn = useLiveOpen();
  const [legal, setLegal] = useState('');
  const [askOut, setAskOut] = useState(false);
  const [push, setPush] = useState(null);
  const pushTimer = useRef(null);

  // load the account once
  const loc = useLocation();
  useEffect(() => {
    api('/account')
      .then(setData)
      .catch((e) => setLoadErr(e.message));
    // the plan page's Change button opens "Where rent is paid to" straight away
    if (loc.state?.sheet === 'payout') setSheet('payout');
    // a "New review" alert opens the reviews
    if (new URLSearchParams(loc.search).get('reviews')) setSheet('reviews');
  }, []);
  useEffect(() => () => clearTimeout(pushTimer.current), []);

  // after any save: keep the page and the signed-in user in step
  const saved = (d, msg) => {
    setData(d);
    setUser({ ...user, ...d.user });
    setSheet('');
    if (msg) say(msg);
  };

  const out = async (all) => {
    await signOut(all);
    nav('/sign-in', { replace: true });
  };

  // pretend alert at the top of the screen, so the landlord sees how one looks
  const testAlert = () => {
    clearTimeout(pushTimer.current);
    setPush({ t: 'Rent received', b: 'A tenant paid GH₵700 by MoMo. Their receipt was sent to them.' });
    pushTimer.current = setTimeout(() => setPush(null), 6000);
  };

  if (loadErr)
    return (
      <div className="page-in">
        <div className="empty">
          <b>Could not load your account</b>
          {loadErr}
        </div>
      </div>
    );
  if (!data) return <div className="page-in muted">Loading your account…</div>;

  const u = data.user;
  const idSt = data.id?.status || 'none'; // the Ghana Card check: none, pending, approved or rejected
  // tenants only: no rooms or payout; their pages sit outside /landlord
  const isLandlord = hasRole(u, 'landlord');
  const acctPath = isLandlord ? '/landlord/account' : '/account';
  const helpPath = isLandlord ? '/landlord/help' : '/help';
  const roleText = u.role === 'both' ? 'Tenant & landlord' : isLandlord ? 'Landlord' : 'Tenant';
  const notifText = [data.notifs.rent && 'Payment notices', data.notifs.rooms && 'New rooms'].filter(Boolean).join(', ') || 'Off';

  return (
    <div className="page-in acc">
      <h1 className="acc-h1">
        <span className="acc-h1ic">
          <Icon name="user" />
        </span>
        Account
      </h1>

      <div className="acc-two">
        {/* left column: who you are and your identity */}
        <div className="acc-col">
          <div className="card acc-me">
            <span className="acc-av">{u.photo_url ? <img src={u.photo_url} alt="" /> : initialsOf(u.name)}</span>
            <div className="acc-me-t">
              <b>{u.name}</b>
              <small>
                {u.phone ? showPhone(u.phone) : u.email} · {roleText}
              </small>
            </div>
            {u.verified ? (
              <span className="badge">
                <Icon name="shield" size={14} /> Verified
              </span>
            ) : idSt === 'pending' ? (
              <span className="badge acc-wait">Being checked</span>
            ) : (
              <span className="badge acc-unv">Not verified</span>
            )}
          </div>

          <div className="acc-tiles">
            <Link to="/saved" className="card acc-tile">
              <b>{savedIds().length}</b>
              <small>Saved</small>
            </Link>
            {isLandlord ? (
              <Link to="/landlord/rooms" className="card acc-tile">
                <b>{data.counts.rooms}</b>
                <small>My rooms</small>
              </Link>
            ) : (
              <Link to="/rent" className="card acc-tile">
                <b>{data.counts.rent}</b>
                <small>My rent</small>
              </Link>
            )}
            <div className="card acc-tile">
              <b>{data.counts.reports}</b>
              <small>Reports sent</small>
            </div>
          </div>

          <h3 className="h3">Identity</h3>
          <div className="card acc-id">
            <div className="acc-idrow">
              <Icon name="file" />
              <span className="grow">Ghana Card</span>
              <span className={data.card ? 'acc-done' : 'acc-todo'}>{data.card || 'Not added yet'}</span>
            </div>
            <div className="acc-idrow">
              <Icon name="user" />
              <span className="grow">Face check</span>
              <b className={u.verified ? 'acc-ok' : idSt === 'pending' ? 'acc-wait-t' : 'acc-todo'}>
                {u.verified ? 'Done' : idSt === 'pending' ? 'Being checked' : idSt === 'rejected' ? 'Sent back' : 'Not done yet'}
              </b>
            </div>
            <div className="acc-idrow">
              <Icon name={u.phone ? 'phone' : 'mail'} />
              <span className="grow">{u.phone ? 'Phone number' : 'Email'}</span>
              <b className="acc-ok">Checked</b>
            </div>
            {/* waiting for AGENTX staff: nothing to do but wait for the SMS */}
            {!u.verified && idSt === 'pending' && (
              <div className="idv idv-wait" role="status">
                <span className="idv-ic">
                  <Icon name="clock" />
                </span>
                <span className="idv-t">
                  <b>We're checking your details</b>
                  <small>You'll get an SMS when it's done. Until then you can't list rooms or add tenants.</small>
                </span>
              </div>
            )}
            {!u.verified && idSt !== 'pending' && (
              <Link to="/landlord/verify" state={{ from: acctPath }} className={'idv' + (idSt === 'rejected' ? ' idv-back' : '')}>
                <span className="idv-ic">
                  <Icon name={idSt === 'rejected' ? 'info' : 'shield'} />
                </span>
                <span className="idv-t">
                  <b>{idSt === 'rejected' ? 'Send your Ghana Card again' : 'Verify with your Ghana Card'}</b>
                  <small>{idSt === 'rejected' ? (data.id?.reason || 'Something was not clear') + '.' : 'About 2 minutes. It keeps your account and your rent safe.'}</small>
                </span>
                <Icon name="next" />
              </Link>
            )}
          </div>
        </div>

        {/* right column: settings */}
        <div className="acc-col">
          <h3 className="h3 acc-sh">Settings</h3>
          <div className="card acc-set">
            <SetRow icon="user" title="Edit profile" sub="Name, photo and how you sign in" onClick={() => setSheet('profile')} />
            {isLandlord && <SetRow icon="cash" title="Where rent is paid to" sub={payoutLine(data.payout)} onClick={() => setSheet('payout')} />}
            {isLandlord && <SetRow icon="star" title="Reviews of you" sub="What tenants say, and your replies" onClick={() => setSheet('reviews')} />}
            <AppearanceCard row />
            <SetRow icon="bell" title="Notifications" sub={notifText} onClick={() => setSheet('notifs')} />
            <SetRow icon="scale" title="Rent help" sub="Rent Control, the Rent Fund and staying safe" onClick={() => nav(helpPath)} />
            <SetRow
              icon="flag"
              title="My reports"
              sub={data.counts.reports ? data.counts.reports + (data.counts.reports === 1 ? ' report' : ' reports') : 'Rooms you reported'}
              onClick={() => setSheet('reports')}
            />
            <SetRow icon="school" title="Switch to Hostels" sub="Run a student hostel with the same account" onClick={() => toHostels(user, nav)} />
            <SetRow icon="file" title="Terms & privacy" sub="What you agree to and how we use your data" onClick={() => setSheet('terms')} />
            <SetRow icon="trash" title="Delete account" red onClick={() => setSheet('delete')} />
          </div>
        </div>
      </div>

      <button className="btn ghost red acc-out" onClick={() => setAskOut(true)}>
        <Icon name="logout" /> Sign out
      </button>
      {/* for a lost or stolen phone */}
      <button className="btn ghost red sm sw-all" onClick={() => setAskOut('all')}>
        <Icon name="logout" size={16} /> Sign out on all devices
      </button>

      {/* settings pop-ups */}
      {sheet === 'profile' && (
        <ProfileSheet u={u} onClose={() => setSheet('')} onSaved={saved} onPhone={() => setSheet('phone')} onEmail={() => setSheet('email')} />
      )}
      {sheet === 'reviews' && <AboutMeReviews only="landlord" onClose={() => setSheet('')} />}
      {sheet === 'phone' && <PhoneSheet u={u} onClose={() => setSheet('profile')} onSaved={saved} />}
      {sheet === 'email' && <PhoneSheet u={u} email onClose={() => setSheet('profile')} onSaved={saved} />}
      {sheet === 'payout' && <PayoutSheet u={u} payout={data.payout} onClose={() => setSheet('')} onSaved={saved} />}
      {sheet === 'notifs' && <NotifsSheet notifs={data.notifs} onClose={() => setSheet('')} onSaved={(d) => setData(d)} onTest={testAlert} />}
      {sheet === 'reports' && (
        <Sheet title={TITLES.reports} onClose={() => setSheet('')}>
          <ReportsList />
          {/* Live chat only in its hours (lib/liveHours.js) */}
          {liveOn && (
            <button className="btn sec block" onClick={() => setSheet('chat')}>
              <Icon name="chat" /> Ask about a report in live chat
            </button>
          )}
        </Sheet>
      )}
      {sheet === 'chat' && <HelpChat draft="I want to ask about a report I sent." onClose={() => setSheet('')} />}
      {sheet === 'terms' && (
        // while the terms pop-up is open on top, Esc closes only that
        <Sheet title={TITLES.terms} onClose={() => !legal && setSheet('')}>
          <p className="muted">Your terms of use and privacy policy, in plain words.</p>
          {/* one block for each side this account has */}
          {[
            ['landlord', 'Landlords'],
            ['renter', 'Renters'],
          ]
            .filter(([w]) => hasRole(u, w === 'renter' ? 'tenant' : 'landlord'))
            .map(([w, name]) => (
              <div key={w} className="acc-legal">
                <b>{name}</b>
                <button onClick={() => setLegal({ who: w, start: 'terms' })}>
                  <span className="lg-si">
                    <Icon name="file" size={16} />
                  </span>
                  <b>Terms of use</b>
                  <Icon name="next" />
                </button>
                <button onClick={() => setLegal({ who: w, start: 'privacy' })}>
                  <span className="lg-si">
                    <Icon name="shield" size={16} />
                  </span>
                  <b>Privacy policy</b>
                  <Icon name="next" />
                </button>
              </div>
            ))}
        </Sheet>
      )}
      {sheet === 'delete' && <DeleteSheet onClose={() => setSheet('')} />}
      {legal && <LegalBox start={legal.start} who={legal.who} onClose={() => setLegal('')} />}

      {/* ask before signing out */}
      {askOut && <SignOutAsk all only={askOut === 'all'} onCancel={() => setAskOut(false)} onOk={out} />}

      {/* test alert */}
      {push && (
        <div className="acc-push" role="status" onClick={() => setPush(null)}>
          <span className="np-app">A</span>
          <span className="grow">
            <small>AGENTX · now</small>
            <b>{push.t}</b>
            <span>{push.b}</span>
          </span>
        </div>
      )}
    </div>
  );
}

// what the team told the reporter, once the report is checked
const repTold = (r) =>
  r.status !== 'done'
    ? 'We are checking this listing. We will update you here.'
    : r.outcome === 'hidden'
      ? 'Thanks, we checked and removed that room from the map.'
      : r.outcome === 'fine'
        ? 'We checked and the room is real. Thanks for helping keep AGENTX safe.'
        : 'Thanks, that room is no longer on AGENTX.';

// My reports: rooms this person reported and where each report stands
function ReportsList() {
  const [list, setList] = useState(null);
  useEffect(() => {
    api('/account/reports')
      .then((d) => setList(d.reports))
      .catch(() => setList([]));
  }, []);
  if (!list) return <p className="muted">Loading your reports…</p>;
  if (!list.length)
    return (
      <div className="acc-norep">
        <b>No reports yet</b>
        If a room looks fake, open it and tap "Report this listing". You can follow what happens here.
      </div>
    );
  return list.map((r) => (
    <div key={r.id} className="card acc-rep">
      <div className="acc-rep-top">
        <b>{r.type ? r.type + ' · ' + r.area : 'A room no longer on AGENTX'}</b>
        <span className={'acc-rep-st' + (r.status === 'done' ? ' done' : '')}>{r.status === 'done' ? 'Checked' : 'Being checked'}</span>
      </div>
      <small>
        {r.reason} · sent {new Date(r.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
      </small>
      <span>{repTold(r)}</span>
    </div>
  ));
}

// one settings row: icon, title, small line under it, arrow
function SetRow({ icon, title, sub, onClick, red }) {
  return (
    <button className={'srow' + (red ? ' red' : '')} onClick={onClick}>
      <Icon name={icon} />
      <span className="grow">
        {title}
        {sub && <small>{sub}</small>}
      </span>
      <Icon name="next" />
    </button>
  );
}

// Cancel and Save buttons, with the error above them
function Foot({ error, busy, off, label = 'Save', danger, onCancel, onSave }) {
  return (
    <div className="ac-foot">
      {error && (
        <p className="auth-err" role="alert">
          {error}
        </p>
      )}
      <div className="sheet-btns">
        <button className="btn ghost" onClick={onCancel}>
          Cancel
        </button>
        <button className={'btn grow' + (danger ? ' danger' : '')} onClick={onSave} disabled={busy || off}>
          {busy ? 'Please wait…' : label}
        </button>
      </div>
    </div>
  );
}

// Edit profile: photo, full name, and how you sign in: phone number, email and Google (each changed in its own pop-up)
function ProfileSheet({ u, onClose, onSaved, onPhone, onEmail }) {
  const [name, setName] = useState(u.name);
  const [photo, setPhoto] = useState(undefined); // undefined = keep, null = remove, {id,url} = new
  const [busy, setBusy] = useState(false);
  const [upl, setUpl] = useState(false);
  const [error, setError] = useState('');
  const pic = photo === undefined ? u.photo_url : photo?.url || null;

  const pick = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setUpl(true);
    setError('');
    try {
      setPhoto(await uploadFile(f, 'photo'));
    } catch (err) {
      setError(err.message);
    } finally {
      setUpl(false);
    }
  };

  const save = async () => {
    setBusy(true);
    setError('');
    try {
      const body = { name, ...(photo === undefined ? {} : { photo: photo ? photo.id : null }) };
      onSaved(await api('/account/profile', { method: 'PUT', body }), 'Profile saved.');
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  const photoBtn = upl ? 'Uploading…' : pic ? 'Change photo' : 'Add photo';
  return (
    <Sheet title={TITLES.profile} onClose={onClose} foot={<Foot error={error} busy={busy || upl} onCancel={onClose} onSave={save} />}>
      <div className="pf-hero">
        <div className="pf-av">
          <span className="pf-pic">{pic ? <img src={pic} alt="" /> : initialsOf(name || u.name)}</span>
          <label className="pf-cam" aria-label={photoBtn}>
            <Icon name="camera" size={16} />
            <input type="file" accept="image/*" onChange={pick} hidden />
          </label>
        </div>
        <b className="pf-name">{name.trim() || u.name}</b>
        <div className="pf-chips">
          <span className="pf-chip">Landlord</span>
          {u.verified && (
            <span className="pf-chip ok">
              <Icon name="check" size={12} />
              Ghana Card checked
            </span>
          )}
        </div>
        <div className="pf-acts">
          <label className="btn sec sm">
            <Icon name="camera" size={16} /> {photoBtn}
            <input type="file" accept="image/*" onChange={pick} hidden />
          </label>
          {pic && (
            <button className="btn ghost red sm" onClick={() => setPhoto(null)}>
              <Icon name="trash" size={16} /> Remove
            </button>
          )}
        </div>
      </div>
      <div className="pf-card">
        <label className="field">
          <span className="field-label">Full name</span>
          <input className="in" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={80} />
          <small className="field-hint">Keep it the same as on your Ghana Card. Big changes are checked again.</small>
        </label>
      </div>
      <SignInWays u={u} onSaved={onSaved} onPhone={onPhone} onEmail={onEmail} />
    </Sheet>
  );
}

// "How you sign in" on its own, for the hostel profile: the email pop-up opens here; onPhone opens the page's own number editor
export function SignInCard({ onPhone, onAll, say }) {
  const { user, setUser } = useAuth();
  const [mail, setMail] = useState(false);
  const saved = (d, msg) => {
    setUser({ ...user, ...d.user });
    setMail(false);
    if (msg) say(msg);
  };
  return (
    <>
      <SignInWays u={user} onSaved={saved} onAll={onAll} onPhone={onPhone} onEmail={() => setMail(true)} />
      {mail && <PhoneSheet u={user} email onClose={() => setMail(false)} onSaved={saved} />}
    </>
  );
}

// "How you sign in" for a hostel student: the number is changed in Edit my details (onPhone) and always stays;
// email and Google use the student's own routes. onDone(message) reloads their dashboard.
// Also the marketers' card on the Partners site (base '/partners/me', phoneLabel 'MoMo number', no onPhone: the team changes it).
export function StudentSignIn({ me, onPhone, onAll, onDone, base = '/student/me', phoneLabel }) {
  const [mail, setMail] = useState(false);
  const u = { phone: me.phone, email: me.email, google: me.google };
  const saved = (d, msg) => (setMail(false), onDone(msg));
  return (
    <>
      <SignInWays u={u} base={base} phoneLabel={phoneLabel} onSaved={saved} onAll={onAll} onPhone={onPhone} onEmail={() => setMail(true)} />
      {mail && <PhoneSheet u={u} base={base} email onClose={() => setMail(false)} onSaved={saved} />}
    </>
  );
}

// How you sign in: phone number, email and Google. Number and email are changed or removed in their own pop-up.
// base: where the routes are (an account's, a student's or a marketer's); with no onPhone the number has no Change button
// onAll: "Sign out on all devices" at the bottom (the Account page has it under Sign out instead)
function SignInWays({ u, onSaved, onPhone, onEmail, onAll, base = '/account', phoneLabel = 'Phone number' }) {
  const say = useToast();
  const [busy, setBusy] = useState('');
  // remove one way, or link or unlink Google
  const call = async (what, method, body, msg) => {
    setBusy(what);
    try {
      onSaved(await api(base + '/' + what, { method, body }), msg);
    } catch (e) {
      say(e.message);
    } finally {
      setBusy('');
    }
  };
  const rows = [
    { k: 'phone', icon: 'phone', label: phoneLabel, value: u.phone && showPhone(u.phone), open: onPhone },
    { k: 'email', icon: 'mail', label: 'Email', value: u.email, open: onEmail },
  ];
  return (
    <div className="pf-card sw-card">
      <b className="sw-h">How you sign in</b>
      {rows.map((r) => (
        <div className="pf-row" key={r.k}>
          <span className="pf-ic">
            <Icon name={r.icon} size={18} />
          </span>
          <span className="pf-grow">
            <small>{r.label}</small>
            <b>{r.value || 'Not added'}</b>
          </span>
          {r.open && (
            <button className="btn ghost sm" onClick={r.open}>
              {r.value ? 'Change' : 'Add'}
            </button>
          )}
        </div>
      ))}
      <div className="pf-row">
        <span className="pf-ic">
          <Icon name="user" size={18} />
        </span>
        <span className="pf-grow">
          <small>Google</small>
          <b>{u.google ? 'Linked' : 'Not linked'}</b>
        </span>
        {u.google && (
          <button className="btn ghost sm" disabled={!!busy} onClick={() => call('google', 'DELETE', undefined, 'Google unlinked.')}>
            Unlink
          </button>
        )}
      </div>
      {!u.google && <GoogleBtn or={false} text="continue_with" waitText="Linking your Google account" busy={!!busy} onToken={(credential) => call('google', 'POST', { credential }, 'Google linked.')} />}
      {onAll && (
        <button type="button" className="btn ghost red sm sw-all" onClick={onAll}>
          <Icon name="logout" size={16} /> Sign out on all devices
        </button>
      )}
    </div>
  );
}

// Add or change the phone number (or, with email, the email): the new one, then the code sent to it
function PhoneSheet({ u, onClose, onSaved, email = false, base = '/account' }) {
  const [phone, setPhone] = useState('');
  const [sent, setSent] = useState({ via: '', to: '' });
  const what = email ? 'email' : 'phone';
  const now = email ? u.email : u.phone && showPhone(u.phone);
  const last = email ? !u.phone : !u.email; // the only way left to sign in can't be removed
  // remove the number or the email (the server checks the other one stays)
  const remove = async () => {
    setBusy(true);
    setError('');
    try {
      onSaved(await api(base + '/' + what, { method: 'DELETE' }), (email ? 'Email' : 'Phone number') + ' removed.');
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };
  const [step, setStep] = useState(0);
  const [code, setCode] = useState('');
  const [devCode, setDevCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const send = async () => {
    const d = await api(base + '/' + what + '/code', { method: 'POST', body: { [what]: phone.trim() } });
    setDevCode(d.devCode || '');
    setSent({ via: d.via || '', to: phone.trim() });
  };
  const next = async () => {
    setBusy(true);
    setError('');
    try {
      if (step === 0) {
        await send();
        setStep(1);
      } else {
        onSaved(await api(base + '/' + what, { method: 'POST', body: { [what]: phone.trim(), code } }), (email ? 'Email' : 'Phone number') + (now ? ' changed.' : ' added.'));
        return;
      }
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  };

  return (
    <Sheet
      title={TITLES[what]}
      onClose={onClose}
      foot={
        <Foot error={error} busy={busy} label={step === 1 ? (now ? 'Change' : 'Add') : 'Send code'} onCancel={step === 1 ? () => setStep(0) : onClose} onSave={next} />
      }
    >
      {step === 0 ? (
        <>
          <div className="trust">
            <Icon name={email ? 'mail' : 'phone'} />
            <span>
              {now ? (
                <>
                  Your {email ? 'email' : 'number'} now is <b>{now}</b>.{' '}
                </>
              ) : null}
              We send a code to the new {email ? 'email' : 'number'} to check it's yours. You can sign in with it after.
            </span>
          </div>
          {email ? (
            <label className="field">
              <span className="field-label">{now ? 'New email' : 'Email'}</span>
              <input type="email" value={phone} onChange={(e) => setPhone(e.target.value)} autoFocus autoComplete="email" placeholder="you@gmail.com" />
            </label>
          ) : (
            <PhoneField value={phone} onChange={setPhone} autoFocus label={now ? 'New phone number' : 'Phone number'} hint={null} world />
          )}
          {now &&
            (last ? (
              <small className="field-hint sw-keep">
                To remove this {email ? 'email' : 'number'}, first add {email ? 'a phone number' : 'Google or an email'}, so you can still sign in.
              </small>
            ) : (
              <button type="button" className="link-btn sw-rm" onClick={remove} disabled={busy}>
                Remove this {email ? 'email' : 'number'}
              </button>
            ))}
        </>
      ) : (
        <CodeField phone={sent.to} via={sent.via} value={code} onChange={setCode} onResend={() => send().catch((e) => setError(e.message))} devCode={devCode} />
      )}
    </Sheet>
  );
}

// Where rent is paid to: MoMo (network + number) or bank (bank + account number), then a code sent to the landlord; Your plan opens it too
export function PayoutSheet({ u, payout, onClose, onSaved }) {
  const [v, setV] = useState(() => payoutStart(payout, u.phone, networkFor));
  const step = usePayoutCode((x) => api('/account/payout/code', { method: 'POST', body: { ...payoutBody(v), ...x } }));
  const { sent } = step;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const save = async () => {
    setBusy(true);
    setError('');
    try {
      if (!sent) return void (await step.ask());
      onSaved(
        await api('/account/payout', { method: 'PUT', body: { ...payoutBody(v), ...step.body } }),
        v.kind === 'bank' ? 'Saved. Rent paid in the app now goes to your bank account.' : 'Saved. Rent paid in the app now goes to this number.',
      );
    } catch (err) {
      setError(err.message);
      if (sent) step.setCode('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet title={TITLES.payout} onClose={onClose} foot={<Foot error={error} busy={busy} label={sent ? 'Save' : 'Send code'} onCancel={sent ? () => (step.reset(), setError('')) : onClose} onSave={save} />}>
      {sent ? (
        <PayoutCode step={step} onError={setError} />
      ) : (
        <>
      <p className="muted">When a tenant pays rent in the app, the money goes to this MoMo number or bank account. The name on it should be {u.name}.</p>
      <PayoutFields v={v} set={(o) => setV((x) => ({ ...x, ...o }))} />
        </>
      )}
    </Sheet>
  );
}

// Notifications: switches save straight away; a phone screen shows how alerts look
function NotifsSheet({ notifs, onClose, onSaved, onTest }) {
  const [n, setN] = useState(notifs);
  const [paOn, setPaOn] = useState(true); // "Alerts on this device" is on
  const [error, setError] = useState('');
  // New rooms: the areas saved with the bell on Find a room (at most 3)
  const [areas, setAreas] = useState(null);
  useEffect(() => {
    api('/account/areas')
      .then((d) => setAreas(d.areas))
      .catch(() => setAreas([]));
  }, []);
  const dropArea = async (id) => {
    setError('');
    try {
      setAreas((await api('/account/areas/' + id, { method: 'DELETE' })).areas);
    } catch (err) {
      setError(err.message);
    }
  };

  const flip = async (k) => {
    const next = { ...n, [k]: !n[k] };
    setN(next);
    setError('');
    try {
      onSaved(await api('/account/notifications', { method: 'PUT', body: next }));
    } catch (err) {
      setN(n);
      setError(err.message);
    }
  };

  // rent and room alerts need a way to arrive: alerts on this device, or SMS

  return (
    <Sheet title={TITLES.notifs} onClose={onClose}>
      <div className="card acc-set acc-pa">
        <PhoneAlerts as="user" url="/" onState={(s) => setPaOn(s === 'on')} />
      </div>
      <div className="card acc-set">
        {/* Payment notices: a landlord's rent reminders (they send them; nothing is automatic), and rent paid */}
        <div className="srow">
          <span className="grow">
            Payment notices<small>When your landlord reminds you about rent, and when rent is paid</small>
          </span>
          <button className={'tg' + (n.rent ? ' on' : '')} role="switch" aria-checked={n.rent} aria-label="Payment notices" onClick={() => flip('rent')}>
            <i />
          </button>
        </div>
        <div className="srow">
          <span className="grow">
            Payment notices by SMS<small>For phones without data. Off: your landlord's reminders come in the app only</small>
          </span>
          <button className={'tg' + (n.sms ? ' on' : '')} role="switch" aria-checked={n.sms} aria-label="Payment notices by SMS" onClick={() => flip('sms')}>
            <i />
          </button>
        </div>
        {/* New rooms: an alert when rooms are listed in an area saved on Find a room. Off keeps the areas */}
        <div className="srow">
          <span className="grow">
            New rooms<small>When a room is listed in an area you saved</small>
          </span>
          <button className={'tg' + (n.rooms ? ' on' : '')} role="switch" aria-checked={n.rooms} aria-label="New rooms" onClick={() => flip('rooms')}>
            <i />
          </button>
        </div>
        {areas && (
          <div className={'acc-areas' + (n.rooms ? '' : ' off')}>
            {areas.map((a) => (
              <div className="acc-area" key={a.id}>
                <Icon name="pin" size={16} />
                <span>
                  <b>{a.area || a.region + ' Region'}</b>
                  <small>
                    {[a.area && a.region + ' Region', a.room_type || 'Any room', a.max_price ? 'up to GH₵' + Number(a.max_price).toLocaleString('en-GB') : 'any price'].filter(Boolean).join(' · ')}
                  </small>
                </span>
                <button className="acc-area-x" onClick={() => dropArea(a.id)} aria-label={'Remove ' + (a.area || a.region)}>
                  <Icon name="close" size={16} />
                </button>
              </div>
            ))}
            {areas.length < 3 && (
              <Link className="acc-area-add" to="/rooms" onClick={onClose}>
                <Icon name="bell" size={16} /> {areas.length ? 'Save another area' : 'Save an area'} on Find a room
                <small>Pick an area, then tap Notify me</small>
              </Link>
            )}
          </div>
        )}
      </div>
      {error && (
        <p className="auth-err" role="alert">
          {error}
        </p>
      )}
      {n.rent && (
        <button className="btn sec sm np-test" onClick={onTest}>
          <Icon name="bell" size={16} /> Send me a test alert
        </button>
      )}
    </Sheet>
  );
}

// Delete account: type DELETE, then the account, rooms and files are removed
function DeleteSheet({ onClose }) {
  const { setUser } = useAuth();
  const nav = useNavigate();
  const say = useToast();
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [block, setBlock] = useState(null); // why it can't be deleted yet (a hostel with no other manager)

  useEffect(() => {
    api('/account/delete-check')
      .then((r) => setBlock(r.block || null))
      .catch(() => {});
  }, []);

  const del = async () => {
    if (block) return;
    if (confirm.trim().toUpperCase() !== 'DELETE') return setError('Type DELETE to confirm.');
    setBusy(true);
    setError('');
    try {
      await api('/account', { method: 'DELETE', body: { confirm } });
      nav('/sign-in', { replace: true });
      setUser(null);
      say('Your account was deleted.');
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <Sheet title={TITLES.delete} onClose={onClose} foot={<Foot error={error} busy={busy} off={!!block} label="Delete my account" danger onCancel={onClose} onSave={del} />}>
      {block ? (
        <div className="acc-warn" role="alert">
          {block}
        </div>
      ) : (
        <>
          <div className="acc-warn">
            This removes your account, your listed rooms and your saved rooms. It cannot be undone. Payment receipts are kept for 6 years, as the law asks.
          </div>
          <label className="field">
            <span className="field-label">Type DELETE to confirm</span>
            <input className="in" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="DELETE" autoCapitalize="characters" />
          </label>
        </>
      )}
    </Sheet>
  );
}

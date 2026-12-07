import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import Icon from '../../components/Icon.jsx';
import Sheet from '../../components/Sheet.jsx';
import Dialog from '../../components/Dialog.jsx';
import PhoneField from '../../components/PhoneField.jsx';
import CodeField from '../../components/CodeField.jsx';
import LegalBox from '../../components/LegalBox.jsx';
import AppearanceBox from '../../components/AppearanceBox.jsx';
import { api } from '../../lib/api.js';
import { useTheme, THEME_NAMES } from '../../lib/theme.jsx';
import { useAuth, hasRole } from '../../lib/auth.jsx';
import { savedIds } from '../../lib/find.js';
import { useToast } from '../../lib/toast.jsx';
import { uploadFile } from '../../lib/upload.js';
import { typePhone } from '../../lib/phone.js';
import { NETWORKS, BANKS, markFor, networkFor, payoutLine } from '../../lib/payout.js';
import PaySheet from '../../components/PaySheet.jsx';
import { setSide } from '../../lib/hostels.js';

const initialsOf = (name) =>
  String(name || '')
    .split(' ')
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

const TITLES = {
  profile: 'Edit profile',
  phone: 'Change phone number',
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
  const [legal, setLegal] = useState('');
  const [askOut, setAskOut] = useState(false);
  const [push, setPush] = useState(null);
  const [credit, setCredit] = useState(null); // call credit minutes (renters)
  const pushTimer = useRef(null);
  const { pref, dark } = useTheme();

  // load the account once
  const loc = useLocation();
  useEffect(() => {
    api('/account')
      .then(setData)
      .catch((e) => setLoadErr(e.message));
    api('/credit')
      .then((d) => setCredit(d.minutes))
      .catch(() => {});
    // the plan page's Change button opens "Where rent is paid to" straight away
    if (loc.state?.sheet === 'payout') setSheet('payout');
  }, []);
  useEffect(() => () => clearTimeout(pushTimer.current), []);

  // after any save: keep the page and the signed-in user in step
  const saved = (d, msg) => {
    setData(d);
    setUser({ ...user, ...d.user });
    setSheet('');
    if (msg) say(msg);
  };

  const out = async () => {
    await signOut();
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
  // tenants only: no rooms or payout; their pages sit outside /landlord
  const isLandlord = hasRole(u, 'landlord');
  const acctPath = isLandlord ? '/landlord/account' : '/account';
  const helpPath = isLandlord ? '/landlord/help' : '/help';
  const roleText = u.role === 'both' ? 'Tenant & landlord' : isLandlord ? 'Landlord' : 'Tenant';
  const notifText = [data.notifs.rent && 'Rent reminders', data.notifs.rooms && 'New rooms'].filter(Boolean).join(', ') || 'Off';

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
                {typePhone(u.phone)} · {roleText}
              </small>
            </div>
            {u.verified ? (
              <span className="badge">
                <Icon name="shield" size={14} /> Verified
              </span>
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
              <b className={u.verified ? 'acc-ok' : 'acc-todo'}>{u.verified ? 'Done' : 'Not done yet'}</b>
            </div>
            <div className="acc-idrow">
              <Icon name="phone" />
              <span className="grow">Phone number</span>
              <b className="acc-ok">Checked</b>
            </div>
            {!u.verified && (
              <Link to="/landlord/verify" state={{ from: acctPath }} className="idv">
                <span className="idv-ic">
                  <Icon name="shield" />
                </span>
                <span className="idv-t">
                  <b>Verify with your Ghana Card</b>
                  <small>About 2 minutes. It keeps your account and your rent safe.</small>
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
            <SetRow icon="user" title="Edit profile" sub="Name, photo and phone number" onClick={() => setSheet('profile')} />
            {isLandlord && <SetRow icon="cash" title="Where rent is paid to" sub={payoutLine(data.payout)} onClick={() => setSheet('payout')} />}
            <SetRow icon={dark ? 'moon' : 'sun'} title="Appearance" sub={THEME_NAMES[pref]} onClick={() => setSheet('look')} />
            <SetRow icon="bell" title="Notifications" sub={notifText} onClick={() => setSheet('notifs')} />
            <SetRow
              icon="flag"
              title="My reports"
              sub={data.counts.reports ? data.counts.reports + (data.counts.reports === 1 ? ' report' : ' reports') : 'Rooms you reported'}
              onClick={() => setSheet('reports')}
            />
            <SetRow icon="school" title="Switch to Hostels" sub="Run a student hostel with the same account" onClick={() => (setSide('hostels'), nav('/hostels'))} />
            <SetRow icon="file" title="Terms & privacy" sub="What you agree to and how we use your data" onClick={() => setSheet('terms')} />
            <SetRow icon="trash" title="Delete account" red onClick={() => setSheet('delete')} />
          </div>
        </div>
      </div>

      {/* call credit, for ringing a landlord's normal phone (renters) */}
      {hasRole(u, 'tenant') && credit !== null && (
        <button className="card hm-crrow" onClick={() => setSheet('credit')}>
          <span className="hm-crrow-ic">
            <Icon name="phone" size={18} />
          </span>
          <span className="hm-grow">
            <b>Call credit</b>
            <small>{credit ? credit + ' minutes left' : 'For phone calls when a landlord is offline'}</small>
          </span>
          <Icon name="next" size={18} />
        </button>
      )}

      <button className="btn ghost red acc-out" onClick={() => setAskOut(true)}>
        <Icon name="logout" /> Sign out
      </button>

      {/* settings pop-ups */}
      {sheet === 'credit' && <PaySheet kind="credit" credit={credit} onClose={() => setSheet('')} onPaid={(p) => setCredit(p.credit)} />}
      {sheet === 'profile' && <ProfileSheet u={u} onClose={() => setSheet('')} onSaved={saved} onPhone={() => setSheet('phone')} />}
      {sheet === 'phone' && <PhoneSheet u={u} onClose={() => setSheet('profile')} onSaved={saved} />}
      {sheet === 'payout' && <PayoutSheet u={u} payout={data.payout} onClose={() => setSheet('')} onSaved={saved} />}
      {sheet === 'notifs' && <NotifsSheet notifs={data.notifs} onClose={() => setSheet('')} onSaved={(d) => setData(d)} onTest={testAlert} />}
      {sheet === 'reports' && (
        <Sheet title={TITLES.reports} onClose={() => setSheet('')}>
          <ReportsList />
          <Link to={helpPath} className="btn sec block">
            <Icon name="chat" /> Ask about a report in live chat
          </Link>
        </Sheet>
      )}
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
      {sheet === 'look' && <AppearanceBox onClose={() => setSheet('')} />}
      {sheet === 'delete' && <DeleteSheet onClose={() => setSheet('')} />}
      {legal && <LegalBox start={legal.start} who={legal.who} onClose={() => setLegal('')} />}

      {/* ask before signing out */}
      {askOut && (
        <Dialog title="Sign out of AGENTX?" cancelLabel="Stay signed in" okLabel="Sign out" onCancel={() => setAskOut(false)} onOk={out} danger>
          You will need your phone number and a code to sign back in.
        </Dialog>
      )}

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
      <span>{r.status === 'done' ? 'We checked this listing. Thank you for telling us.' : 'We are checking this listing. We will update you here.'}</span>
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
function Foot({ error, busy, label = 'Save', danger, onCancel, onSave }) {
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
        <button className={'btn grow' + (danger ? ' danger' : '')} onClick={onSave} disabled={busy}>
          {busy ? 'Please wait…' : label}
        </button>
      </div>
    </div>
  );
}

// Edit profile: photo, full name, and the phone number (changed in its own pop-up)
function ProfileSheet({ u, onClose, onSaved, onPhone }) {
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
        <div className="pf-row">
          <span className="pf-ic">
            <Icon name="phone" size={18} />
          </span>
          <span className="pf-grow">
            <small>Phone number</small>
            <b>{typePhone(u.phone)}</b>
          </span>
          <button className="btn ghost sm" onClick={onPhone}>
            Change
          </button>
        </div>
      </div>
    </Sheet>
  );
}

// Change phone number: new number, then the code sent to it
function PhoneSheet({ u, onClose, onSaved }) {
  const [phone, setPhone] = useState('');
  const [step, setStep] = useState(0);
  const [code, setCode] = useState('');
  const [devCode, setDevCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const send = async () => {
    const d = await api('/account/phone/code', { method: 'POST', body: { phone } });
    setDevCode(d.devCode || '');
  };
  const next = async () => {
    setBusy(true);
    setError('');
    try {
      if (step === 0) {
        await send();
        setStep(1);
      } else {
        onSaved(await api('/account/phone', { method: 'POST', body: { phone, code } }), 'Phone number changed.');
        return;
      }
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  };

  return (
    <Sheet
      title={TITLES.phone}
      onClose={onClose}
      foot={<Foot error={error} busy={busy} label={step === 1 ? 'Change number' : 'Send code'} onCancel={step === 1 ? () => setStep(0) : onClose} onSave={next} />}
    >
      {step === 0 ? (
        <>
          <div className="trust">
            <Icon name="phone" />
            <span>
              Your number now is <b>{typePhone(u.phone)}</b>. We send a code to the new number to check it's yours.
            </span>
          </div>
          <PhoneField value={phone} onChange={setPhone} autoFocus label="New phone number" hint={null} />
        </>
      ) : (
        <CodeField phone={phone} value={code} onChange={setCode} onResend={() => send().catch((e) => setError(e.message))} devCode={devCode} />
      )}
    </Sheet>
  );
}

// Where rent is paid to: MoMo (network + number) or bank (bank + account number)
function PayoutSheet({ u, payout, onClose, onSaved }) {
  const [kind, setKind] = useState(payout?.kind || 'momo');
  const [network, setNetwork] = useState(payout?.network || networkFor(u.phone) || 'mtn');
  const [phone, setPhone] = useState(typePhone(payout?.kind === 'momo' ? payout.number : u.phone));
  const [bank, setBank] = useState(payout?.bank || '');
  const [acct, setAcct] = useState(payout?.kind === 'bank' ? payout.number : '');
  const [open, setOpen] = useState(''); // 'net' or 'bank' list
  const [note, setNote] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const netLabel = (NETWORKS.find(([k]) => k === network) || NETWORKS[0])[1];

  const save = async () => {
    setBusy(true);
    setError('');
    try {
      const body = kind === 'bank' ? { kind, bank, number: acct } : { kind, network, number: phone };
      onSaved(await api('/account/payout', { method: 'PUT', body }), kind === 'bank' ? 'Saved. Rent paid in the app now goes to your bank account.' : 'Saved. Rent paid in the app now goes to this number.');
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <Sheet title={TITLES.payout} onClose={onClose} foot={<Foot error={error} busy={busy} onCancel={onClose} onSave={save} />}>
      <p className="muted">
        When a tenant pays rent in the app, the money goes to this MoMo number or bank account. The name on it should be {u.name}.
      </p>
      <div className="po">
        <div className="segs">
          {[
            ['momo', 'Mobile money', 'phone'],
            ['bank', 'Bank account', 'bank'],
          ].map(([k, label, icon]) => (
            <button key={k} className={'seg' + (kind === k ? ' on' : '')} aria-pressed={kind === k} onClick={() => setKind(k)}>
              <Icon name={icon} size={18} />
              {label}
            </button>
          ))}
        </div>

        {kind === 'momo' ? (
          <>
            <div className="po-col">
              <span className="field-label">Network</span>
              <button className="po-pick" aria-expanded={open === 'net'} onClick={() => setOpen(open === 'net' ? '' : 'net')}>
                <span className="po-net">
                  <Mark k={network} />
                  {netLabel}
                </span>
                <Icon name="down" className={open === 'net' ? 'po-ch on' : 'po-ch'} />
              </button>
              {open === 'net' && (
                <div className="po-banks">
                  {NETWORKS.map(([k, label]) => (
                    <button
                      key={k}
                      className={'po-bank' + (network === k ? ' on' : '')}
                      onClick={() => {
                        setNetwork(k);
                        setOpen('');
                      }}
                    >
                      <span className="po-net">
                        <Mark k={k} />
                        {label}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <label className="po-col">
              <span className="field-label">MoMo number</span>
              <input className="in" type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(typePhone(e.target.value))} placeholder="024 123 4567" />
            </label>
          </>
        ) : (
          <>
            <div className="po-col">
              <span className="field-label">Bank</span>
              <button className="po-pick" aria-expanded={open === 'bank'} onClick={() => setOpen(open === 'bank' ? '' : 'bank')}>
                <span className="po-net">
                  {bank && <Mark k={bank} />}
                  {bank || 'Choose your bank'}
                </span>
                <Icon name="down" className={open === 'bank' ? 'po-ch on' : 'po-ch'} />
              </button>
              {open === 'bank' && (
                <div className="po-banks">
                  {BANKS.map((b) => (
                    <button
                      key={b}
                      className={'po-bank' + (bank === b ? ' on' : '')}
                      onClick={() => {
                        setBank(b);
                        setOpen('');
                      }}
                    >
                      <span className="po-net">
                        <Mark k={b} />
                        {b}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <label className="po-col">
              <span className="field-label">Account number</span>
              <input className="in" inputMode="numeric" value={acct} onChange={(e) => setAcct(e.target.value.replace(/\D/g, '').slice(0, 16))} placeholder="1234567890123" />
            </label>
          </>
        )}

        {note ? (
          <div className="po-wait">
            <Icon name="info" size={18} />
            <span>The name check comes when payments are connected. You can save your details now.</span>
          </div>
        ) : (
          <button className="btn sec sm po-chk" onClick={() => setNote(true)}>
            <Icon name="check" size={16} /> Check the account name
          </button>
        )}
        <small className="po-n">The payment provider checks the name with the bank or network. Money is paid out the next working day.</small>
      </div>
    </Sheet>
  );
}

// coloured letters for a network or bank
function Mark({ k }) {
  const [t, bg, fg] = markFor(k);
  return (
    <b className="po-logo" style={{ background: bg, color: fg }}>
      {t}
    </b>
  );
}

// Notifications: switches save straight away; a phone screen shows how alerts look
function NotifsSheet({ notifs, onClose, onSaved, onTest }) {
  const [n, setN] = useState(notifs);
  const [error, setError] = useState('');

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

  return (
    <Sheet title={TITLES.notifs} onClose={onClose}>
      <div className="card acc-set">
        <div className="srow">
          <span className="grow">
            Rent reminders<small>A few days before rent is due, and when it is paid</small>
          </span>
          <button className={'tg' + (n.rent ? ' on' : '')} role="switch" aria-checked={n.rent} aria-label="Rent reminders" onClick={() => flip('rent')}>
            <i />
          </button>
        </div>
        <div className="srow">
          <span className="grow">
            New rooms<small>When a room is listed in an area you saved</small>
          </span>
          <button className={'tg' + (n.rooms ? ' on' : '')} role="switch" aria-checked={n.rooms} aria-label="New rooms" onClick={() => flip('rooms')}>
            <i />
          </button>
        </div>
        <div className="srow">
          <span className="grow">
            Also send by SMS<small>For phones without data</small>
          </span>
          <button className={'tg' + (n.sms ? ' on' : '')} role="switch" aria-checked={n.sms} aria-label="Also send by SMS" onClick={() => flip('sms')}>
            <i />
          </button>
        </div>
      </div>
      {error && (
        <p className="auth-err" role="alert">
          {error}
        </p>
      )}
      <div className="np-card">
        <div className="np-h">
          <b>On your phone</b>
          <small>Example of how alerts look</small>
        </div>
        <div className="np-lock">
          <div className="np-time">9:41</div>
          {n.rent ? (
            <div className="np-n">
              <div className="np-top">
                <span className="np-app">A</span>AGENTX<span className="np-when">2m ago</span>
              </div>
              <b>Rent received</b>
              <span>A tenant paid GH₵700 by MoMo. Their receipt was sent to them.</span>
            </div>
          ) : (
            <div className="np-none">No alerts. Turn one on above.</div>
          )}
        </div>
        {n.rent && (
          <>
            <small className="np-sms">{n.sms ? 'No data? You get these by SMS too.' : 'These only arrive when your phone has data. Turn on SMS above for phones without data.'}</small>
            <button className="btn sec sm np-test" onClick={onTest}>
              <Icon name="bell" size={16} /> Send me a test alert
            </button>
          </>
        )}
      </div>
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

  const del = async () => {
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
    <Sheet title={TITLES.delete} onClose={onClose} foot={<Foot error={error} busy={busy} label="Delete my account" danger onCancel={onClose} onSave={del} />}>
      <div className="acc-warn">This removes your account, your listed rooms and your saved rooms. It cannot be undone. Payment receipts are kept for 6 years, as the law asks.</div>
      <label className="field">
        <span className="field-label">Type DELETE to confirm</span>
        <input className="in" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="DELETE" autoCapitalize="characters" />
      </label>
    </Sheet>
  );
}

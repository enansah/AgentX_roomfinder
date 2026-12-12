import { useEffect, useState } from 'react';
import Icon from '../../components/Icon.jsx';
import { useTheme } from '../../lib/theme.jsx';
import { uploadFile } from '../../lib/upload.js';
import { phoneOk, typePhone } from '../../lib/phone.js';
import { hsFreeBeds, hsInitials } from '../../lib/hostels.js';
import { useBack } from '../../lib/back.js';

const THEMES = [
  ['auto', 'Automatic', 'Follows your phone'],
  ['light', 'Light', 'Always light'],
  ['dark', 'Dark', 'Always dark'],
];
const SIZES = [
  [false, 'n', 'Normal', 'Standard size'],
  [true, 'l', 'Large', 'Bigger text and buttons'],
];

// your picture, or your initials
export const MeAva = ({ me, cls = 'hs-ava' }) => (
  <span className={cls}>
    {hsInitials(me.name)}
    {me.photo_url && <img className="av-img" src={me.photo_url} alt="" />}
  </span>
);

// My profile: your card (photo, name, hostel), Edit my details, phone alerts and how AGENTX looks
export function MeTab({ h, run, say, onEdit }) {
  const { pref, setPref, textLg, setTextLg } = useTheme();
  const [busy, setBusy] = useState(false);
  const me = h.me;
  const isMgr = h.role === 'manager';
  const btn = me.photo_url ? 'Change photo' : 'Add a photo';

  // upload the picture, then save it as yours
  const pick = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setBusy(true);
    try {
      const up = await uploadFile(f, 'photo');
      await run('/me', 'PUT', { photo: up.id });
      say('Photo saved.');
    } catch (err) {
      say(err.message);
    }
    setBusy(false);
  };
  const remove = async () => {
    setBusy(true);
    try {
      await run('/me', 'PUT', { photo: null });
      say('Photo removed.');
    } catch (err) {
      say(err.message);
    }
    setBusy(false);
  };
  const av = (cls) => (
    <label className={cls} title={btn} aria-label={btn}>
      {hsInitials(me.name)}
      {me.photo_url && <img className="av-img" src={me.photo_url} alt="" />}
      <span className="hs-you-cam">
        <Icon name="camera" />
      </span>
      <input type="file" accept="image/*" onChange={pick} disabled={busy} style={{ display: 'none' }} />
    </label>
  );
  const acts = (
    <div className="hs-you-acts">
      <button className="hs-you-ed" onClick={onEdit}>
        <Icon name="user" size={16} /> Edit my details
      </button>
      {me.photo_url && (
        <button className="hs-you-rm" onClick={remove} disabled={busy}>
          Remove photo
        </button>
      )}
    </div>
  );

  return (
    <>
      <h2 className="hs-h2 hs-h2i hs-h2d">
        <span className="hs-h2-ic">
          <Icon name="user" />
        </span>
        My profile
      </h2>

      {/* manager: photo, name, hostel and three counts */}
      {isMgr && (
        <div className="hs-youm">
          {av('hs-youm-av')}
          <div className="hs-youm-t">
            <small>Hostel manager</small>
            <b>{me.name}</b>
            <span>{h.name}</span>
          </div>
          <div className="hs-youm-st">
            <span>
              <b>{h.students.length}</b>
              <small>Students</small>
            </span>
            <span>
              <b>{hsFreeBeds(h).length}</b>
              <small>Beds free</small>
            </span>
            <span>
              <b>{h.staff_n}</b>
              <small>Staff</small>
            </span>
          </div>
          {acts}
        </div>
      )}

      {/* porter: a staff card with the hostel on top */}
      {!isMgr && (
        <div className="hs-youp">
          <div className="hs-youp-top">
            <Icon name="shield" size={16} />
            <b>{h.name}</b>
            <em>Staff</em>
          </div>
          <div className="hs-youp-body">
            {av('hs-youp-av')}
            <div className="hs-youp-i">
              <small>Porter</small>
              <b>{me.name}</b>
              <span>{typePhone(me.phone)}</span>
              <span>{me.joined ? 'Active on AGENTX' : 'Invite not accepted yet'}</span>
            </div>
          </div>
          <div className="hs-youp-foot">
            <i className="hs-youp-bar" aria-hidden="true" />
            {acts}
          </div>
        </div>
      )}

      {!isMgr && <MarketerCard run={run} say={say} />}

      {/* phone alerts need the app on the home screen, which comes later */}
      <div className="hs-card np-hs">
        <div className="np-h">
          <b>Phone alerts</b>
        </div>
        <small className="np-sms">Alerts on this phone, even when the app is closed.</small>
        <p className="hs-empty">Coming soon. Phone alerts arrive once AGENTX can be added to your home screen.</p>
      </div>

      {/* theme and text size on this device */}
      <div className="hs-card ap-in">
        <div className="ap-in-h">
          <span className="ap-in-ic">
            <Icon name={pref === 'dark' ? 'moon' : 'sun'} />
          </span>
          <span>
            <b>Appearance</b>
            <small>How AGENTX looks on this device</small>
          </span>
        </div>
        <span className="ap-lbl">Theme</span>
        <div className="ap-cards" role="group" aria-label="Theme">
          {THEMES.map(([k, label, note]) => (
            <button key={k} className={'ap-card' + (pref === k ? ' on' : '')} aria-pressed={pref === k} onClick={() => setPref(k)}>
              <span className={'ap-prev ' + k} aria-hidden="true">
                <i className="ap-l">
                  <u />
                  <u />
                </i>
                <i className="ap-d">
                  <u />
                  <u />
                </i>
              </span>
              <b>{label}</b>
              <small>{note}</small>
              <span className="ap-tick">
                <Icon name="check" size={16} />
              </span>
            </button>
          ))}
        </div>
        <span className="ap-lbl">Text size</span>
        <div className="ap-cards two" role="group" aria-label="Text size">
          {SIZES.map(([on, k, label, note]) => (
            <button key={k} className={'ap-card' + (textLg === on ? ' on' : '')} aria-pressed={textLg === on} onClick={() => setTextLg(on)}>
              <span className={'ap-aa ' + k} aria-hidden="true">
                Aa
              </span>
              <b>{label}</b>
              <small>{note}</small>
              <span className="ap-tick">
                <Icon name="check" size={16} />
              </span>
            </button>
          ))}
        </div>
      </div>
    </>
  );
}

// Edit my details (staff and students): name and phone; a new number gets a code first. A student's new name waits for the manager.
export function EditMe({ h, run, say, onClose }) {
  const me = h.me;
  const [step, setStep] = useState(0);
  const [name, setName] = useState(me.name);
  const [phone, setPhone] = useState(typePhone(me.phone));
  const [code, setCode] = useState('');
  const [devCode, setDevCode] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const n = name.trim().replace(/\s+/g, ' ');
  const p = phone.replace(/\s/g, '');
  const phCh = p !== me.phone;

  const act = async (fn) => {
    setBusy(true);
    setErr('');
    try {
      await fn();
    } catch (e) {
      setErr(e.message);
    }
    setBusy(false);
  };
  const save = () => {
    if (step === 0) {
      if (n.split(' ').length < 2 || n.length < 4) return setErr('Type your first and last name');
      if (phCh && !phoneOk(p)) return setErr('Type a 10-digit phone number, like 024 123 4567');
      if (!phCh && n === me.name) return onClose();
      // a new number: send its code first
      if (phCh)
        return act(async () => {
          const d = await run('/me/phone/code', 'POST', { phone: p });
          setDevCode(d.devCode || '');
          say('Code sent to ' + typePhone(p) + '.');
          setCode('');
          setStep(1);
        });
      return act(async () => {
        const d = await run('/me', 'PUT', { name: n });
        say(d?.nameReq ? 'Saved. Your new name shows once the manager approves it.' : 'Your details are saved.');
        onClose();
      });
    }
    if (code.length !== 6) return setErr('Type the 6-digit code');
    act(async () => {
      const d = await run('/me/phone', 'POST', { phone: p, code, name: n });
      say(d?.nameReq ? 'Saved. Your new name shows once the manager approves it.' : 'Your details are saved. Sign in with ' + typePhone(p) + ' from now on.');
      onClose();
    });
  };
  const back = () => (step === 1 ? (setStep(0), setCode(''), setErr('')) : onClose());
  // phone Back closes it, or goes back from the code step
  useBack(onClose);
  useBack(back, step === 1);

  return (
    <div className="hs-modal-bg" onClick={onClose}>
      <div className="hs-modal hs-edpop" role="dialog" aria-modal="true" aria-label="Edit my details" onClick={(e) => e.stopPropagation()}>
        <div className="hs-mh">
          <MeAva me={me} />
          <span className="hs-grow">
            <b>Edit my details</b>
            <small>
              {h.role === 'manager' ? 'Manager' : h.role === 'student' ? 'Student' : 'Porter'} · {h.name}
            </small>
          </span>
          <button className="ib gh" onClick={onClose} aria-label="Close">
            <Icon name="close" />
          </button>
        </div>
        {step === 0 && (
          <>
            <label className="hs-f">
              <span className="lbl">Full name</span>
              <input className="in" value={name} onChange={(e) => (setName(e.target.value), setErr(''))} autoComplete="name" />
              <small className="hs-ed-hint">
                {h.role === 'student' ? 'Your manager checks a new name before it shows on your card.' : 'Students and staff see this name.'}
              </small>
            </label>
            <label className="hs-f">
              <span className="lbl">Phone number</span>
              <input
                className="in"
                type="tel"
                inputMode="tel"
                value={phone}
                onChange={(e) => (setPhone(typePhone(e.target.value)), setErr(''))}
                placeholder="024 123 4567"
                autoComplete="tel"
              />
              <small className="hs-ed-hint">You sign in with this number. If you change it, we send a code to the new number first.</small>
            </label>
          </>
        )}
        {step === 1 && (
          <>
            <label className="hs-f">
              <span className="lbl">6-digit code sent to {typePhone(p)}</span>
              <input
                className="in hs-ed-code"
                inputMode="numeric"
                maxLength={6}
                value={code}
                onChange={(e) => (setCode(e.target.value.replace(/\D/g, '').slice(0, 6)), setErr(''))}
                onKeyDown={(e) => e.key === 'Enter' && save()}
                placeholder="000000"
                autoComplete="one-time-code"
                autoFocus
              />
            </label>
            <small className="hs-ed-hint">{devCode ? 'Test code: ' + devCode + ' (no real SMS while developing).' : 'It takes a few seconds to arrive.'}</small>
          </>
        )}
        {err && <p className="hs-ed-err">{err}</p>}
        <div className="hs-row">
          <button className="btn ghost grow" onClick={back}>
            {step === 1 ? 'Back' : 'Cancel'}
          </button>
          <button className="btn grow hs-btn" onClick={save} disabled={busy}>
            {step === 1 ? 'Confirm' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  );
}

// porter: ask to earn as an AGENTX marketer; the staff team adds them (then their code shows here) or declines
function MarketerCard({ run, say }) {
  const [m, setM] = useState(null); // { state: none | asked | added | declined, code, again }
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    run('/marketer')
      .then(setM)
      .catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!m) return null;

  const ask = async () => {
    setBusy(true);
    try {
      setM(await run('/marketer', 'POST'));
      say('Sent. The AGENTX team will add you.');
    } catch (e) {
      say(e.message);
    } finally {
      setBusy(false);
    }
  };
  const again = m.again && new Date(m.again).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

  return (
    <div className="hs-card hs-mk">
      <div className="hs-mk-h">
        <span className="hs-mk-ic">
          <Icon name="tag" />
        </span>
        <span>
          <b>Earn as an AGENTX marketer</b>
          <small>
            {m.state === 'added'
              ? 'Landlords and hostel owners type your code when they sign up.'
              : 'Bring landlords and hostels to AGENTX and earn 16% of what AGENTX earns from each, for their first year.'}
          </small>
        </span>
      </div>
      {m.state === 'none' && (
        <button className="btn hs-btn" onClick={ask} disabled={busy}>
          {busy ? 'Sending…' : 'Ask to join'}
        </button>
      )}
      {m.state === 'asked' && (
        <span className="hs-mk-note">
          <Icon name="check" size={16} /> Asked · the AGENTX team will add you
        </span>
      )}
      {m.state === 'declined' && <span className="hs-mk-note off">Not this time. You can ask again from {again}.</span>}
      {m.state === 'added' && (
        <>
          <span className="hs-mk-code">{m.code}</span>
          <a className="btn hs-btn" href="/partners" target="_blank" rel="noopener">
            Open your Partners page
          </a>
        </>
      )}
    </div>
  );
}

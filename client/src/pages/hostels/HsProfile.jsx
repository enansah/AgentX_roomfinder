import { useEffect, useState } from 'react';
import DropCard from '../../components/DropCard.jsx';
import { DevicesCard } from '../../components/DevicesList.jsx';
import PhoneAlerts from '../../components/PhoneAlerts.jsx';
import Icon from '../../components/Icon.jsx';
import CodeBoxes from '../../components/CodeBoxes.jsx';
import AppearanceCard from '../../components/AppearanceCard.jsx';
import LegalCard from '../../components/LegalCard.jsx';
import { uploadFile } from '../../lib/upload.js';
import { anyPhoneOk, phoneOk, showPhone } from '../../lib/phone.js';
import PhoneField from '../../components/PhoneField.jsx';
import { SignInCard } from '../landlord/Account.jsx';
import { hsFreeBeds, hsInitials } from '../../lib/hostels.js';
import { useBack } from '../../lib/back.js';
import { useIconPop } from '../../lib/iconPop.js';

// your picture, or your initials
export const MeAva = ({ me, cls = 'hs-ava' }) => (
  <span className={cls}>
    {hsInitials(me.name)}
    {me.photo_url && <img className="av-img" src={me.photo_url} alt="" />}
  </span>
);

// My profile: your card (photo, name, hostel), Edit my details, phone alerts and how AGENTX looks
export function MeTab({ h, run, say, onEdit }) {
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

      {/* porter: a staff card with the hostel on top; on tablet and PC, Earn as a marketer and Appearance sit beside it */}
      {!isMgr && (
        <div className="hs-me2">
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
                <span>{showPhone(me.phone)}</span>
                <span>{me.joined ? 'Active on AGENTX' : 'Invite not accepted yet'}</span>
              </div>
            </div>
            <div className="hs-youp-foot">
              <i className="hs-youp-bar" aria-hidden="true" />
              {acts}
            </div>
          </div>
          <div className="hs-me2-side">
            <MarketerCard run={run} say={say} />
            <AppearanceCard className="hs-card" />
            <LegalCard who="manager" className="hs-card" />
          </div>
        </div>
      )}

      {/* how staff sign in: phone number (in Edit my details), email and Google */}
      <div className="hs-card hs-signin">
        <SignInCard onPhone={onEdit} say={say} />
      </div>

      {/* where they are signed in, with a Sign out button for each other device */}
      <DevicesCard as="user" className="hs-card" />

      {/* phone alerts: new bed requests, fees paid in the app, plan reminders */}
      <DropCard icon="bell" title="Alerts" sub="On your phone or computer, even when the app is closed" className="hs-card">
        <PhoneAlerts as="user" url="/hostel" />
      </DropCard>

      {/* theme and text size on this device: drops down from its heading (the porter's is beside their card) */}
      {isMgr && <AppearanceCard className="hs-card" />}
      {/* the hostel managers' terms of use and privacy policy */}
      {isMgr && <LegalCard who="manager" className="hs-card" />}
    </>
  );
}

// Edit my details (staff and students): name and phone; a new number gets a code first. A student's new name waits for the manager.
export function EditMe({ h, run, say, onClose }) {
  const me = h.me;
  const porter = h.role !== 'manager' && h.role !== 'student'; // porters keep a Ghana number; no country list
  const [step, setStep] = useState(0);
  const popRef = useIconPop(step, false); // each step's rows slide in one after another and the photo bounces
  const [name, setName] = useState(me.name);
  const [phone, setPhone] = useState(showPhone(me.phone)); // from Ghana or abroad (codes abroad go by WhatsApp)
  const [code, setCode] = useState('');
  const [devCode, setDevCode] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const n = name.trim().replace(/\s+/g, ' ');
  const p = phone.replace(/\s/g, '');
  const phCh = p !== (me.phone || ''); // signed up with Google: no number yet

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
      if (phCh && !(porter ? phoneOk(p) : anyPhoneOk(p))) return setErr('Enter your phone number. A Ghana number has 10 digits starting with 0.');
      if (!phCh && n === me.name) return onClose();
      // a new number: send its code first
      if (phCh)
        return act(async () => {
          const d = await run('/me/phone/code', 'POST', { phone: p });
          setDevCode(d.devCode || '');
          say('Code sent to ' + showPhone(p) + (d.via === 'whatsapp' ? ' by WhatsApp.' : '.'));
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
      say(d?.nameReq ? 'Saved. Your new name shows once the manager approves it.' : 'Your details are saved. Sign in with ' + showPhone(p) + ' from now on.');
      onClose();
    });
  };
  const back = () => (step === 1 ? (setStep(0), setCode(''), setErr('')) : onClose());
  // phone Back closes it, or goes back from the code step
  useBack(onClose);
  useBack(back, step === 1);

  return (
    <div className="hs-modal-bg" onClick={onClose}>
      <div className="hs-modal hs-edpop" role="dialog" aria-modal="true" aria-label="Edit my details" onClick={(e) => e.stopPropagation()} ref={popRef}>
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
            <div className="hs-f">
              <PhoneField
                className="hs-ed-ph"
                labelClass="lbl"
                label={'Phone number' + (me.phone ? '' : ' (optional)')}
                value={phone}
                onChange={(v) => (setPhone(v), setErr(''))}
                placeholder="024 123 4567"
                hint=""
                world={!porter}
              />
              <small className="hs-ed-hint">You sign in with this number. If you change it, we send a code to the new number first.</small>
            </div>
          </>
        )}
        {step === 1 && (
          <>
            <div className="hs-f">
              <span className="lbl">6-digit code sent to {showPhone(p)}</span>
              <CodeBoxes value={code} onChange={(c) => (setCode(c), setErr(''))} onKeyDown={(e) => e.key === 'Enter' && save()} />
            </div>
            <small className="hs-ed-hint">{devCode ? 'Test code: ' + devCode + ' (no real SMS or WhatsApp while developing).' : 'It takes a few seconds to arrive.'}</small>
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

import { useEffect, useState } from 'react';
import StepSheet, { OtpBoxes } from '../../components/StepSheet.jsx';
import PhoneField from '../../components/PhoneField.jsx';
import Icon from '../../components/Icon.jsx';
import { api } from '../../lib/api.js';
import { money } from '../../lib/rooms.js';
import { showPhone } from '../../lib/phone.js';
import { useAuth } from '../../lib/auth.jsx';

// words for "Book this room" and "I've moved into this room"
const WORDS = {
  book: {
    icon: 'calendar',
    title: 'Book this room',
    lead: 'No account needed. Tell us who you are and we will check your number.',
    perks: ['Free. No agent fees.', 'The landlord accepts or declines in AGENTX.', 'If they accept, we text you a link to join.'],
    done: (f) => 'Request sent, ' + f + '!',
  },
  movein: {
    icon: 'home',
    title: "I've moved into this room",
    lead: 'Tell us who you are. Your landlord confirms it in AGENTX, then your rent and receipts show in My rent.',
    perks: ['Free. No agent fees.', 'Your landlord confirms it in AGENTX.', 'Then we text you a link to join.'],
    done: (f) => 'Sent, ' + f + '!',
  },
};

// Book a room (or say you moved in): name and phone, a code to the phone, then "Request sent"
export default function RequestSheet({ room, kind = 'book', send = false, onClose }) {
  const { user } = useAuth();
  const w = WORDS[kind];
  const [step, setStep] = useState(0);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [devCode, setDevCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);
  // signed in: no name, phone or code to ask for
  const steps = user ? 1 : 2;
  const llFirst = room.landlord.split(' ')[0];

  const next = async () => {
    if (step === steps) return onClose();
    setError('');
    setBusy(true);
    try {
      if (step === 0 && !user) {
        const d = await api('/rooms/' + room.id + '/request/code', { method: 'POST', body: { kind, name, phone } });
        setDevCode(d.devCode || '');
        setCode('');
        setStep(1);
      } else {
        const d = await api('/rooms/' + room.id + '/request', { method: 'POST', body: { kind, name, phone, code } });
        setDone(d);
        setStep(steps);
      }
    } catch (e) {
      setError(e.message);
      if (step === 1) setCode('');
    } finally {
      setBusy(false);
    }
  };

  // just signed in from "Book this room": send the request straight away
  useEffect(() => {
    if (send && user) next();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const last = step === steps;
  const labels = user ? ['Send my request', 'Done'] : ['Send me a code', 'Send my request', 'Done'];
  const pcts = user ? [50, 100] : [35, 75, 100];
  const first = (done?.first || name.trim().split(/\s+/)[0] || '').trim();

  return (
    <StepSheet
      label={w.title}
      stepText={last ? 'All done' : 'Step ' + (step + 1) + ' of ' + steps}
      pct={pcts[step]}
      segs={steps}
      filled={Math.min(step + 1, steps)}
      onClose={onClose}
      error={error}
      canBack={step === 1 && !user}
      onBack={() => (setStep(0), setError(''))}
      nextLabel={labels[step]}
      onNext={next}
      busy={busy}
    >
      {step === 0 && (
        <div className="ij-in">
          <span className="ij-hero">
            <Icon name={w.icon} />
          </span>
          <h2 className="ij-h">{w.title}</h2>
          <p className="ij-p">{w.lead}</p>
          <div className="ij-room">
            <span className="ij-room-ic">
              <Icon name="door" />
            </span>
            <div>
              <b>
                {room.type} · {room.area}
              </b>
              <small>
                {money(room.price)} a month · {room.landlord}
              </small>
            </div>
          </div>
          {user ? (
            <div className="ij-me">
              Sending as <b>{user.name}</b> · {showPhone(user.phone || user.email)}
            </div>
          ) : (
            <>
              <label className="ij-field">
                <span className="lbl">Your full name</span>
                <input className="in" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Ama Mensah" autoComplete="name" />
              </label>
              <PhoneField label="Your phone number" value={phone} onChange={setPhone} hint="" />
            </>
          )}
          <ul className="ij-perks">
            {w.perks.map((p) => (
              <li key={p}>
                <Icon name="check" size={16} />
                {user && !user.phone ? p.replace('text you a link to join', 'email you') : p}
              </li>
            ))}
          </ul>
        </div>
      )}

      {step === 1 && !user && (
        <div className="ij-in">
          <span className="ij-hero">
            <Icon name="phone" />
          </span>
          <h2 className="ij-h">Check your number</h2>
          <p className="ij-p">
            We sent a 6-digit code to <b>{phone}</b>. It shows this phone is yours.
          </p>
          <OtpBoxes value={code} onChange={setCode} devCode={devCode} />
        </div>
      )}

      {last && (
        <div className="ij-in ij-done">
          <span className="ij-tick">
            <Icon name="check" />
          </span>
          <h2 className="ij-h">{w.done(first)}</h2>
          {user ? (
            <p className="ij-p">
              {llFirst} will look at your request. If they accept, the room shows in My rent and we {user.phone ? 'text' : 'email'} <b>{showPhone(user.phone || user.email)}</b>.
            </p>
          ) : (
            <p className="ij-p">
              {llFirst} will look at your request. If they accept, we text a link to <b>{phone}</b>. The link works for 30 days.
            </p>
          )}
          <ul className="ij-perks">
            {!user && (
              <li>
                <Icon name="mail" size={16} />
                The link adds you as their tenant.
              </li>
            )}
            <li>
              <Icon name="shield" size={16} />
              Add your Ghana Card later, from your dashboard.
            </li>
          </ul>
        </div>
      )}
    </StepSheet>
  );
}

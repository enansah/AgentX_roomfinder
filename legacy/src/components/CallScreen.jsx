// Prototype in-app call. Shows the full call screen; no real call is made yet.
// Later this connects through a calling service so neither side sees the other's number.
import { useEffect, useState } from 'react';
import { Icon } from './ui.jsx';

function clock(s) {
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export default function CallScreen({ who, sub, phone, onEnd }) {
  const [state, setState] = useState('calling'); // calling | ringing | live | ended
  const [secs, setSecs] = useState(0);
  const [muted, setMuted] = useState(false);
  const [speaker, setSpeaker] = useState(false);

  useEffect(() => {
    const a = setTimeout(() => setState('ringing'), 1200);
    const b = setTimeout(() => setState((s) => (s === 'ringing' ? 'live' : s)), 4200);
    return () => {
      clearTimeout(a);
      clearTimeout(b);
    };
  }, []);

  useEffect(() => {
    if (state !== 'live') return;
    const t = setInterval(() => setSecs((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [state]);

  useEffect(() => {
    if (state !== 'ended') return;
    const t = setTimeout(onEnd, 1100);
    return () => clearTimeout(t);
  }, [state, onEnd]);

  const status = { calling: 'Calling…', ringing: 'Ringing…', live: clock(secs), ended: 'Call ended' }[state];
  const initials = who.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();

  return (
    <div className="call-screen" role="dialog" aria-modal="true" aria-label={`Call with ${who}`}>
      <div className="call-top">
        <span className="badge call-badge"><Icon name="shield" size={12} /> AGENTX call · your number stays private</span>
      </div>
      <div className="call-who">
        <span className={`call-avatar ${state === 'calling' || state === 'ringing' ? 'pulse' : ''}`}>{initials}</span>
        <h2>{who}</h2>
        <p>{sub}</p>
        <strong className="call-status" aria-live="polite">{status}</strong>
      </div>
      <div className="call-actions">
        <button className={`call-btn ${muted ? 'on' : ''}`} onClick={() => setMuted(!muted)} aria-pressed={muted}>
          <span><Icon name="mic" size={24} /></span>{muted ? 'Unmute' : 'Mute'}
        </button>
        <button className={`call-btn ${speaker ? 'on' : ''}`} onClick={() => setSpeaker(!speaker)} aria-pressed={speaker}>
          <span><Icon name="speaker" size={24} /></span>Speaker
        </button>
        {phone ? (
          <a className="call-btn" href={`tel:${phone.replace(/\s/g, '')}`}>
            <span><Icon name="phone" size={24} /></span>Phone call
          </a>
        ) : (
          <button className="call-btn" disabled>
            <span><Icon name="phone" size={24} /></span>Phone call
          </button>
        )}
      </div>
      <button className="call-end" onClick={() => setState('ended')} aria-label="End call" disabled={state === 'ended'}>
        <Icon name="phone" size={30} />
      </button>
      <p className="call-note">Prototype: no real call is made.{phone ? ' Use "Phone call" to ring with your SIM.' : ''}</p>
    </div>
  );
}

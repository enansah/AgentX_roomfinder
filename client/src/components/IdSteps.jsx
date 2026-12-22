import { useEffect, useRef, useState } from 'react';
import Icon from './Icon.jsx';
import { api } from '../lib/api.js';
import { uploadFile } from '../lib/upload.js';

// The Ghana Card, face check and done steps, shared by Create account and Verify your identity.
export const ID_STEPS = ['Your name', 'Number or email', 'Enter the code', 'Ghana Card', 'Face check', 'Done'];

// GHA- then 9 digits, a dash and 1 digit, added as the user types
export function typeCard(v) {
  const d = String(v).toUpperCase().replace(/^GHA/, '').replace(/\D/g, '').slice(0, 10);
  return d ? 'GHA-' + d.slice(0, 9) + (d.length > 9 ? '-' + d.slice(9) : '') : '';
}

// check the card step, upload the photo and save both; throws with the message to show
export async function saveCard(card, photo) {
  if (!/^GHA-\d{9}-\d$/.test(card)) throw new Error('Enter your Ghana Card number like GHA-123456789-0');
  if (!photo) throw new Error('Add a photo of the front of your card');
  const up = await uploadFile(photo, 'idcard');
  await api('/verify/card', { method: 'POST', body: { card, photo: up.id } });
}

// step: Ghana Card number and a photo of its front
export function CardStep({ reason, sentBack, card, onCard, photo, onPhoto }) {
  const pick = useRef(null);
  const [src, setSrc] = useState('');

  // show the photo the user took
  useEffect(() => {
    if (!photo) return setSrc('');
    const u = URL.createObjectURL(photo);
    setSrc(u);
    return () => URL.revokeObjectURL(u);
  }, [photo]);

  return (
    <div className="id-step">
      {/* the last try was sent back by AGENTX staff: why, then send it again */}
      {sentBack && (
        <div className="id-back" role="status">
          <Icon name="info" />
          <span>
            <b>We couldn't approve your last try</b>
            {sentBack}. Take new photos and send them again.
          </span>
        </div>
      )}
      {reason && (
        <div className="trust">
          <Icon name="shield" />
          <span>{reason}</span>
        </div>
      )}
      <label className="field">
        <span className="field-label">Ghana Card number</span>
        {/* GHA is fixed in front, so only the numbers are typed (number keypad on phones) */}
        <span className="phone-in">
          <span className="phone-flag" aria-hidden="true">
            GHA
          </span>
          <input
            value={card.replace(/^GHA-/, '')}
            onChange={(e) => onCard(typeCard(e.target.value))}
            inputMode="numeric"
            placeholder="123456789-0"
            autoComplete="off"
            aria-label="Ghana Card number"
          />
        </span>
      </label>
      <span className="field-label">Photo of the front of the card</span>
      {src && <img className="id-card" src={src} alt="The front of your Ghana Card" />}
      <input ref={pick} type="file" accept="image/*" capture="environment" hidden onChange={(e) => (e.target.files[0] && onPhoto(e.target.files[0]), (e.target.value = ''))} />
      <button type="button" className="btn sec block" onClick={() => pick.current.click()}>
        <Icon name="camera" /> {photo ? 'Retake photo' : 'Take a photo of the card'}
      </button>
    </div>
  );
}

// step: front camera scan, then the server checks the face against the card
export function FaceStep({ face, setFace, onError, onVerified }) {
  const video = useRef(null);
  const stream = useRef(null);
  const timer = useRef(null);
  const [live, setLive] = useState(false);
  const [sent, setSent] = useState(false); // sent to AGENTX staff for review (not matched straight away)

  // turn the camera off when leaving the step
  const stop = () => {
    clearInterval(timer.current);
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    setLive(false);
  };
  useEffect(() => stop, []);

  // take one frame from the camera as a JPEG
  const snap = () =>
    new Promise((ok) => {
      const v = video.current;
      const c = document.createElement('canvas');
      c.width = v.videoWidth || 640;
      c.height = v.videoHeight || 480;
      c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
      c.toBlob(ok, 'image/jpeg', 0.85);
    });

  // send the frame and wait for the match
  const check = async () => {
    try {
      const blob = await snap();
      stop();
      const up = await uploadFile(new File([blob], 'face.jpg', { type: 'image/jpeg' }), 'face');
      const d = await api('/verify/face', { method: 'POST', body: { photo: up.id } });
      setSent(!!d.pending);
      setFace(100);
      onVerified(d.user, !!d.pending);
    } catch (e) {
      stop();
      setFace(0);
      onError(e.message);
    }
  };

  const start = async () => {
    onError('');
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
    } catch {
      return onError('We could not open the camera. Allow camera access, then try again.');
    }
    setLive(true);
    video.current.srcObject = stream.current;
    await video.current.play().catch(() => {});
    // look straight, then turn the head; the check runs near the end
    let f = 2;
    setFace(f);
    timer.current = setInterval(() => {
      f = Math.min(96, f + 4);
      setFace(f);
      if (f >= 96) {
        clearInterval(timer.current);
        check();
      }
    }, 110);
  };

  const done = face >= 100;
  const text = face === 0 ? 'Face check' : face < 50 ? 'Look straight at the screen…' : face < 100 ? 'Now slowly turn your head…' : sent ? 'Selfie sent' : 'Face matched your Ghana Card photo';

  return (
    <div className="id-step id-face">
      <div className="id-ring" style={{ '--deg': Math.round(face * 3.6) + 'deg' }}>
        <div className={'id-ring-in' + (done ? ' ok' : '')}>
          <video ref={video} muted playsInline hidden={!live} />
          {!live && <Icon name={done ? 'check' : 'user'} size={64} />}
        </div>
      </div>
      <b>{text}</b>
      {face === 0 && (
        <>
          <span className="id-tip">Hold the phone in front of your face, in good light. Take off glasses or a cap.</span>
          <button type="button" className="btn block" onClick={start}>
            <Icon name="camera" /> Start face check
          </button>
        </>
      )}
    </div>
  );
}

// step: verified
export function DoneStep({ name, role }) {
  const more =
    role === 'both'
      ? 'You can now list rooms, manage your rent, and call landlords about rooms you want.'
      : 'You can now list rooms and manage your rent.';
  return (
    <div className="id-step id-done">
      <span className="id-done-ic">
        <Icon name="check" size={40} />
      </span>
      <b>Welcome, {String(name || '').trim().split(/\s+/)[0] || 'friend'}!</b>
      <span>Your Ghana Card and face check are done. {more}</span>
      <span className="badge">
        <Icon name="check" size={14} /> Verified
      </span>
    </div>
  );
}

// step: sent, waiting for AGENTX staff to check the card and selfie
export function WaitStep({ name }) {
  return (
    <div className="id-step id-done id-wait">
      <span className="id-done-ic">
        <Icon name="clock" size={40} />
      </span>
      <b>Thanks, {String(name || '').trim().split(/\s+/)[0] || 'friend'}</b>
      <span>We're checking your details. You'll get a message when it's done, usually within a day.</span>
      <span className="badge id-wait-b">
        <Icon name="clock" size={14} /> Waiting for review
      </span>
    </div>
  );
}

// "Verify later", only while creating an account
export function VerifyLater({ onLater }) {
  return (
    <div className="su-later">
      <button type="button" onClick={onLater}>
        Verify later
      </button>
      <small>You can finish later in Account.</small>
    </div>
  );
}

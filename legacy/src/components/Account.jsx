// Prototype accounts: sign up with phone, Ghana Card and a face check.
// Nothing is sent anywhere yet; the account is kept on this phone so the
// whole flow can be tried. A server and an ID-check service replace this later.
import { useEffect, useRef, useState } from 'react';
import { Field, Icon, Modal, SectionTitle, Segmented } from './ui.jsx';

const ROLES = [
  { v: 'tenant', label: 'I need a room', icon: 'search' },
  { v: 'landlord', label: 'I have rooms', icon: 'home' },
  { v: 'both', label: 'Both', icon: 'user' },
];
const STEPS = ['You', 'Phone', 'Code', 'Ghana Card', 'Face', 'Done'];

export function formatGhanaCard(raw) {
  const d = raw.toUpperCase().replace(/^GHA/, '').replace(/\D/g, '').slice(0, 10);
  if (!d) return raw.toUpperCase().startsWith('G') ? raw.toUpperCase().slice(0, 4) : '';
  return `GHA-${d.slice(0, 9)}${d.length > 9 ? `-${d.slice(9)}` : ''}`;
}
const cardOk = (v) => /^GHA-\d{9}-\d$/.test(v);
const phoneOk = (v) => /^0\d{9}$/.test(v.replace(/\s/g, ''));

function FaceCheck({ onDone }) {
  const video = useRef(null);
  const stream = useRef(null);
  const [state, setState] = useState('idle'); // idle | camera | sim | done
  const [progress, setProgress] = useState(0);

  useEffect(() => () => stream.current?.getTracks().forEach((t) => t.stop()), []);

  useEffect(() => {
    if (state !== 'camera' && state !== 'sim') return;
    const t = setInterval(() => setProgress((p) => Math.min(100, p + 4)), 120);
    return () => clearInterval(t);
  }, [state]);

  useEffect(() => {
    if (progress < 100 || state === 'done') return;
    stream.current?.getTracks().forEach((t) => t.stop());
    setState('done');
    onDone();
  }, [progress, state, onDone]);

  async function start() {
    setProgress(0);
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
      stream.current = s;
      setState('camera');
      requestAnimationFrame(() => {
        if (video.current) video.current.srcObject = s;
      });
    } catch {
      setState('sim'); // no camera or not allowed: show a pretend scan
    }
  }

  return (
    <div className="face-check">
      <div className={`face-ring ${state}`} style={{ '--p': `${progress * 3.6}deg` }}>
        <div className="face-window">
          {state === 'camera' ? (
            <video ref={video} autoPlay playsInline muted />
          ) : state === 'done' ? (
            <Icon name="check" size={56} />
          ) : (
            <Icon name="user" size={64} />
          )}
        </div>
      </div>
      {state === 'idle' && (
        <>
          <p className="muted">Hold the phone in front of your face, in good light. Take off glasses or a cap.</p>
          <button className="btn btn-primary block" onClick={start}><Icon name="camera" /> Start face check</button>
        </>
      )}
      {(state === 'camera' || state === 'sim') && (
        <p><strong>{progress < 50 ? 'Look straight at the screen…' : 'Now slowly turn your head…'}</strong></p>
      )}
      {state === 'sim' && <p className="proto-note"><Icon name="info" size={14} /> No camera here, so this is a pretend scan.</p>}
      {state === 'done' && <p className="ok-text"><Icon name="check" size={16} /> Face matched your Ghana Card photo</p>}
    </div>
  );
}

export function Onboarding({ reason, onDone, onClose }) {
  const [step, setStep] = useState(0);
  const [tried, setTried] = useState(false);
  const [f, setF] = useState({ role: 'tenant', name: '', phone: '', code: '', card: '', cardPhoto: '', face: false });
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));

  const problems = [
    [!f.name.trim() && 'Enter your full name'],
    [!phoneOk(f.phone) && 'Enter a 10-digit phone number starting with 0'],
    [!/^\d{6}$/.test(f.code) && 'Enter the 6-digit code'],
    [!cardOk(f.card) && 'Enter your Ghana Card number like GHA-123456789-0', !f.cardPhoto && 'Add a photo of the front of your card'],
    [!f.face && 'Finish the face check'],
    [],
  ][step].filter(Boolean);

  function next() {
    setTried(true);
    if (problems.length) return;
    setTried(false);
    if (step < 5) setStep(step + 1);
  }

  function finish() {
    onDone({
      role: f.role,
      name: f.name.trim(),
      phone: f.phone.replace(/\s/g, ''),
      ghanaCard: f.card,
      verified: true,
      verifiedAt: Date.now(),
    });
  }

  function pickCard(file) {
    if (!file) return;
    const r = new FileReader();
    r.onload = () => set('cardPhoto')(r.result);
    r.readAsDataURL(file);
  }

  const first = f.name.trim().split(/\s+/)[0];

  return (
    <Modal
      title={step === 5 ? 'You are verified' : 'Create your account'}
      onClose={onClose}
      footer={
        step === 5 ? (
          <button className="btn btn-primary grow" onClick={finish}>Continue</button>
        ) : (
          <>
            {step > 0 && <button className="btn btn-ghost" onClick={() => setStep(step - 1)}>Back</button>}
            <button className="btn btn-primary grow" onClick={next} disabled={step === 4 && !f.face}>
              {step === 1 ? 'Send code' : step === 2 ? 'Check code' : 'Next'}
            </button>
          </>
        )
      }
    >
      <ol className="dots-progress" aria-label={`Step ${step + 1} of ${STEPS.length}`}>
        {STEPS.map((s, i) => <li key={s} className={i < step ? 'done' : i === step ? 'now' : ''} />)}
      </ol>

      {step === 0 && (
        <>
          {reason && <div className="trust-box"><Icon name="shield" /> <span>{reason}</span></div>}
          <p className="muted">Everyone on AGENTX proves who they are with a Ghana Card and a face check. This keeps fake landlords and agents out.</p>
          <Field label="What brings you here?">
            <Segmented name="Role" value={f.role} onChange={set('role')} options={ROLES} />
          </Field>
          <Field label="Full name (as on your Ghana Card)" error={tried && problems[0]}>
            <input className="input" value={f.name} onChange={(e) => set('name')(e.target.value)} placeholder="Ama Mensah" autoComplete="name" />
          </Field>
        </>
      )}

      {step === 1 && (
        <Field label="Phone number" hint="We send a code to check it's yours." error={tried && problems[0]}>
          <input className="input" type="tel" inputMode="tel" value={f.phone} onChange={(e) => set('phone')(e.target.value)} placeholder="024 123 4567" autoComplete="tel" />
        </Field>
      )}

      {step === 2 && (
        <>
          <p>Enter the 6-digit code sent to <strong>{f.phone}</strong>.</p>
          <input
            className="input code-input"
            inputMode="numeric"
            maxLength={6}
            value={f.code}
            onChange={(e) => set('code')(e.target.value.replace(/\D/g, ''))}
            placeholder="••••••"
            aria-label="Code"
            autoComplete="one-time-code"
          />
          {tried && problems[0] && <span className="field-error">{problems[0]}</span>}
          <p className="proto-note"><Icon name="info" size={14} /> Prototype: no SMS is sent. Type any 6 digits.</p>
        </>
      )}

      {step === 3 && (
        <>
          <Field label="Ghana Card number" error={tried && !cardOk(f.card) ? problems[0] : null}>
            <input className="input" value={f.card} onChange={(e) => set('card')(formatGhanaCard(e.target.value))} placeholder="GHA-123456789-0" autoCapitalize="characters" />
          </Field>
          <Field label="Photo of the front of the card" error={tried && !f.cardPhoto ? 'Add a photo of the front of your card' : null}>
            {f.cardPhoto ? (
              <div className="card-photo">
                <img src={f.cardPhoto} alt="Ghana Card" />
                <button className="btn btn-secondary sm" onClick={() => set('cardPhoto')('')}>Change</button>
              </div>
            ) : (
              <div className="btn-stack">
                <label className="file-row">
                  <Icon name="camera" /> Take or choose a photo
                  <input type="file" accept="image/*" capture="environment" onChange={(e) => pickCard(e.target.files[0])} />
                </label>
                <button className="btn btn-ghost sm" onClick={() => set('cardPhoto')(sampleCard(f.name, f.card))}>Use a sample card (prototype)</button>
              </div>
            )}
          </Field>
        </>
      )}

      {step === 4 && <FaceCheck onDone={() => set('face')(true)} />}

      {step === 5 && (
        <div className="verified-done">
          <span className="verified-seal"><Icon name="shield" size={40} /></span>
          <h3>Welcome{first ? `, ${first}` : ''}!</h3>
          <p className="muted">Your Ghana Card and face check are done. You can now call landlords{f.role !== 'tenant' ? ', list rooms' : ''} and report fake listings.</p>
          <span className="badge badge-ok"><Icon name="check" size={12} /> Verified</span>
        </div>
      )}
    </Modal>
  );
}

function sampleCard(name, number) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="340" height="214" viewBox="0 0 340 214">
<rect width="340" height="214" rx="14" fill="#e9f1ec"/><rect width="340" height="38" rx="14" fill="#0b6e4f"/><rect y="24" width="340" height="14" fill="#0b6e4f"/>
<text x="16" y="25" font-family="Arial" font-weight="700" font-size="13" fill="#fff">ECOWAS IDENTITY CARD · SAMPLE</text>
<rect x="16" y="54" width="86" height="106" rx="6" fill="#c9d6cf"/><circle cx="59" cy="92" r="20" fill="#9fb2a8"/><rect x="31" y="118" width="56" height="34" rx="16" fill="#9fb2a8"/>
<text x="116" y="70" font-family="Arial" font-size="10" fill="#55615b">Name</text><text x="116" y="86" font-family="Arial" font-weight="700" font-size="14" fill="#16201b">${(name || 'Sample Name').replace(/[<&>]/g, '')}</text>
<text x="116" y="112" font-family="Arial" font-size="10" fill="#55615b">Personal ID number</text><text x="116" y="128" font-family="Arial" font-weight="700" font-size="14" fill="#16201b">${number || 'GHA-000000000-0'}</text>
<text x="16" y="196" font-family="Arial" font-size="10" fill="#c0392b">NOT A REAL CARD</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export function VerifiedBadge() {
  return (
    <span className="badge badge-ok">
      <Icon name="shield" size={12} /> Verified
    </span>
  );
}

export function AccountPage({ account, onSignUp, onSignOut, stats, onOpenAdmin, onGo }) {
  if (!account) {
    return (
      <div className="page-inner">
        <h2 className="page-title">Account</h2>
        <div className="hero-card">
          <span className="hero-icon"><Icon name="shield" size={26} /></span>
          <div>
            <h2>One account, verified once</h2>
            <p>Sign up with your phone, Ghana Card and a quick face check. Then you can call landlords, list rooms and report fake listings.</p>
          </div>
          <button className="btn btn-accent block" onClick={onSignUp}><Icon name="user" /> Create account</button>
        </div>
        <SectionTitle>What you can do without an account</SectionTitle>
        <ul className="plain-list">
          <li>Search every room on the map</li>
          <li>Save rooms with the heart</li>
          <li>Read Rent Control help</li>
        </ul>
        <AdminLink onOpenAdmin={onOpenAdmin} />
      </div>
    );
  }
  const initials = account.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  return (
    <div className="page-inner">
      <h2 className="page-title">Account</h2>
      <div className="card profile-card">
        <span className="avatar">{initials}</span>
        <div className="grow">
          <strong>{account.name}</strong>
          <small className="muted">{account.phone} · {ROLES.find((r) => r.v === account.role)?.label}</small>
        </div>
        <VerifiedBadge />
      </div>

      <div className="stat-row">
        <button className="stat" onClick={() => onGo('saved')}><strong>{stats.saved}</strong><small>Saved</small></button>
        <button className="stat" onClick={() => onGo('list')}><strong>{stats.listed}</strong><small>Listed</small></button>
        <div className="stat"><strong>{stats.reports}</strong><small>Reports sent</small></div>
      </div>

      <SectionTitle>Identity</SectionTitle>
      <div className="card id-list">
        <div><Icon name="tag" /> <span className="grow">Ghana Card</span> <span className="muted">{account.ghanaCard.replace(/\d(?=\d{4})/g, '•')}</span></div>
        <div><Icon name="camera" /> <span className="grow">Face check</span> <span className="ok-text"><Icon name="check" size={14} /> Done</span></div>
        <div><Icon name="phone" /> <span className="grow">Phone number</span> <span className="ok-text"><Icon name="check" size={14} /> Checked</span></div>
      </div>

      <AdminLink onOpenAdmin={onOpenAdmin} />
      <button
        className="btn btn-ghost danger block"
        onClick={() => {
          if (confirm('Sign out of AGENTX on this phone?')) onSignOut();
        }}
      >
        Sign out
      </button>
      <p className="proto-note"><Icon name="info" size={14} /> Prototype: your account is kept only on this phone.</p>
    </div>
  );
}

function AdminLink({ onOpenAdmin }) {
  return (
    <button className="row-btn card" onClick={onOpenAdmin}>
      <Icon name="flag" /> <span className="grow">Admin: review reports</span> <span className="badge">Prototype</span> <Icon name="chevronRight" size={16} />
    </button>
  );
}


import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Icon from '../../components/Icon.jsx';
import Logo from '../../components/Logo.jsx';
import { useAuth } from '../../lib/auth.jsx';
import { toHomes as switchHomes } from '../../lib/sides.js';
import { api } from '../../lib/api.js';
import { useToast } from '../../lib/toast.jsx';
import { typePhone } from '../../lib/phone.js';
import { curHostel, hsInitials, lastManager, rememberManager, savedStudent, saveStudent, setCurHostel } from '../../lib/hostels.js';
import '../welcome.css';
import './hostels.css';
import { useBack } from '../../lib/back.js';
import SiteFooter from '../../components/SiteFooter.jsx';
import { useFitStage } from '../../lib/fitStage.js';

// the beat ticks round the outer ring: angle and delay of each
const TICKS = [
  0.56, 1.06, 1.31, 1.25, 0.94, 0.16, 0.1, 0.35, 0.85, 1.34, 1.12, 1.06, 0.75, 0.45, 0.38, 0.16, 0.66, 1.15, 1.41, 1.34, 0.56, 0.26, 0.19, 0.45, 0.94, 0.96,
  1.22, 1.15, 0.85, 0.54, 0, 0.26, 0.75, 1.25, 1.5, 0.96, 0.66, 0.35, 0.29, 0.54,
];
// students going round the hostel app: outer ring, then the smaller inner ring
const OUTER = [
  ['AO', '#f08a24'],
  ['KA', 'linear-gradient(135deg, #d4af37, #e8c66a 45%, #9ea1a6)', '#1d1a12'],
  ['EM', '#1e8449'],
  ['YB', '#c2185b'],
  ['SA', '#0e6e8c'],
];
const INNER = [
  ['NY', '#d35400', 36],
  ['DK', '#2c3e50', 156],
  ['FQ', '#b7950b', 276],
];

// the tipped rings and their beat ticks (drawn twice: behind the phone, and the near half in front of it).
// Each ring sits in its own rocker, so the outer and inner rings slant opposite ways (turned each frame from HostelWelcome)
const rings = (k) => (
  <>
    <div className={'hsw-rock o ' + k}>
      <div className="hsw-tilt">
        <div className="hsw-ring r1" />
        <div className="hsw-ticks">
          {TICKS.map((d, i) => (
            <i key={i} style={{ '--a': i * 9 + 'deg', '--d': d + 's' }} />
          ))}
        </div>
      </div>
    </div>
    <div className={'hsw-rock i ' + k}>
      <div className="hsw-tilt">
        <div className="hsw-ring r2" />
      </div>
    </div>
  </>
);

// Hostels front page: what AGENTX Hostels is, then Find a hostel, List my hostel or Manage my hostel
export default function HostelWelcome() {
  const { user, signOut, loading } = useAuth();
  const nav = useNavigate();
  const say = useToast();
  const [menu, setMenu] = useState(false);
  // the picture group is 800 x 660 (the cards reach past the rings) before scaling; the top bar sits over the top of it side by side
  const fitRef = useFitStage({ w: 800, h: 660, top: 60, topNarrow: 0, min: 0.4, max: 1.15, wide: 0.98 });
  useBack(() => setMenu(false), menu); // phone Back closes the menu
  const [mine, setMine] = useState([]);

  // the hostels this account runs, for "Continue as"
  // the students' orbit in 3D: each frame places them round a tipped ellipse; near ones grow and pass in front of the phone.
  // The outer ring slants slowly up to 30° one way and back while the inner ring slants the opposite way
  const orb = useRef(null);
  useEffect(() => {
    const box = orb.current;
    if (!box) return;
    const rocks = [...box.querySelectorAll('.hsw-rock')].map((el) => ({ el, s: el.classList.contains('i') ? -1 : 1 }));
    const avs = [...box.querySelectorAll('.hsw-av3')].map((el) => ({
      el,
      s: el.classList.contains('sm') ? -1 : 1, // inner ring: slants the other way
      a0: (Number(el.dataset.a) * Math.PI) / 180,
      v: Number(el.dataset.v), // turns per lap time; minus goes the other way
      r: el.classList.contains('sm') ? 'var(--r2)' : 'var(--r)',
    }));
    const TILT = 0.42; // how flat the ring looks (1 = seen from straight above)
    const LAP = 26000; // ms for one lap of the outer ring
    const ROCK = 16000; // ms for one slow slant up and back
    const place = (t) => {
      const phi = ((30 * Math.PI) / 180) * Math.sin((2 * Math.PI * t) / ROCK); // the outer ring's slant now
      for (const k of rocks) k.el.style.rotate = ((k.s * phi * 180) / Math.PI).toFixed(3) + 'deg';
      for (const p of avs) {
        const th = p.a0 + (p.v * 2 * Math.PI * t) / LAP;
        const x = Math.cos(th),
          d = Math.sin(th); // -1 far side, 1 near side
        const k = (d + 1) / 2;
        // the spot on the flat ellipse, turned with its ring's slant
        const a = p.s * phi,
          y = d * TILT;
        const X = x * Math.cos(a) - y * Math.sin(a),
          Y = x * Math.sin(a) + y * Math.cos(a);
        p.el.style.transform = `translate(calc(${p.r} * ${X.toFixed(4)}), calc(${p.r} * ${Y.toFixed(4)})) scale(${(0.72 + 0.4 * k).toFixed(3)})`;
        p.el.style.opacity = (0.55 + 0.45 * k).toFixed(3);
        p.el.style.filter = d < -0.25 ? `blur(${((-d - 0.25) * 1.6).toFixed(2)}px)` : 'none';
        p.el.style.zIndex = d > 0 ? 4 : 1; // near: over the phone and the near rings
      }
    };
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return place(0); // still: spread round the ring
    let id,
      start = performance.now();
    const tick = (now) => {
      place(now - start);
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, []);

  useEffect(() => {
    if (!user) return setMine([]);
    api('/hostels/mine')
      .then((d) => {
        setMine(d.hostels);
        if (d.hostels.length) rememberManager(true);
      })
      .catch(() => setMine([]));
  }, [user]);

  // Homes / Hostels menu: the phone remembers the side
  // the same number's landlord or tenant account asks for its code first
  const toHomes = () => switchHomes(user, nav);
  // the hostel this phone last opened, for a signed-in manager
  const known = user && mine.length ? mine.find((x) => String(x.id) === curHostel()) || mine[0] : null;
  const manage = () => (known ? nav('/hostel') : nav('/hostels/sign-in'));
  const open = () => {
    setCurHostel(known.id);
    nav('/hostel');
  };
  const notYou = async () => {
    rememberManager(false);
    await signOut();
  };
  const first = user?.name.split(' ')[0] || '';

  // a student who used this phone: kept signed in → Continue as (or Your stay at, after leaving); not kept → Log in here
  const stu = known ? null : savedStudent();
  const contStudent = async () => {
    try {
      // still signed in on this phone: straight to the dashboard, no code
      if ((await api('/student/who')).signedIn) return nav('/hostels/student');
      const d = await api('/student/code', { method: 'POST', body: { mode: 'signin', phone: stu.phone } });
      say('We sent a 6-digit code to ' + typePhone(stu.phone) + '.');
      nav('/hostels/join', {
        state: { mode: 'signin', step: 2, cont: true, phone: stu.phone, devCode: d.devCode, terms: d.terms, sent: { to: d.to, via: d.via, way: d.way, other: d.other } },
      });
    } catch (e) {
      say(e.message);
    }
  };
  // forget the student on this phone
  const notYouStudent = (toSignIn) => {
    saveStudent(null);
    api('/student/logout', { method: 'POST' }).catch(() => {});
    if (toSignIn) nav('/hostels/join', { state: { mode: 'signin' } });
    else setMenu(false);
  };
  const [, redraw] = useState(0);

  return (
    <div className="hs-root">
      <div className="hsw">
        <div className="hsw-dots" />
        {/* logo, Homes/Hostels switch and Manager sign in */}
        <div className="hsw-top">
          <span className="wbrand">
            <span className="wlogo">
              <Logo />
            </span>
            <button className="wside" onClick={() => setMenu(true)} aria-label="Change between Homes and Hostels">
              <span>HOSTELS</span>
              <Icon name="next" size={12} />
            </button>
            {menu && (
              <>
                <span className="wsm-bg" onClick={() => setMenu(false)} />
                <span className="wsm" role="menu">
                  <small className="wsm-h">Switch to</small>
                  <button className="wsm-o" onClick={toHomes}>
                    <span className="wsm-ic">
                      <Icon name="home" />
                    </span>
                    <span className="wsm-t">
                      <b>AGENTX HOMES</b>
                      <small>Rooms and houses to rent</small>
                    </span>
                  </button>
                  <button className="wsm-o on hs" onClick={() => setMenu(false)}>
                    <span className="wsm-ic">
                      <Icon name="school" />
                    </span>
                    <span className="wsm-t">
                      <b>AGENTX HOSTELS</b>
                      <small>Student hostels near campus</small>
                    </span>
                    <Icon name="check" size={16} className="wsm-on" />
                  </button>
                </span>
              </>
            )}
          </span>
          <button className="hsw-signin" onClick={manage} disabled={loading}>
            <Icon name="login" size={12} />
            Manager sign in
          </button>
        </div>

        {/* the moving picture: a hostel app with students going round it, and booking cards popping out */}
        <div className="hsw-stage" aria-hidden="true" ref={fitRef}>
          {/* the phone, rings, students and cards: one group that grows and shrinks with the window (lib/fitStage.js) */}
          <div className="hsw-grp" data-fit>
          <div className="hsw-orb" ref={orb}>
            {/* the rings, tipped back so they look like a ring seen at an angle; the phone sits inside the inner ring */}
            {rings('back')}
            {/* the near half of both rings again, over the phone, so the rings pass in front of it */}
            <div className="hsw-front">{rings('front')}</div>
            {/* students going round it: bigger and in front of the phone at the near side, smaller and behind it at the far side */}
            {OUTER.map(([ini, bg, fg], i) => (
              <span key={ini} className="hsw-av hsw-av3" data-a={i * 72} data-v="1">
                <b style={{ background: bg, color: fg }}>{ini}</b>
              </span>
            ))}
            {INNER.map(([ini, bg, a]) => (
              <span key={ini} className="hsw-av hsw-av3 sm" data-a={a} data-v="-1.4">
                <b style={{ background: bg }}>{ini}</b>
              </span>
            ))}
            <div className="hsw-ph">
              <div className="hsw-ph-top">
                <span className="hsw-ph-logo">UH</span>
                <span className="hsw-ph-l">
                  <i />
                  <i />
                </span>
              </div>
              <div className="hsw-dial">
                <svg viewBox="0 0 80 80">
                  <defs>
                    <linearGradient id="hswGrad" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0" stopColor="#d4af37" />
                      <stop offset="1" stopColor="#9ea1a6" />
                    </linearGradient>
                  </defs>
                  <circle cx="40" cy="40" r="32" className="tr" />
                  <circle cx="40" cy="40" r="32" className="fg" />
                </svg>
                <span>
                  <b className="hsw-count" />
                  <small>beds filled</small>
                </span>
              </div>
              <div className="hsw-rows">
                <i />
                <i />
                <i />
              </div>
            </div>
          </div>
          <div className="hsw-card c1">
            <Icon name="user" />
            <span>
              <b>Bed request</b>
              <small>Kwadwo · 4 in a room</small>
            </span>
          </div>
          <div className="hsw-card c2">
            <span className="hsw-badge" style={{ background: 'linear-gradient(135deg, #d4af37, #e8c66a 45%, #9ea1a6)', color: '#1d1a12' }}>
              A1
            </span>
            <span>
              <b>Room A101 · Bed 4</b>
              <small>Given to Kwadwo</small>
            </span>
          </div>
          <div className="hsw-card c3">
            <Icon name="cash" />
            <span>
              <b>Part 1 paid</b>
              <small>GH₵2,100 by MoMo</small>
            </span>
          </div>
          <div className="hsw-card c4">
            <Icon name="bell" />
            <span>
              <b>Notice seen</b>
              <small>212 of 240 students</small>
            </span>
          </div>
          </div>
        </div>

        {/* white panel: the promise and the buttons */}
        <div className="hsw-panel">
          <h1>
            Find a bed. Run your hostel. Every <span style={{ color: '#f08a24' }}>semester</span>.
          </h1>
          <p>Student hostels near every campus, and one place for managers to run them.</p>
          <div className="hsw-btns">
            {/* while the sign-in check runs, the page shows at once and the buttons wait */}
            <button className="btn block hsw-pri" onClick={() => nav('/hostels/find')} disabled={loading}>
              {loading ? (
                'Please wait…'
              ) : (
                <>
                  <Icon name="search" /> Find a hostel
                </>
              )}
            </button>
            <div className="hsw-two">
              <button className="btn block hsw-sec" onClick={() => nav('/hostels/list')} disabled={loading}>
                {loading ? (
                  'Please wait…'
                ) : (
                  <>
                    <Icon name="plus" /> List my hostel
                  </>
                )}
              </button>
              <button className="btn block hsw-sec" onClick={manage} disabled={loading}>
                {loading ? (
                  'Please wait…'
                ) : (
                  <>
                    <Icon name="users" /> Manage my hostel
                  </>
                )}
              </button>
            </div>
            {/* a manager signed in here: Continue as; then a student who used this phone; a manager who signed out: Log in here; anyone else: Join here */}
            {loading ? (
              <span className="winv wwait" aria-hidden="true">
                <Icon name="mail" size={16} />
                <span>Received an invite from your hostel? Join here</span>
              </span>
            ) : known ? (
              <div className="hsw-me">
                <button className="winv hsw-cont" onClick={open}>
                  <span className="hs-ava">{hsInitials(user.name)}</span>
                  <span className="hs-grow">
                    Continue as <b>{first}</b>
                    <small>{known.name}</small>
                  </span>
                  <Icon name="next" size={16} />
                </button>
                <button className="hsw-notyou" onClick={notYou}>
                  Not you?
                </button>
              </div>
            ) : stu?.keep && !stu.left ? (
              <div className="hsw-me">
                <button className="winv hsw-cont" onClick={contStudent}>
                  <span className="hs-ava">{hsInitials(stu.name)}</span>
                  <span className="hs-grow">
                    Continue as <b>{stu.name.split(' ')[0]}</b>
                    <small>{stu.hostel}</small>
                  </span>
                  <Icon name="next" size={16} />
                </button>
                <button className="hsw-notyou" onClick={() => notYouStudent(true)}>
                  Not you?
                </button>
              </div>
            ) : stu?.keep && stu.left ? (
              <div className="hsw-me">
                <button className="winv hsw-cont" onClick={() => nav('/hostels/student')}>
                  <span className="hs-ava">{hsInitials(stu.name)}</span>
                  <span className="hs-grow">
                    Your stay at <b>{stu.hostel}</b>
                    <small>You left at the end of {stu.sem || 'the semester'} · tap for your receipts</small>
                  </span>
                  <Icon name="next" size={16} />
                </button>
                <button className="hsw-notyou" onClick={() => (notYouStudent(false), redraw((n) => n + 1))}>
                  Not you?
                </button>
              </div>
            ) : stu ? (
              <button className="winv" onClick={() => nav('/hostels/join', { state: { mode: 'signin' } })}>
                <Icon name="login" size={16} />
                <span>
                  Have a hostel? <b>Log in here</b>
                </span>
              </button>
            ) : !user && lastManager() ? (
              <button className="winv" onClick={() => nav('/hostels/sign-in')}>
                <Icon name="login" size={16} />
                <span>
                  Have a hostel? <b>Log in here</b>
                </span>
              </button>
            ) : (
              <button className="winv" onClick={() => nav('/hostels/join')}>
                <Icon name="mail" size={16} />
                <span>
                  Received an invite from your hostel? <b>Join here</b>
                </span>
              </button>
            )}
          </div>
          {/* About, FAQ, the policies and Contact */}
          <SiteFooter who="student" />
        </div>
      </div>
    </div>
  );
}

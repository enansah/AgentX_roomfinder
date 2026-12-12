import { useEffect, useState } from 'react';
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

// the beat ticks round the outer ring: angle and delay of each
const TICKS = [
  0.56, 1.06, 1.31, 1.25, 0.94, 0.16, 0.1, 0.35, 0.85, 1.34, 1.12, 1.06, 0.75, 0.45, 0.38, 0.16, 0.66, 1.15, 1.41, 1.34, 0.56, 0.26, 0.19, 0.45, 0.94, 0.96,
  1.22, 1.15, 0.85, 0.54, 0, 0.26, 0.75, 1.25, 1.5, 0.96, 0.66, 0.35, 0.29, 0.54,
];
// students going round the hostel app: outer ring, then the smaller inner ring
const OUTER = [
  ['AO', '#f08a24'],
  ['KA', '#6b3fa0'],
  ['EM', '#1e8449'],
  ['YB', '#c2185b'],
  ['SA', '#0e6e8c'],
];
const INNER = [
  ['NY', '#d35400', 36],
  ['DK', '#2c3e50', 156],
  ['FQ', '#b7950b', 276],
];

// Hostels front page: what AGENTX Hostels is, then Find a hostel, List my hostel or Manage my hostel
export default function HostelWelcome() {
  const { user, signOut, loading } = useAuth();
  const nav = useNavigate();
  const say = useToast();
  const [menu, setMenu] = useState(false);
  useBack(() => setMenu(false), menu); // phone Back closes the menu
  const [mine, setMine] = useState([]);

  // the hostels this account runs, for "Continue as"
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
      const d = await api('/student/code', { method: 'POST', body: { mode: 'signin', phone: stu.phone } });
      say('We sent a 6-digit code to ' + typePhone(stu.phone) + '.');
      nav('/hostels/join', { state: { mode: 'signin', step: 2, cont: true, phone: stu.phone, devCode: d.devCode, terms: d.terms } });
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
        <div className="hsw-stage" aria-hidden="true">
          <div className="hsw-orb">
            <div className="hsw-ring r1" />
            <div className="hsw-ring r2" />
            <div className="hsw-ticks">
              {TICKS.map((d, i) => (
                <i key={i} style={{ '--a': i * 9 + 'deg', '--d': d + 's' }} />
              ))}
            </div>
            <div className="hsw-spin a">
              {OUTER.map(([ini, bg], i) => (
                <span key={ini} className="hsw-av" style={{ transform: `rotate(${i * 72}deg) translateX(var(--r))` }}>
                  <b style={{ background: bg, transform: `rotate(-${i * 72}deg)` }}>{ini}</b>
                </span>
              ))}
            </div>
            <div className="hsw-spin b">
              {INNER.map(([ini, bg, a]) => (
                <span key={ini} className="hsw-av sm" style={{ transform: `rotate(${a}deg) translateX(var(--r2))` }}>
                  <b style={{ background: bg, transform: `rotate(-${a}deg)` }}>{ini}</b>
                </span>
              ))}
            </div>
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
            <span className="hsw-badge" style={{ background: '#6b3fa0' }}>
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
        </div>
      </div>
    </div>
  );
}

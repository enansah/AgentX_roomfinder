import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import Logo from '../components/Logo.jsx';
import Arcs from '../components/Arcs.jsx';
import { useAuth, hasRole, hasSide, lastTenant } from '../lib/auth.jsx';
import { api } from '../lib/api.js';
import JoinSheet from './tenant/JoinSheet.jsx';
import { getSide, setSide, sidePicked } from '../lib/hostels.js';
import Choose from './Choose.jsx';
import { toHostels } from '../lib/sides.js';
import ghana from '../assets/ghana.svg';
import roomPic from '../assets/welcome-room.svg';
import { useBack } from '../lib/back.js';
import SiteFooter from '../components/SiteFooter.jsx';
import { useFitStage } from '../lib/fitStage.js';

// Front page for people who are not signed in: what AGENTX is, then Find a room or the landlord side.
// Signed-in landlords go straight to their home page.
// join: opened from the SMS link (/join), so Join here starts open
export default function Welcome({ join = false }) {
  const { user, loading } = useAuth();
  const nav = useNavigate();
  const [menu, setMenu] = useState(false); // Homes / Hostels menu
  const fitRef = useFitStage({ min: 0.35 }); // the map and its cards grow and shrink together with the window
  useBack(() => setMenu(false), menu);
  const [joining, setJoining] = useState(join);
  const [house, setHouse] = useState('');
  const [picked, setPicked] = useState(sidePicked);

  // a signed-in tenant's room name, for "Continue as"
  const tenant = hasRole(user, 'tenant');
  useEffect(() => {
    if (tenant)
      api('/rent')
        .then((d) => setHouse(d.tenancy ? (d.tenancy.type ? d.tenancy.type + ' · ' + d.tenancy.area : d.tenancy.room) : ''))
        .catch(() => {});
  }, [tenant]);

  // this phone last used the Hostels side
  if (!join && getSide() === 'hostels') return <Navigate to="/hostels" replace />;
  // a landlord who entered the code on this side goes to their pages (signed in on Hostels only: the cover, until they sign in)
  if (!loading && user?.role === 'landlord' && hasSide(user, 'homes') && !join) return <Navigate to="/landlord" replace />;
  // first visit, signed out: Homes or Hostels
  if (!join && !user && !picked)
    return (
      <Choose
        onPick={(s) => {
          setSide(s);
          if (s === 'hostels') nav('/hostels', { replace: true });
          else setPicked(true);
        }}
      />
    );

  // the invite button: signed in as a tenant -> "Continue as", this phone's last tenant signed out -> "Log in here", anyone else -> "Join here"
  const last = !user && lastTenant();
  const joinHere = (
    <button className="hsw-notyou" onClick={() => setJoining(true)}>
      New invite? Join here
    </button>
  );

  return (
    <div className="welcome">
      {/* top half: moving teal background, Ghana with price tags, two floating cards */}
      <div className="wflow" ref={fitRef}>
        <Arcs />
        <div className="hsw-dots" />
        <div className="wtop">
          <span className="wbrand">
            <span className="wlogo">
              <Logo />
            </span>
            <button className="wside" onClick={() => setMenu(true)} aria-label="Change between Homes and Hostels">
              <span>HOMES</span>
              <Icon name="next" size={12} />
            </button>
            {menu && (
              <>
                <span className="wsm-bg" onClick={() => setMenu(false)} />
                <span className="wsm" role="menu">
                  <small className="wsm-h">Switch to</small>
                  <button className="wsm-o on" onClick={() => setMenu(false)}>
                    <span className="wsm-ic">
                      <Icon name="home" />
                    </span>
                    <span className="wsm-t">
                      <b>AGENTX HOMES</b>
                      <small>Rooms and houses to rent</small>
                    </span>
                    <Icon name="check" size={16} className="wsm-on" />
                  </button>
                  <button className="wsm-o hs" onClick={() => toHostels(user, nav)}>
                    <span className="wsm-ic">
                      <Icon name="school" />
                    </span>
                    <span className="wsm-t">
                      <b>AGENTX HOSTELS</b>
                      <small>Student hostels near campus</small>
                    </span>
                  </button>
                </span>
              </>
            )}
          </span>
          <Link className="wsignin" to="/sign-in">
            <Icon name="login" size={12} />
            Sign in
          </Link>
        </div>

        <div className="wstage" data-fit>
          <div className="wmap">
            <img src={ghana} alt="Map of Ghana" />
            <span className="wpin wp1">₵450 · Tamale</span>
            <span className="wpin wp2">₵600 · Kumasi</span>
            <span className="wpin wp3">₵350 · Madina</span>
            <span className="wdot" />
            <span className="wdot wd1" />
            <span className="wdot wd2" />
          </div>
          <div className="wfloat wcard">
            <img src={roomPic} alt="" />
            <span className="wcard-p">
              <b>GH₵900</b>
              <small>/month</small>
            </span>
            <small className="wcard-t">Self-contained · East Legon</small>
            <span className="wcard-v">
              <Icon name="shield" size={12} />
              Verified landlord
            </span>
          </div>
          <div className="wfloat wpaid">
            <span className="wpaid-ic">
              <Icon name="cash" size={16} />
            </span>
            <span>Rent paid · ₵600 by MoMo</span>
          </div>
        </div>
      </div>

      {/* white panel: the promise, who it's for (bigger screens) and the buttons, laid out like the Hostels cover */}
      <div className="wpanel">
        <h1 className="wh1">
          Find a room. Add a room. Collect <span>your rent</span>.
        </h1>
        <p className="wsub">One app for tenants and landlords in all 16 regions.</p>
        {/* who it's for: tablets and PCs only (phones keep the card short) */}
        <div className="wfor">
          <div className="wfor-t">
            <span className="wfor-h">
              <span className="wfor-ic">
                <Icon name="search" size={16} />
              </span>
              <b>For tenants</b>
            </span>
            <small>Verified rooms, no agent fees. Pay rent by MoMo.</small>
          </div>
          <div className="wfor-l">
            <span className="wfor-h">
              <span className="wfor-ic">
                <Icon name="cash" size={16} />
              </span>
              <b>For landlords</b>
            </span>
            <small>List rooms, track tenants, get paid with receipts.</small>
          </div>
        </div>
        <div className="wbtns">
          {/* while the sign-in check runs, the page shows at once and the buttons wait */}
          <button className="btn block wfind" onClick={() => nav('/rooms')} disabled={loading}>
            {loading ? (
              'Please wait…'
            ) : (
              <>
                <Icon name="search" /> Find a room
              </>
            )}
          </button>
          <div className="wland">
            <button className="btn block" onClick={() => nav('/landlord/join')} disabled={loading}>
              {loading ? (
                'Please wait…'
              ) : (
                <>
                  <Icon name="plus" /> Rent out a room
                </>
              )}
            </button>
            <button className="btn block" onClick={() => nav('/sign-in?next=/landlord')} disabled={loading}>
              {loading ? (
                'Please wait…'
              ) : (
                <>
                  <Icon name="cash" /> Manage my rent
                </>
              )}
            </button>
          </div>
          {loading ? (
            <span className="winv wwait" aria-hidden="true">
              <Icon name="mail" size={16} />
              <span>Got an invite from your landlord? Join here</span>
            </span>
          ) : tenant ? (
            <div className="hsw-me">
              <button className="winv wj-cont" onClick={() => nav('/rent')}>
                <span className="wj-ava">
                  {user.name
                    .split(' ')
                    .map((w) => w[0])
                    .slice(0, 2)
                    .join('')
                    .toUpperCase()}
                </span>
                <span className="wj-grow">
                  <span>
                    Continue as <b>{user.name.split(' ')[0]}</b>
                  </span>
                  <small>{house || 'My rent'}</small>
                </span>
                <Icon name="next" size={16} />
              </button>
              {joinHere}
            </div>
          ) : last ? (
            <div className="hsw-me">
              <button className="winv" onClick={() => nav('/sign-in?next=/rent')}>
                <Icon name="login" size={16} />
                <span>
                  Already joined from an invite? <b>Log in here</b>
                </span>
              </button>
              {joinHere}
            </div>
          ) : (
            <button className="winv" onClick={() => setJoining(true)}>
              <Icon name="mail" size={16} />
              <span>
                Got an invite from your landlord? <b>Join here</b>
              </span>
            </button>
          )}
        </div>
        {/* About, FAQ, the policies and Contact */}
        <SiteFooter />
      </div>

      {joining && <JoinSheet onClose={() => (setJoining(false), join && nav('/', { replace: true }))} />}
    </div>
  );
}

import { useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import Icon from '../../components/Icon.jsx';
import Logo from '../../components/Logo.jsx';
import SiteFooter from '../../components/SiteFooter.jsx';
import { RatingBadge } from '../../components/Reviews.jsx';
import { api } from '../../lib/api.js';
import { money } from '../../lib/rooms.js';
import { HS_DIR, hsInitials } from '../../lib/hostels.js';
import { NEAR, named } from '../../lib/nearSchools.js';
import '../welcome.css';
import './hostels.css';

const FIRST = 30; // hostels not on AGENTX shown before "Show all"
const spot = (campus) => HS_DIR.find((c) => c.name === campus);

// Hostels near one school (/hostels/near/knust): AGENTX hostels first, then the others by name. No sign-in.
export default function NearSchool() {
  const { school } = useParams();
  const here = useLocation();
  const nav = useNavigate();
  const S = NEAR.find((s) => s.slug === school);
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [allOf, setAllOf] = useState(''); // the school whose whole list is open

  const load = () => {
    setErr('');
    api('/hostels/find')
      .then(setData)
      .catch((e) => setErr(e.message));
  };
  useEffect(load, []);
  useEffect(() => {
    if (!S) return;
    window.scrollTo(0, 0);
    document.title = 'Hostels near ' + S.name + ' · AgentX Rent';
    return () => {
      document.title = 'AgentX Rent: Rooms and hostels in Ghana';
    };
  }, [S]);

  // a school without its own page: the normal hostel search
  if (!S) return <Navigate to="/hostels/find" replace />;

  const ours = (data?.hostels || []).filter((h) => h.campus === S.campus);
  const near = (data?.places || []).filter((p) => p[4].includes(S.campus)).map(([id, name]) => ({ id, name }));
  const others = near.filter((p) => named(p.name));
  const noName = near.length - others.length; // on the map only
  const total = ours.length + others.length;
  const shown = allOf === S.slug ? others : others.slice(0, FIRST);
  // the other schools, nearest first
  const at = spot(S.campus);
  const far = (s) => Math.hypot(spot(s.campus).lat - at.lat, spot(s.campus).lng - at.lng);
  const schools = NEAR.filter((s) => s !== S).sort((a, b) => far(a) - far(b));
  // hostel search, open at this school (and on one hostel, if given)
  const toMap = (place) =>
    nav('/hostels/find', {
      state: { back: here.pathname, near: S.campus, place },
    });

  return (
    <div className="ip">
      <header className="ip-top">
        <div className="ip-bar">
          <Link to="/" className="ip-logo" aria-label="AGENTX home">
            <Logo />
          </Link>
          <Link to="/hostels" className="ip-open">
            Open AGENTX
            <Icon name="next" size={11} />
          </Link>
        </div>
        <div className="ip-head">
          <h1>Hostels near {S.name}</h1>
          <p>
            {data ? total + (total === 1 ? ' hostel' : ' hostels') + ' near ' + (S.full || S.name) + '. ' : ''}
            Look around first. No sign-in needed.
          </p>
          <button className="btn nr-map" onClick={() => toMap()}>
            <Icon name="map" size={18} /> See on the map
          </button>
        </div>
      </header>

      <main className="ip-main">
        {err && (
          <p className="err">
            {err}{' '}
            <button className="btn sec sm" onClick={load}>
              Try again
            </button>
          </p>
        )}

        {/* hostels on AGENTX: fee and free beds */}
        {data && (
          <section>
            <h2 className="nr-h">On AGENTX</h2>
            {!ours.length && <p className="nr-none">No hostel near {S.name} has joined AGENTX yet. The ones below are nearby.</p>}
            <div className="nr-list">
              {ours.map((h) => {
                const free = h.types.reduce((n, t) => n + t.free, 0);
                return (
                  <Link key={h.id} to={'/h/' + h.slug} state={{ back: here.pathname, bg: here }} className="nr-row" style={{ '--hc': h.color }}>
                    {h.logo_url ? <img className="hs-logo" src={h.logo_url} alt="" /> : <span className="hs-logo">{hsInitials(h.name)}</span>}
                    <span className="nr-t">
                      <b>{h.name}</b>
                      <RatingBadge rating={h.rating} />
                      {h.types.length > 0 && <small>From {money(Math.min(...h.types.map((t) => t.fee)))} a semester</small>}
                    </span>
                    <span className={'hs-chip' + (free > 0 ? ' ok' : '')}>{free > 0 ? free + (free === 1 ? ' bed free' : ' beds free') : 'Full'}</span>
                  </Link>
                );
              })}
            </div>
          </section>
        )}

        {/* the other hostels: names only, each opens on the map */}
        {others.length > 0 && (
          <section>
            <h2 className="nr-h">Not on AGENTX yet ({others.length})</h2>
            <p className="nr-none">
              Names and places from OpenStreetMap, no prices or beds. Tap one to see it on the map.
              {noName > 0 && ' ' + noName + ' more with no name are on the map too.'}
            </p>
            <div className="nr-list two">
              {shown.map((p) => (
                <button key={p.id} className="nr-row sm" onClick={() => toMap(p.id)}>
                  <Icon name="pin" size={16} />
                  <span className="nr-t">{p.name}</span>
                  <Icon name="next" size={14} />
                </button>
              ))}
            </div>
            {shown.length < others.length && (
              <button className="btn sec nr-all" onClick={() => setAllOf(S.slug)}>
                Show all {others.length}
              </button>
            )}
          </section>
        )}

        <NearLinks title="Hostels near other schools" list={schools} />
      </main>
      <SiteFooter className="ip-foot" who="student" />
    </div>
  );
}

// links to the school pages (also at the end of the hostel search's list)
export function NearLinks({ title, list = NEAR }) {
  return (
    <section>
      <h2 className="nr-h">{title}</h2>
      <nav className="nr-links" aria-label={title}>
        {list.map((s) => (
          <Link key={s.slug} to={'/hostels/near/' + s.slug}>
            {s.name}
          </Link>
        ))}
      </nav>
    </section>
  );
}

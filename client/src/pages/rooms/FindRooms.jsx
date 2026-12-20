import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, Outlet, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import Icon from '../../components/Icon.jsx';
import ClearX from '../../components/ClearX.jsx';
import { rank, didYouMean } from '../../lib/guess.js';
import Logo from '../../components/Logo.jsx';
import PhotoSlider from '../../components/PhotoSlider.jsx';
import RoomArt from '../../components/RoomArt.jsx';
import RoomsMap from '../../components/RoomsMap.jsx';
import { useMapDark } from '../../lib/mapTheme.js';
import ShareBox from '../../components/ShareBox.jsx';
import { RatingBadge } from '../../components/Reviews.jsx';
import { api } from '../../lib/api.js';
import { useToast } from '../../lib/toast.jsx';
import { useAuth, hasRole } from '../../lib/auth.jsx';
import { TYPE_COLOR, money, roomFacts } from '../../lib/rooms.js';
import { months } from '../../lib/roomForm.js';
import { CAPITALS, F0, REGION_MID, REGION_NAMES, TYPES, countText, filterCount, googleDir, isShut, savedIds, toggleSaved, tripTime, visibleRooms } from '../../lib/find.js';
import { AiBox, FilterSheet, ListSheet, RegionSheet } from './FindSheets.jsx';
import { useFabDrag } from '../../lib/fabDrag.js';
import WhoSheet from './WhoSheet.jsx';

// "6 months advance · Landlord lives elsewhere"
const advLine = (r) => months(r.advance_months) + ' advance · ' + (r.landlord_on_site ? 'Landlord lives here' : 'Landlord lives elsewhere');

// the middle of some rooms (where a searched town's pin goes)
const midOf = (rs) => [rs.reduce((t, r) => t + r.lat, 0) / rs.length, rs.reduce((t, r) => t + r.lng, 0) / rs.length];

// Find a room: search bar, choice buttons and the map of Ghana. A room's page opens over it.
export default function FindRooms() {
  const nav = useNavigate();
  // Ask AI button: drag it anywhere on the map; a tap still opens it
  const aiFab = useFabDrag('ai-rooms');
  const say = useToast();
  const { user } = useAuth();
  const { id: openId } = useParams();
  const [all, setAll] = useState(null); // every live room (null while loading)
  const [error, setError] = useState('');
  const [place, setPlace] = useState({ region: '', area: '' });
  const [f, setF] = useState(F0);
  const [q, setQ] = useState('');
  const [selId, setSelId] = useState(null);
  const [sheet, setSheet] = useState(''); // 'region' | 'budget' | 'filters' | 'list' | 'ai' | 'share'
  const [listOpen, setListOpen] = useState(true); // side list on PCs
  const [saved, setSaved] = useState(savedIds);
  const [me, setMe] = useState(null); // [lat, lng] once the tenant shares their location
  const [route, setRoute] = useState(null); // { km, min, line, roomId }
  const [sat, setSat] = useState(false); // satellite map
  const [mapDark, flipMap] = useMapDark(); // the map's own light or dark look
  const [found, setFound] = useState(null); // the searched place: its pin and name on the map
  const [fit, setFit] = useState(0); // All of Ghana: zoom out again even if no region was picked
  const [typeOpen, setTypeOpen] = useState(false); // the map key's four room types showing
  // the room types fold back in on a tap anywhere else, or Esc
  useEffect(() => {
    if (!typeOpen) return;
    const out = (e) => !e.target.closest?.('.tkey') && setTypeOpen(false);
    const esc = (e) => e.key === 'Escape' && setTypeOpen(false);
    document.addEventListener('pointerdown', out);
    document.addEventListener('keydown', esc);
    return () => (document.removeEventListener('pointerdown', out), document.removeEventListener('keydown', esc));
  }, [typeOpen]);
  const [routing, setRouting] = useState(false);

  // load the rooms once
  const load = useCallback(() => {
    setError('');
    api('/rooms')
      .then((d) => setAll(d.rooms))
      .catch((e) => setError(e.message));
  }, []);
  useEffect(load, [load]);

  const rooms = useMemo(() => all || [], [all]);

  // "New rooms" alerts: the areas I saved (signed in), and the bell that saves the area on the map
  const [myAreas, setMyAreas] = useState([]);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (user)
      api('/account/areas')
        .then((d) => setMyAreas(d.areas))
        .catch(() => {});
  }, [user]);
  const areaSaved = myAreas.some((a) => a.region === place.region && (a.area || '').toLowerCase() === (place.area || '').toLowerCase());
  // a renter with no account makes one here (the same pop-up as calling a landlord), then the alert turns on
  const [who, setWho] = useState(false);
  const [notifyNext, setNotifyNext] = useState(false);
  const notifyHere = async () => {
    if (!user) return (setNotifyNext(true), setWho(true));
    const inArea = rooms.filter((r) => r.region === place.region && (!place.area || r.area === place.area));
    const at = found?.at || (inArea.length ? midOf(inArea) : null);
    setSaving(true);
    try {
      const d = await api('/account/areas', {
        method: 'POST',
        body: { region: place.region, area: place.area, lat: at?.[0], lng: at?.[1], maxPrice: f.budget || null, type: f.type || null },
      });
      setMyAreas(d.areas);
      say(
        "We'll tell you about new " +
          (f.type ? f.type.toLowerCase() + 's' : 'rooms') +
          ' in ' +
          (place.area || place.region + ' Region') +
          (f.budget ? ' up to GH₵' + Number(f.budget).toLocaleString('en-GB') : '') +
          '. Manage this in Account > Notifications.',
      );
    } catch (e) {
      say(e.message);
    } finally {
      setSaving(false);
    }
  };
  // "Create an account > Find a room" on the Sign in page lands here (?join=1): open the renter pop-up
  const [jsp, setJsp] = useSearchParams();
  useEffect(() => {
    if (jsp.get('join') !== '1') return;
    setJsp({}, { replace: true });
    if (!user) setWho(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jsp]);
  // signed in from the pop-up: finish turning the alert on for the same area and filters
  useEffect(() => {
    if (user && notifyNext) {
      setNotifyNext(false);
      notifyHere();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, notifyNext]);
  const shown = useMemo(() => visibleRooms(rooms, { ...place, f }), [rooms, place, f]);
  const count = countText(shown.length);
  const placeText = place.area || (place.region ? place.region + ' Region' : 'All of Ghana');
  const sel = selId ? rooms.find((r) => String(r.id) === String(selId)) : null;
  const fCount = filterCount(f);

  // pick a region (and town); clears the chosen room and any route
  const zoomTo = (region, area = '', keepSheet = false, selectId = null) => {
    setPlace({ region, area });
    setSelId(selectId);
    setRoute(null);
    setFound(null);
    setQ('');
    if (!keepSheet) setSheet('');
  };
  const setFilter = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const save = (id) => {
    const on = toggleSaved(id);
    setSaved(savedIds());
    say(on ? 'Saved. Find it again on this phone.' : 'Removed from saved rooms.');
  };
  const openRoom = (id) => nav('/rooms/' + id);

  // search box suggestions: regions, towns and GPS addresses, closest first; small spelling slips still match
  const suggest = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (s.length < 2) return null;
    const areas = [...new Set(rooms.map((r) => r.area + '|' + r.region))].map((x) => x.split('|'));
    const places = [
      ...areas.map(([a, r]) => ({ icon: 'pin', label: a, sub: r + ' Region', text: a, pick: () => (zoomTo(r, a), setFound({ at: midOf(rooms.filter((x) => x.area === a && x.region === r)), label: a })) })),
      ...REGION_NAMES.map((n) => ({ icon: 'map', label: n + ' Region', sub: 'Capital: ' + CAPITALS[n], text: n + ' ' + CAPITALS[n], pick: () => (zoomTo(n), setFound({ at: REGION_MID[n], label: n + ' Region' })) })),
    ];
    const gps = rooms
      .filter((r) => (r.gps_address || '').toLowerCase().startsWith(s.replace(/\s/g, '')))
      .map((r) => ({ icon: 'home', label: r.gps_address, sub: r.type + ' · ' + r.area, pick: () => (zoomTo(r.region, '', false, r.id), setFound({ at: [r.lat, r.lng], label: r.gps_address })) }));
    const list = [...rank(q, places, (p) => p.text), ...gps].slice(0, 6);
    // nothing matched: guess the place they meant
    list.guess = list.length ? '' : didYouMean(q, [...areas.map(([a]) => a), ...REGION_NAMES, ...REGION_NAMES.map((n) => CAPITALS[n])]);
    return list;
  }, [q, rooms]); // eslint-disable-line react-hooks/exhaustive-deps

  // where the tenant is (asks the phone for permission)
  const locate = () =>
    new Promise((ok, no) => {
      if (!navigator.geolocation) return no(new Error('no location'));
      navigator.geolocation.getCurrentPosition((p) => ok([p.coords.latitude, p.coords.longitude]), no, { enableHighAccuracy: true, timeout: 10000 });
    });

  // Rooms near me: open the region you're in and centre the map on you
  const nearMe = async () => {
    try {
      const at = await locate();
      const nearest = REGION_NAMES.map((n) => [n, (REGION_MID[n][0] - at[0]) ** 2 + (REGION_MID[n][1] - at[1]) ** 2]).sort((a, b) => a[1] - b[1])[0][0];
      const byRoom = rooms.map((r) => [r.region, (r.lat - at[0]) ** 2 + (r.lng - at[1]) ** 2]).sort((a, b) => a[1] - b[1])[0];
      zoomTo(byRoom && byRoom[1] < 0.05 ? byRoom[0] : nearest);
      setMe(at);
    } catch {
      say('Turn on location for AGENTX to see rooms near you.');
    }
  };

  // Directions: draw the road route from the tenant to the room; Google Maps if we can't
  const directions = async (r) => {
    setRouting(true);
    try {
      const at = await locate();
      const d = await api(`/route?from=${at[0].toFixed(5)},${at[1].toFixed(5)}&to=${r.lat},${r.lng}`);
      setMe(at);
      setRoute({ ...d, roomId: r.id });
    } catch (e) {
      if (e?.code === 1 || e?.message === 'no location') say('Turn on location to see the way here. Opening Google Maps.');
      window.open(googleDir(r), '_blank', 'noreferrer');
    } finally {
      setRouting(false);
    }
  };

  // Describe your room: use the filters the words picked
  const applyAi = (ai) => {
    setF(ai.f);
    setPlace({ region: ai.region, area: ai.area });
    setSelId(null);
    setRoute(null);
  };

  const row = (r) => <RoomRow key={r.id} r={r} saved={saved.includes(String(r.id))} onOpen={() => openRoom(r.id)} onSave={() => save(r.id)} />;
  const routeRoom = route ? rooms.find((r) => r.id === route.roomId) : null;

  return (
    <div className={'fx' + (listOpen ? '' : ' listshut')}>
      {/* top bar: back, logo, search and near me, then the choice buttons (AI is the round button on the map) */}
      <header className="xhead">
        <div className="xh-top">
          {/* signed-in tenants have the menu instead of a way back to the start */}
          {!hasRole(user, 'tenant') && (
            <Link className="xback" to="/" aria-label="Back to the start" title="Back">
              <Icon name="back" size={18} />
            </Link>
          )}
          <span className="xh-logo">
            <Logo />
          </span>
          <span className="xh-tag">Your Tailored Rent</span>
        </div>
        <div className="xh-search">
          <label className="xh-in">
            <Icon name="search" />
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Area, town or GPS address" aria-label="Search" />
            <ClearX value={q} onClear={() => setQ('')} />
          </label>
          <button className="ib dk" onClick={nearMe} aria-label="Rooms near me">
            <Icon name="locate" />
          </button>
          {suggest && (
            <div className="xh-sug">
              {suggest.map((s) => (
                <button key={s.icon + s.label} onClick={s.pick}>
                  <span className="xh-sic">
                    <Icon name={s.icon} size={16} />
                  </span>
                  <span className="xh-st">
                    <b>{s.label}</b>
                    <small>{s.sub}</small>
                  </span>
                </button>
              ))}
              {!suggest.length &&
                (suggest.guess ? (
                  <button className="xh-dym" onClick={() => setQ(suggest.guess)}>
                    <span className="xh-sic">
                      <Icon name="search" size={16} />
                    </span>
                    <span className="xh-st">
                      <b>Did you mean {suggest.guess}?</b>
                      <small>Tap to search for it</small>
                    </span>
                  </button>
                ) : (
                  <div className="xh-none">No result found</div>
                ))}
            </div>
          )}
        </div>
        <div className="xh-chips">
          <button className={'chip' + (place.region ? ' on' : '')} onClick={() => setSheet('region')}>
            <Icon name="pin" size={16} /> {place.area || place.region || 'All 16 regions'}
          </button>
          {/* once a region or area is picked: get a phone alert when new rooms are listed here */}
          {place.region && (
            <button
              className={'chip fx-notify' + (areaSaved ? ' on' : '')}
              onClick={notifyHere}
              disabled={saving}
              aria-label={areaSaved ? 'Alerts on for new rooms here. Tap to update them with your budget and type' : 'Notify me of new rooms here'}
              title="Notify me of new rooms here"
            >
              <Icon name="bell" size={16} /> {areaSaved ? 'Alerts on' : 'Notify me'}
            </button>
          )}
          <button className={'chip' + (f.budget ? ' on' : '')} onClick={() => setSheet('budget')}>
            <Icon name="cash" size={16} /> {f.budget ? 'Up to ₵' + Number(f.budget).toLocaleString('en-GB') + '/mo' : 'Budget'}
          </button>
          <button className={'chip' + (fCount ? ' on' : '')} onClick={() => setSheet('filters')}>
            <Icon name="filter" size={16} /> Filters {fCount ? '(' + fCount + ')' : ''}
          </button>
        </div>
      </header>

      {/* PCs: the rooms list beside the map */}
      <aside className="sidelist" aria-label="Rooms list">
        <div className="sl-head">
          <div className="grow">
            <b>{count}</b>
            <small>{placeText}</small>
          </div>
          <button className="ib gh" onClick={() => setListOpen(false)} aria-label="Hide the rooms list" title="Hide the rooms list">
            <Icon name="close" />
          </button>
        </div>
        <div className="sl-body">
          {all && !shown.length && <NoRooms />}
          {shown.map(row)}
        </div>
      </aside>

      <div className="mapbox">
        <RoomsMap
          rooms={shown}
          all={rooms}
          region={place.region}
          area={place.area}
          selId={selId}
          onRegion={(n) => zoomTo(n)}
          onPick={(id) => {
            setSelId(id);
            setRoute(null);
          }}
          onTap={() => setSelId(null)}
          route={route}
          me={me}
          sat={sat}
          dark={mapDark}
          found={found}
          fit={fit}
        />

        {/* map key: one Room type button; it opens the four types (tap one to show only that type, again to show all) */}
        {/* --d: letters in the count ("1 room"), so on PCs the key sits just past the Rooms list button */}
        <div className={'tkey' + (typeOpen ? ' open' : '')} style={{ '--d': count.length }}>
          {(() => {
            const cur = TYPES.find((t) => t.v === f.type);
            return (
              <button
                className="tk-main"
                onClick={() => setTypeOpen((o) => !o)}
                aria-expanded={typeOpen}
                aria-label={typeOpen ? 'Close room types' : 'Room type'}
                style={cur ? { background: TYPE_COLOR[cur.v], color: '#fff' } : undefined}
              >
                {/* while the types are open it shrinks to its arrow, so all four fit in one row */}
                {!typeOpen && (cur ? <span className="dot" style={{ background: '#fff' }} /> : <Icon name="home" size={14} />)}
                {!typeOpen && (cur ? cur.short : 'Room type')}
                <Icon name="down" size={14} />
              </button>
            );
          })()}
          {typeOpen &&
            TYPES.map((t, i) => {
              const on = f.type === t.v;
              return (
                <button
                  key={t.v}
                  className="tk-opt"
                  onClick={() => (setFilter('type', on ? '' : t.v), setTypeOpen(false))}
                  style={{ ...(on && { background: TYPE_COLOR[t.v], color: '#fff' }), animationDelay: i * 50 + 'ms' }}
                  aria-pressed={on}
                >
                  <span className="dot" style={{ background: on ? '#fff' : TYPE_COLOR[t.v] }} />
                  {t.short}
                </button>
              );
            })}
        </div>
        {/* top right: the map's light / dark look next to All of Ghana, and the Map / Satellite switch under them */}
        <div className="map-tr">
          <div className="map-tr-row">
            {/* satellite photos have no light or dark look */}
            {!sat && (
              <button className="btn sec sm allgh" onClick={flipMap} aria-label={mapDark ? 'Light map' : 'Dark map'} title={mapDark ? 'Light map' : 'Dark map'}>
                <Icon name={mapDark ? 'sun' : 'moon'} size={16} />
              </button>
            )}
            <button className="btn sec sm allgh" onClick={() => (zoomTo(''), setFit((n) => n + 1))} aria-label="Show all of Ghana" title="All of Ghana">
              <Icon name="globe" size={16} />
            </button>
          </div>
          <button
            className="btn sec sm allgh"
            onClick={() => setSat((s) => !s)}
            aria-pressed={sat}
            aria-label={sat ? 'Street map' : 'Satellite view'}
            title={sat ? 'Street map' : 'Satellite view'}
          >
            <Icon name={sat ? 'map' : 'layers'} size={16} />
          </button>
        </div>

        {/* loading and errors */}
        {!all && !error && <div className="fx-msg">Loading rooms…</div>}
        {error && (
          <div className="fx-msg">
            {error}{' '}
            <button className="link-btn" onClick={load}>
              Try again
            </button>
          </div>
        )}

        {/* phones and tablets: open the list; PCs: bring the side list back */}
        {all && !sel && !route && (
          <button className="btn dark listbtn" onClick={() => setSheet('list')}>
            <Icon name="list" size={16} /> List · {count}
          </button>
        )}
        <button className="pclist" onClick={() => setListOpen(true)} aria-label="Show the rooms list">
          <Icon name="list" size={16} />
          Rooms list<span>{count}</span>
        </button>
        {/* Ask AI: describe the room in your own words (same round button and chat pop-up as the Hostels map) */}
        {!sel && !route && sheet !== 'ai' && (
          <button className="fx-ai-fab" {...aiFab} onClick={() => setSheet('ai')} aria-label="Ask AI: describe your room" title="Ask AI">
            <Icon name="ai" size={22} />
          </button>
        )}
        {sheet === 'ai' && !sel && !route && <AiBox rooms={rooms} onApply={applyAi} onClose={() => setSheet('')} />}

        {/* the room picked on the map */}
        {sel && !route && (
          <SelCard
            r={sel}
            saved={saved.includes(String(sel.id))}
            busy={routing}
            onClose={() => setSelId(null)}
            onOpen={() => openRoom(sel.id)}
            onDir={() => directions(sel)}
            onSave={() => save(sel.id)}
            onShare={() => setSheet('share')}
          />
        )}

        {/* the road route to a room */}
        {route && routeRoom && <RouteCard route={route} r={routeRoom} onClose={() => setRoute(null)} onOpen={() => openRoom(routeRoom.id)} />}
      </div>

      {/* pop-ups */}
      {who && (
        <WhoSheet
          title={notifyNext ? 'Get alerts for new rooms' : 'Create your renter account'}
          perk={notifyNext ? 'Alerts when new rooms are listed in ' + (place.area || place.region + ' Region') : 'Free in-app call and chat with landlords'}
          onClose={() => (setWho(false), setNotifyNext(false))}
          onDone={() => setWho(false)}
        />
      )}
      {sheet === 'region' && <RegionSheet rooms={rooms} place={place} count={count} onPick={zoomTo} onClose={() => setSheet('')} />}
      {(sheet === 'budget' || sheet === 'filters') && (
        <FilterSheet budget={sheet === 'budget'} f={f} setFilter={setFilter} count={count} onClear={() => setF(F0)} onClose={() => setSheet('')} />
      )}
      {sheet === 'list' && <ListSheet shown={shown} all={all} count={count} placeText={placeText} row={row} onClear={() => setF(F0)} onClose={() => setSheet('')} />}
      {sheet === 'share' && sel && (
        <ShareBox
          title="Share this room"
          text={`${sel.type} in ${sel.area} · ${money(sel.price)} a month, on AGENTX.`}
          url={`${window.location.origin}/rooms/${sel.id}`}
          onClose={() => setSheet('')}
        />
      )}

      {/* a room's own page */}
      {openId && <Outlet context={{ saved, onSave: save, onDir: (r) => directions(r) }} />}
    </div>
  );
}

// nothing matches the filters
function NoRooms() {
  return (
    <div className="noroom">
      <b>No rooms match</b>Try a bigger budget or fewer filters.
    </div>
  );
}

// a room in the list: photo, price, type and area, facts, availability, region and GPS
export function RoomRow({ r, saved, onOpen, onSave, plain = false }) {
  const shut = isShut(r);
  const total = r.rooms_count || 1;
  const used = Math.min(total, r.rented || 0);
  return (
    <div className="rrow-w">
      <button className={'row' + (shut ? ' taken' : '')} onClick={onOpen}>
        {r.pics?.[0] ? <img src={r.pics[0]} alt="" /> : <RoomArt type={r.type} className="row-art" />}
        <span className="row-t">
          <span>
            <b className="row-p">{money(r.price)}</b>
            <span className="row-m">/month</span>
            {r.boosted && !shut && (
              <span className="top-tag">
                <Icon name="up" size={12} />
                Top
              </span>
            )}
            <RatingBadge rating={r.rating} className="row-rt" />
          </span>
          <span className="row-ty">
            <span className="dot" style={{ background: TYPE_COLOR[r.type] }} />
            {r.type} · {r.area}
          </span>
          <span className="facts">{roomFacts(r)}</span>
          {(shut || (total > 1 && used > 0)) && <span className={'avail' + (shut ? ' off' : '')}>{shut ? 'Taken' : `${total - used} of ${total} left`}</span>}
          <span className="row-g">
            {r.region} Region{plain ? '' : ' · ' + r.gps_address}
          </span>
        </span>
      </button>
      {/* plain (Saved rooms): no heart, and the region without the GPS address, as in the prototype */}
      {!plain && (
        <button className={'ib row-sv' + (saved ? ' on' : '')} onClick={onSave} aria-label="Save room" aria-pressed={saved}>
          <Icon name="heart" size={16} />
        </button>
      )}
    </div>
  );
}

// the card at the bottom when a price tag is tapped
function SelCard({ r, saved, busy, onClose, onOpen, onDir, onSave, onShare }) {
  const shut = isShut(r);
  const total = r.rooms_count || 1;
  const used = Math.min(total, r.rented || 0);
  return (
    <div className="selcard">
      <div className="sc-top">
        {r.pics?.length ? <PhotoSlider urls={r.pics} className="sel-sl" /> : <RoomArt type={r.type} className="sel-sl sel-art" />}
        <div className="sc-t">
          <div>
            <b className="sc-p">{money(r.price)}</b>
            <span className="row-m">/month</span>
            <RatingBadge rating={r.rating} className="row-rt" />
          </div>
          <div className="row-ty">
            <span className="dot" style={{ background: TYPE_COLOR[r.type] }} />
            {r.type} · {r.area}
          </div>
          <div className="facts">{roomFacts(r)}</div>
          {(shut || (total > 1 && used > 0)) && <span className={'avail' + (shut ? ' off' : '')}>{shut ? 'Taken' : `${total - used} of ${total} left`}</span>}
          <div className="sc-adv">{advLine(r)}</div>
        </div>
        <button className="ib gh sc-x" onClick={onClose} aria-label="Close">
          <Icon name="close" size={16} />
        </button>
      </div>
      <div className="sc-btns">
        <button className="btn pri grow" onClick={onOpen}>
          View room
        </button>
        <button className="btn sec sc-dir" onClick={onDir} disabled={busy} aria-label="Directions">
          <Icon name="directions" size={16} /> <span>{busy ? 'Finding…' : 'Directions'}</span>
        </button>
        <button className={'btn sec sc-ib' + (saved ? ' on' : '')} onClick={onSave} aria-label="Save room" aria-pressed={saved}>
          <Icon name="heart" />
        </button>
        <button className="ib sc-ib" onClick={onShare} aria-label="Share room">
          <Icon name="share" />
        </button>
      </div>
    </div>
  );
}

// the road route: time and distance, Google Maps for turn-by-turn, and close
function RouteCard({ route, r, onClose, onOpen }) {
  const walk = route.km <= 3 ? Math.max(1, Math.round((route.km / 4.8) * 60)) : 0;
  return (
    <div className="selcard rcard">
      <div className="sc-top">
        <span className="rc-ic">
          <Icon name="directions" />
        </span>
        <div className="sc-t">
          <b className="sc-p">
            {tripTime(route.min)} <span className="row-m">by road · {route.km} km</span>
          </b>
          <div className="row-ty">
            <span className="dot" style={{ background: TYPE_COLOR[r.type] }} />
            To {r.type.toLowerCase()} · {r.area}
          </div>
          {walk > 0 && <div className="sc-adv">About {walk} min on foot</div>}
        </div>
        <button className="ib gh sc-x" onClick={onClose} aria-label="Close directions">
          <Icon name="close" size={16} />
        </button>
      </div>
      <div className="sc-btns">
        <a className="btn pri grow" href={googleDir(r)} target="_blank" rel="noreferrer">
          <Icon name="pin" size={16} /> See on Google Maps
        </a>
        <button className="btn sec" onClick={onOpen}>
          View room
        </button>
      </div>
    </div>
  );
}

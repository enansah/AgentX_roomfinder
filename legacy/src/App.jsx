import { useCallback, useEffect, useMemo, useState } from 'react';
import MapView from './components/MapView.jsx';
import { RoomPreview, RoomRow } from './components/RoomCard.jsx';
import RoomDetail from './components/RoomDetail.jsx';
import FilterSheet from './components/FilterSheet.jsx';
import ReportDialog from './components/ReportDialog.jsx';
import LandlordPortal from './components/LandlordPortal.jsx';
import { RentHelpPage, SavedPage } from './components/Pages.jsx';
import { AccountPage, Onboarding } from './components/Account.jsx';
import AdminPage from './components/AdminPage.jsx';
import CallScreen from './components/CallScreen.jsx';
import SmartSearch from './components/SmartSearch.jsx';
import { EmptyState, Icon } from './components/ui.jsx';
import { AREAS, LANDMARKS, REGIONS } from './data/regions.js';
import { makeSampleListings, sampleLandlord } from './data/listings.js';
import { EMPTY_FILTERS, countActive, matches } from './lib/filters.js';
import { distanceKm, money, normaliseGps } from './lib/geo.js';
import { load, loadSmall, save, saveSmall } from './lib/store.js';

const SAMPLES = makeSampleListings();

const TABS = [
  { id: 'explore', label: 'Explore', icon: 'search' },
  { id: 'saved', label: 'Saved', icon: 'heart' },
  { id: 'list', label: 'List a room', icon: 'plus', primary: true },
  { id: 'help', label: 'Rent help', icon: 'scale' },
  { id: 'me', label: 'Account', icon: 'user' },
];

function regionBounds(name) {
  const r = REGIONS.find((x) => x.name === name);
  return r.areas.map(([, lat, lng]) => [lat, lng]);
}

function Logo() {
  return (
    <div className="logo" aria-label="AGENTX, your tailored rent">
      <span className="logo-mark">AGENT<b>X</b></span>
      <span className="logo-tag">Your Tailored Rent</span>
    </div>
  );
}

export default function App() {
  const [tab, setTab] = useState('explore');

  // Rooms: samples plus the ones listed on this phone.
  const [mine, setMine] = useState([]);
  const [mineLoaded, setMineLoaded] = useState(false);
  useEffect(() => {
    load('myRooms', []).then((rooms) => {
      setMine(rooms);
      setMineLoaded(true);
    });
  }, []);
  useEffect(() => {
    if (mineLoaded) save('myRooms', mine);
  }, [mine, mineLoaded]);
  const allListings = useMemo(() => [...mine, ...SAMPLES], [mine]);

  // Prototype account (kept on this phone) and rooms hidden by admin review.
  const [account, setAccount] = useState(() => loadSmall('agentx.account', null));
  useEffect(() => saveSmall('agentx.account', account), [account]);
  const [hidden, setHidden] = useState(() => new Set(loadSmall('agentx.hidden', [])));
  useEffect(() => saveSmall('agentx.hidden', [...hidden]), [hidden]);
  const listings = useMemo(() => allListings.filter((l) => !hidden.has(l.id)), [allListings, hidden]);
  const [gate, setGate] = useState(null); // { reason, then } while sign-up is open
  const [call, setCall] = useState(null);
  const [aiOpen, setAiOpen] = useState(false);
  const [meView, setMeView] = useState('home');

  // Calling, listing and reporting need a verified account.
  function needAccount(reason, then) {
    if (account?.verified) then(account);
    else setGate({ reason, then });
  }
  const byId = useMemo(() => new Map(allListings.map((l) => [l.id, l])), [allListings]);

  // Saved rooms and reports.
  const [saved, setSaved] = useState(() => new Set(loadSmall('agentx.saved', [])));
  useEffect(() => saveSmall('agentx.saved', [...saved]), [saved]);
  const toggleSave = useCallback((id) => {
    setSaved((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }, []);
  const [reports, setReports] = useState([]);
  useEffect(() => {
    load('reports', []).then(setReports);
  }, []);
  const reportedIds = useMemo(() => new Set(reports.map((r) => r.listingId)), [reports]);

  // Search and filters.
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [query, setQuery] = useState('');
  const [showSuggest, setShowSuggest] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);

  // Map and screens.
  const [selectedId, setSelectedId] = useState(null);
  const [detailId, setDetailId] = useState(null);
  const [reportId, setReportId] = useState(null);
  const [target, setTarget] = useState(null);
  const [userPos, setUserPos] = useState(null);
  const [locating, setLocating] = useState(false);
  const [notice, setNotice] = useState('');
  const [listOpen, setListOpen] = useState(false);
  const [portalMode, setPortalMode] = useState('home');
  const [portalStep, setPortalStep] = useState(0);
  const [draftPin, setDraftPin] = useState(null);
  const pinMode = tab === 'list' && portalMode === 'form';

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(''), 4000);
    return () => clearTimeout(t);
  }, [notice]);

  const filtered = useMemo(() => {
    let out = listings.filter((l) => matches(l, filters));
    if (userPos) out = [...out].sort((a, b) => distanceKm(userPos, a) - distanceKm(userPos, b));
    return out;
  }, [listings, filters, userPos]);

  const selected = byId.get(selectedId);
  const detail = byId.get(detailId);
  const savedRooms = listings.filter((l) => saved.has(l.id));
  const regionAreas = filters.region ? REGIONS.find((r) => r.name === filters.region).areas.map((a) => a[0]) : [];
  const activeCount = countActive(filters);

  // Search: regions, towns/areas, landmarks and GPS addresses.
  const suggestions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return [];
    const gps = normaliseGps(query);
    return [
      ...REGIONS.filter((r) => r.name.toLowerCase().includes(q) || r.capital.toLowerCase().includes(q)).map((r) => ({
        kind: 'Region', icon: 'map', label: `${r.name} Region`, sub: `Capital: ${r.capital}`, region: r.name,
      })),
      ...AREAS.filter((a) => a.name.toLowerCase().includes(q)).map((a) => ({
        kind: 'Area', icon: 'pin', label: a.name, sub: `${a.region} Region`, region: a.region, area: a.name, lat: a.lat, lng: a.lng,
      })),
      ...LANDMARKS.filter(([n]) => n.toLowerCase().includes(q)).map(([n, lat, lng]) => ({
        kind: 'Landmark', icon: 'flag', label: n, sub: 'Landmark', lat, lng,
      })),
      ...listings.filter((l) => gps.length >= 4 && l.gps.startsWith(gps)).map((l) => ({
        kind: 'Room', icon: 'home', label: l.gps, sub: `${l.type} · ${l.area}`, listing: l,
      })),
    ].slice(0, 8);
  }, [query, listings]);

  const setFilter = (key, v) => setFilters((f) => ({ ...f, [key]: v }));

  function chooseRegion(name) {
    setFilters((f) => ({ ...f, region: name, area: '' }));
    setSelectedId(null);
    if (name) setTarget({ bounds: regionBounds(name), maxZoom: 11 });
  }

  function chooseArea(name) {
    setFilter('area', name);
    setSelectedId(null);
    const a = AREAS.find((x) => x.name === name && x.region === filters.region);
    if (a) setTarget({ center: [a.lat, a.lng], zoom: 14 });
    else if (filters.region) setTarget({ bounds: regionBounds(filters.region), maxZoom: 11 });
  }

  function focusRoom(l) {
    setTab('explore');
    setDetailId(null);
    setSelectedId(l.id);
    setListOpen(false);
    setTarget({ center: [l.lat, l.lng], zoom: 16, focus: true });
  }

  function pick(s) {
    setShowSuggest(false);
    setQuery(s.label);
    if (s.listing) return focusRoom(s.listing);
    if (s.kind === 'Region') return chooseRegion(s.region);
    if (s.kind === 'Area') setFilters((f) => ({ ...f, region: s.region, area: s.area }));
    else setFilters((f) => ({ ...f, region: '', area: '' })); // a landmark can be in any region
    setSelectedId(null);
    setTarget({ center: [s.lat, s.lng], zoom: s.kind === 'Landmark' ? 15 : 14 });
  }

  function locate(onFound) {
    if (!navigator.geolocation) return setNotice('This phone cannot share its location.');
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const p = { lat: pos.coords.latitude, lng: pos.coords.longitude, acc: pos.coords.accuracy };
        if (p.lat < 4.5 || p.lat > 11.3 || p.lng < -3.4 || p.lng > 1.3) {
          setNotice('You seem to be outside Ghana. Showing all of Ghana instead.');
          return;
        }
        onFound(p);
      },
      () => {
        setLocating(false);
        setNotice('Could not get your location. Turn on location and allow it for this site.');
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 }
    );
  }

  function nearMe(openList = true) {
    locate((p) => {
      setUserPos(p);
      setFilters((f) => ({ ...f, region: '', area: '' }));
      setSelectedId(null);
      setTarget({ center: [p.lat, p.lng], zoom: 13 });
      if (openList) setListOpen(true);
    });
  }

  function goTab(id) {
    setTab(id);
    setSelectedId(null);
    setListOpen(false);
    if (id === 'me') setMeView('home');
    if (id === 'list') {
      setPortalMode('home');
      setDraftPin(null);
    }
  }

  function publishRoom(room) {
    room = { ...room, landlordName: account?.name, verified: !!account?.verified };
    setMine((m) => [room, ...m]);
    setFilters(EMPTY_FILTERS); // so the new pin isn't hidden by filters
    setQuery('');
    setDraftPin(null);
    setNotice('Your room is live on the map.');
    focusRoom(room);
  }

  function submitReport(report) {
    updateReports([...reports, { ...report, status: 'open', by: account?.name }]);
    setReportId(null);
    setNotice('Thanks. Your report was saved and will be checked.');
  }

  function updateReports(next) {
    setReports(next);
    save('reports', next);
  }

  // Admin review: close every open report on a room.
  function closeReports(id, status) {
    updateReports(reports.map((r) => (r.listingId === id && (!r.status || r.status === 'open') ? { ...r, status } : r)));
  }

  function applySmart(f, understood) {
    setFilters(f);
    setAiOpen(false);
    setQuery('');
    setSelectedId(null);
    setUserPos(null);
    if (f.area) {
      const a = AREAS.find((x) => x.name === f.area && x.region === f.region);
      if (a) setTarget({ center: [a.lat, a.lng], zoom: 13 });
    } else if (f.region) setTarget({ bounds: regionBounds(f.region), maxZoom: 11 });
    setListOpen(true);
    setNotice(`Showing: ${understood.join(' · ')}`);
  }

  function startCall(l) {
    needAccount('Create a verified account to call landlords. It keeps both of you safe.', () =>
      setCall({ who: l.landlordName || sampleLandlord(l.id), sub: `${l.type} · ${l.area}`, phone: l.phone })
    );
  }

  // Which side panel shows, and how it sits on phones.
  let panelClass = 'panel';
  if (tab === 'explore') panelClass += ` sheet ${listOpen ? 'open' : ''}`;
  else if (tab === 'list' && portalMode === 'form') panelClass += ` sheet open ${portalStep === 0 ? 'compact' : 'tall'}`;
  else panelClass += ' page';

  return (
    <div className={`app tab-${tab}`}>
      <header className="top">
        <div className="top-row">
          <Logo />
          <nav className="top-nav" aria-label="Main">
            {TABS.map((t) => (
              <button key={t.id} className={`top-nav-btn ${tab === t.id ? 'active' : ''} ${t.primary ? 'primary' : ''}`} onClick={() => goTab(t.id)}>
                <Icon name={t.icon} size={16} /> {t.label}
              </button>
            ))}
          </nav>
        </div>

        {tab === 'explore' && (
          <>
            <div className="search">
              <div className="search-box">
                <Icon name="search" />
                <input
                  type="search"
                  value={query}
                  placeholder="Area, town, landmark or GPS address"
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setShowSuggest(true);
                  }}
                  onFocus={() => setShowSuggest(true)}
                  onBlur={() => setTimeout(() => setShowSuggest(false), 150)}
                  onKeyDown={(e) => e.key === 'Enter' && suggestions[0] && pick(suggestions[0])}
                  aria-label="Search"
                />
              </div>
              <button className="icon-btn on-dark ai-btn" onClick={() => setAiOpen(true)} aria-label="Describe your room (AI search)" title="Describe your room">
                <Icon name="sparkle" />
              </button>
              <button className="icon-btn on-dark" onClick={() => nearMe()} disabled={locating} aria-label="Rooms near me" title="Rooms near me">
                <Icon name="locate" />
              </button>
              {showSuggest && query.trim().length >= 2 && (
                <ul className="suggest">
                  {suggestions.length === 0 && <li className="suggest-empty">No place found</li>}
                  {suggestions.map((s, i) => (
                    <li key={i}>
                      <button onMouseDown={(e) => e.preventDefault()} onClick={() => pick(s)}>
                        <span className={`suggest-icon k-${s.kind}`}><Icon name={s.icon} size={16} /></span>
                        <span>{s.label}<small>{s.sub}</small></span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="chip-bar">
              <label className={`chip chip-select ${filters.region ? 'active' : ''}`}>
                <select
                  value={filters.region}
                  onChange={(e) => {
                    setQuery('');
                    chooseRegion(e.target.value);
                  }}
                  aria-label="Region"
                >
                  <option value="">All 16 regions</option>
                  {REGIONS.map((r) => <option key={r.name} value={r.name}>{r.name}</option>)}
                </select>
                <Icon name="chevronDown" size={14} />
              </label>
              <label className={`chip chip-select ${filters.area ? 'active' : ''} ${filters.region ? '' : 'disabled'}`}>
                <select
                  value={filters.area}
                  onChange={(e) => {
                    setQuery('');
                    chooseArea(e.target.value);
                  }}
                  disabled={!filters.region}
                  aria-label="Town or area"
                >
                  <option value="">{filters.region ? 'All towns' : 'Town / area'}</option>
                  {regionAreas.map((a) => <option key={a}>{a}</option>)}
                </select>
                <Icon name="chevronDown" size={14} />
              </label>
              <button className={`chip ${filters.budget ? 'active' : ''}`} onClick={() => setFilterOpen(true)}>
                <Icon name="cash" size={14} />
                {filters.budget ? `Up to ${money(filters.budget)}/${filters.period === 'month' ? 'mo' : 'yr'}` : 'Budget'}
              </button>
              <button className={`chip ${activeCount ? 'active' : ''}`} onClick={() => setFilterOpen(true)}>
                <Icon name="filter" size={14} /> Filters
                {activeCount > 0 && <span className="chip-count">{activeCount}</span>}
              </button>
            </div>
          </>
        )}
      </header>

      <main className="body">
        <aside className={panelClass}>
          {tab === 'explore' && (
            <>
              <div className="panel-head">
                <div>
                  <h2>{filtered.length} room{filtered.length === 1 ? '' : 's'}</h2>
                  <small>{filters.area || (filters.region ? `${filters.region} Region` : 'All of Ghana')}{userPos ? ' · nearest first' : ''}</small>
                </div>
                <button className="btn btn-secondary sm phone-only" onClick={() => setListOpen(false)}>
                  <Icon name="map" size={16} /> Map
                </button>
              </div>
              <div className="rows">
                {filtered.length === 0 ? (
                  <EmptyState
                    icon="search"
                    title="No rooms match"
                    action={<button className="btn btn-secondary" onClick={() => setFilters(EMPTY_FILTERS)}>Clear filters</button>}
                  >
                    Try a bigger budget or fewer filters.
                  </EmptyState>
                ) : (
                  filtered.map((l) => (
                    <RoomRow key={l.id} l={l} userPos={userPos} saved={saved.has(l.id)} onToggleSave={() => toggleSave(l.id)} onOpen={() => setDetailId(l.id)} />
                  ))
                )}
              </div>
            </>
          )}
          {tab === 'saved' && (
            <SavedPage rooms={savedRooms} userPos={userPos} saved={saved} onToggleSave={toggleSave} onOpen={setDetailId} onExplore={() => goTab('explore')} />
          )}
          {tab === 'help' && <RentHelpPage />}
          {tab === 'me' && meView === 'home' && (
            <AccountPage
              account={account}
              onSignUp={() => setGate({ reason: '', then: () => {} })}
              onSignOut={() => setAccount(null)}
              stats={{ saved: saved.size, listed: mine.length, reports: reports.length }}
              onOpenAdmin={() => setMeView('admin')}
              onGo={goTab}
            />
          )}
          {tab === 'me' && meView === 'admin' && (
            <AdminPage
              reports={reports}
              byId={byId}
              hidden={hidden}
              totalListings={listings.length}
              onBack={() => setMeView('home')}
              onOpen={setDetailId}
              onDismiss={(id) => closeReports(id, 'kept')}
              onHide={(id) => {
                closeReports(id, 'hidden');
                setHidden((h) => new Set(h).add(id));
                setNotice('Room hidden from the map.');
              }}
              onRestore={(id) => {
                setHidden((h) => {
                  const n = new Set(h);
                  n.delete(id);
                  return n;
                });
                setNotice('Room is back on the map.');
              }}
            />
          )}
          {tab === 'list' && (
            <LandlordPortal
              mode={portalMode}
              setMode={(m) => {
                if (m === 'form' && !account?.verified) {
                  needAccount('Landlords verify with a Ghana Card and face check before listing. Tenants trust verified rooms more.', () => setPortalMode('form'));
                  return;
                }
                setPortalMode(m);
                if (m === 'home') setDraftPin(null);
              }}
              step={portalStep}
              setStep={setPortalStep}
              pin={draftPin}
              locating={locating}
              onUseMyLocation={() =>
                locate((p) => {
                  setDraftPin(p);
                  setTarget({ center: [p.lat, p.lng], zoom: 18 });
                })
              }
              myRooms={mine}
              onPublish={publishRoom}
              onDelete={(id) => setMine((m) => m.filter((r) => r.id !== id))}
              onViewRoom={setDetailId}
              saved={saved}
              onToggleSave={toggleSave}
              onNotice={setNotice}
            />
          )}
        </aside>

        <section className="map-area">
          <MapView
            listings={filtered}
            selectedId={selectedId}
            onSelect={setSelectedId}
            target={target}
            userPos={userPos}
            pinMode={pinMode}
            draftPin={draftPin}
            onDraftPin={setDraftPin}
            region={filters.region}
            onRegionTap={(name) => {
              setQuery('');
              chooseRegion(name);
            }}
            type={filters.type}
            onTypePick={(t) => setFilter('type', t)}
            onMapTap={() => setSelectedId(null)}
            onLocate={() => nearMe(false)}
            locating={locating}
          />
          {notice && <div className="toast" role="status">{notice}</div>}
          {selected && !pinMode && (
            <div className="preview-dock">
              <RoomPreview
                l={selected}
                userPos={userPos}
                saved={saved.has(selected.id)}
                onToggleSave={() => toggleSave(selected.id)}
                onOpen={() => setDetailId(selected.id)}
                onClose={() => setSelectedId(null)}
              />
            </div>
          )}
          {tab === 'explore' && !selected && !listOpen && (
            <button className="btn btn-dark list-toggle phone-only" onClick={() => setListOpen(true)}>
              <Icon name="list" size={16} /> List · {filtered.length} rooms
            </button>
          )}
        </section>
      </main>

      <nav className="bottom-nav" aria-label="Main">
        {TABS.map((t) => (
          <button key={t.id} className={`bottom-nav-btn ${tab === t.id ? 'active' : ''} ${t.primary ? 'primary' : ''}`} onClick={() => goTab(t.id)} aria-current={tab === t.id ? 'page' : undefined}>
            <span className="bn-icon">
              <Icon name={t.icon} size={t.primary ? 22 : 20} filled={t.id === 'saved' && tab === 'saved'} />
              {t.id === 'saved' && saved.size > 0 && <span className="bn-badge">{saved.size}</span>}
            </span>
            <span>{t.label}</span>
          </button>
        ))}
      </nav>

      {detail && (
        <RoomDetail
          l={detail}
          userPos={userPos}
          saved={saved.has(detail.id)}
          onToggleSave={() => toggleSave(detail.id)}
          reported={reportedIds.has(detail.id)}
          onReport={() => needAccount('Reports come from verified people only, so they can be trusted.', () => setReportId(detail.id))}
          onCall={() => startCall(detail)}
          onShowOnMap={() => focusRoom(detail)}
          onOpenRentHelp={() => {
            setDetailId(null);
            goTab('help');
          }}
          onClose={() => setDetailId(null)}
        />
      )}
      {reportId && byId.get(reportId) && <ReportDialog listing={byId.get(reportId)} onSubmit={submitReport} onClose={() => setReportId(null)} />}
      {aiOpen && <SmartSearch listings={listings} onApply={applySmart} onClose={() => setAiOpen(false)} />}
      {gate && (
        <Onboarding
          reason={gate.reason}
          onClose={() => setGate(null)}
          onDone={(acc) => {
            setAccount(acc);
            const then = gate.then;
            setGate(null);
            setNotice('Account verified.');
            then(acc);
          }}
        />
      )}
      {call && <CallScreen {...call} onEnd={() => setCall(null)} />}
      {filterOpen && <FilterSheet filters={filters} setFilters={setFilters} resultCount={filtered.length} onClose={() => setFilterOpen(false)} />}
    </div>
  );
}

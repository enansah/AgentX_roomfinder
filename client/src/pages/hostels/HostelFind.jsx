import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import Icon from '../../components/Icon.jsx';
import ClearX from '../../components/ClearX.jsx';
import { api } from '../../lib/api.js';
import { useToast } from '../../lib/toast.jsx';
import { money } from '../../lib/rooms.js';
import { HS_DIR, HS_TYPES, hsInitials, hsTypeName, sizeName } from '../../lib/hostels.js';
import CampusPicker from './CampusPicker.jsx';
import { score, rank, didYouMean } from '../../lib/guess.js';
import HsMap from './HsMap.jsx';
import { useMapDark } from '../../lib/mapTheme.js';
import GreyHostel from './GreyHostel.jsx';
import { NearLinks } from './NearSchool.jsx';
import { tripTime } from '../../lib/find.js';
import '../welcome.css';
import './hostels.css';
import { useFabDrag } from '../../lib/fabDrag.js';
import { RatingBadge } from '../../components/Reviews.jsx';

const TYPE_IC = { '': 'list', uni: 'school', tech: 'bolt', priv: 'shield', coe: 'users', nmtc: 'hospital', other: 'pin' };
const GREY = '#9aa6ad';
const far = (a, b) => Math.hypot(a.lat - b.lat, a.lng - b.lng);

// ---- Ask AGENTX: plain words become filters (free and rule-based; the Claude API comes later) ----
const norm = (t) =>
  ' ' +
  String(t)
    .toLowerCase()
    .replace(/[₵,()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim() +
  ' ';
const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const TYPE_WORDS = {
  tech: 'technical universities',
  nmtc: 'nursing and midwifery colleges',
  coe: 'colleges of education',
  priv: 'private universities',
  uni: 'public universities',
};
const TOWNS = [
  'Accra',
  'Kumasi',
  'Cape Coast',
  'Tamale',
  'Ho',
  'Takoradi',
  'Winneba',
  'Sunyani',
  'Koforidua',
  'Wa',
  'Bolgatanga',
  'Tarkwa',
  'Somanya',
  'Navrongo',
  'Kpando',
];
const NUM = { one: 1, two: 2, three: 3, four: 4, six: 6 };
const TIPS = ['4 in a room near KNUST under 5000', 'Free beds at a nursing college in Tamale', 'Cheapest hostel in Accra', 'Single room near UCC'];
const HELLO = { who: 'ai', t: 'Hi! Tell me what you need, like "4 in a room near KNUST under 5000" or "free beds at a nursing college in Tamale".' };
const F0 = { type: '', campus: '', zoom: [], max: 0, beds: 0, free: false, sort: '' };
const KEEP = 'agx-hs-find';

// read a request into filters; returns { F, said } (said is empty when nothing was understood)
const parse = (raw, dir) => {
  const q = norm(raw),
    F = { ...F0 },
    said = [];
  let best = null;
  dir.forEach((c) =>
    [c.name, c.short].forEach((k) => {
      const kk = norm(k).trim();
      if (kk.length >= 3 && new RegExp(' ' + esc(kk) + ' ').test(q) && (!best || kk.length > best.k)) best = { c, k: kk.length };
    }),
  );
  if (best) {
    F.campus = best.c.name;
    said.push('near ' + best.c.short);
  } else {
    const town = TOWNS.find((t) => q.includes(' ' + t.toLowerCase() + ' '));
    if (town) {
      const seeds = dir.filter((c) => new RegExp('\\b' + town.toLowerCase() + '\\b').test(c.name.toLowerCase()));
      const near = dir.filter((c) => seeds.some((s) => far(s, c) < 0.2));
      if (near.length) {
        F.zoom = near.map((c) => c.name);
        said.push('in ' + town);
      }
    }
    const tm = [
      [/ (technical|tu|polytechnic) /, 'tech'],
      [/ (nursing|midwife|midwifery|nmtc) /, 'nmtc'],
      [/ (college of education|colleges of education|training college|coe) /, 'coe'],
      [/ private (university|universities|uni) /, 'priv'],
      [/ public (university|universities|uni) /, 'uni'],
    ].find(([re]) => re.test(q));
    if (tm) {
      F.type = tm[1];
      said.push('at ' + TYPE_WORDS[tm[1]]);
    }
  }
  const pm = q.match(
    / (?:under|below|less than|max|maximum|at most|budget of|budget is|budget|within|not more than|up to|around|about) (?:gh|ghs|ghc|cedis )?\s*(\d+(?:\.\d+)?)\s*(k )?/,
  );
  if (pm) {
    F.max = Math.round(Number(pm[1]) * (pm[2] ? 1000 : 1));
    said.push('up to ' + money(F.max) + ' a bed');
  }
  const bm = q.match(/ (\d|one|two|three|four|six)\s*-?\s*(?:in a room|in one room|per room|in-a-room|person|people|bed room|bedroom|beds room|sharing) /);
  if (bm) F.beds = NUM[bm[1]] || Number(bm[1]);
  else if (/ (single|alone|own room|myself|private room) /.test(q)) F.beds = 1;
  if (F.beds) said.push(sizeName(F.beds));
  if (/ (free|available|vacant|empty|space|now|immediately) /.test(q)) {
    F.free = true;
    said.push('with free beds');
  }
  if (/ (cheap|cheaper|cheapest|lowest|affordable|low cost) /.test(q)) {
    F.sort = 'fee';
    said.push('cheapest first');
  }
  return { F, said };
};

// Find a hostel (/hostels/find): a map of Ghana with campus bubbles, hostel pins and a list. No sign-in.
export default function HostelFind() {
  const nav = useNavigate();
  // Ask AI button: drag it anywhere on the map; a tap still opens it
  const aiFab = useFabDrag('ai-hostels');
  const here = useLocation();
  const back = here.state?.back || '/hostels';
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  // opened from a school's page (/hostels/near/knust): that school on the map, with the hostel they tapped.
  // Otherwise the search stays for this visit, so coming back from a hostel's page opens the same view
  const from = here.state?.near;
  const kept = useMemo(() => {
    if (from) return { F: { campus: from } };
    try {
      return JSON.parse(sessionStorage.getItem(KEEP)) || {};
    } catch {
      return {};
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [q, setQ] = useState(kept.q || '');
  const [view, setView] = useState(kept.view || 'map');
  const [F, setF] = useState({ ...F0, ...kept.F });
  const [sel, setSel] = useState(null);
  const [sugOn, setSugOn] = useState(false); // the list of guesses under the search box
  const [ghost, setGhost] = useState((from && here.state.place) || null);
  const [ghView, setGhView] = useState(null); // a grey hostel's pop-up, opened from the list
  const [route, setRoute] = useState(null); // { km, min, line, to: the hostel } once Directions is tapped
  const [me, setMe] = useState(null); // [lat, lng] of the student, for the route
  const [routing, setRouting] = useState(false);
  const [sat, setSat] = useState(false); // satellite map
  const [mapDark, flipMap] = useMapDark(); // the map's own light or dark look
  const say = useToast();
  const [picking, setPicking] = useState(false);
  const [area, setArea] = useState(kept.area || []); // schools a group bubble holds: the map zooms there and splits it
  const [ai, setAi] = useState({ open: false, q: '', msgs: [HELLO] });

  useEffect(() => {
    sessionStorage.setItem(KEEP, JSON.stringify({ q, view, F, area }));
  }, [q, view, F, area]);

  // load every hostel and grey place once
  useEffect(() => {
    api('/hostels/find')
      .then(setData)
      .catch((e) => setErr(e.message));
  }, []);

  const hostels = useMemo(() => data?.hostels || [], [data]);
  // every school we know: the directory plus any school a hostel added itself
  const dir = useMemo(() => {
    const d = HS_DIR.map((c) => ({ ...c }));
    for (const x of hostels)
      if (x.campus && !d.some((c) => c.name === x.campus))
        d.push({ name: x.campus, short: x.campus.split(',')[0].slice(0, 16), type: 'other', lat: x.lat, lng: x.lng });
    return d;
  }, [hostels]);
  const geoOf = (name) => dir.find((c) => c.name === name);
  const shortOf = (name) => geoOf(name)?.short || name;
  // grey places, each with the school it is nearest to
  const places = useMemo(
    () =>
      (data?.places || []).map(([id, name, lat, lng, campuses, blds]) => {
        const here = { lat, lng };
        const home = campuses.reduce((b, c) => {
          const g = HS_DIR.find((d) => d.name === c);
          return g && (!b.g || far(g, here) < far(b.g, here)) ? { c, g } : b;
        }, {}).c;
        return { id, name, lat, lng, campuses, blds: blds || [], home: home || campuses[0] };
      }),
    [data],
  );

  const typeOf = (campus) => geoOf(campus)?.type || 'other';
  const freeOf = (x) => x.types.reduce((a, t) => a + t.free, 0);
  const minFee = (x) => Math.min(...x.types.map((t) => t.fee));
  const fq = q.trim().toLowerCase();
  const aiOn = !!(F.max || F.beds || F.free);
  const aiOk = (x, f) =>
    (!f.beds && !f.max ? true : x.types.some((t) => (!f.beds || t.beds === f.beds) && (!f.max || t.fee <= f.max))) && (!f.free || freeOf(x) > 0);
  const shown = hostels.filter(
    (x) =>
      aiOk(x, F) &&
      (!F.type || typeOf(x.campus) === F.type) &&
      (!F.campus || x.campus === F.campus) &&
      (!fq || score(q, x.name + ' ' + x.campus + ' ' + shortOf(x.campus)) >= 0),
  );
  const findList = F.sort === 'fee' ? [...shown].sort((a, b) => minFee(a) - minFee(b)) : shown;

  // grey places are hidden while AI filters are on (we know nothing about their rooms)
  const ghAll = aiOn
    ? []
    : places.filter(
        (g) =>
          (!F.campus || g.campuses.includes(F.campus)) &&
          (!F.type || g.campuses.some((c) => typeOf(c) === F.type)) &&
          (!fq || score(q, g.name + ' ' + g.campuses.join(' ') + ' ' + g.campuses.map(shortOf).join(' ')) >= 0),
      );
  // searching a name zooms straight to where the matches are (up to 3 schools)
  const autoZ = !F.campus && !F.zoom.length && fq ? [...new Set(shown.map((x) => x.campus).concat(ghAll.map((g) => g.home)))] : [];
  const zoomSet = F.campus ? [F.campus] : F.zoom.length ? F.zoom : autoZ.length && autoZ.length <= 3 ? autoZ : [];
  const zoomed = zoomSet.length > 0;
  const inZoom = zoomed ? shown.filter((x) => zoomSet.includes(x.campus)) : [];
  const ghZoom = zoomed ? ghAll.filter((g) => g.campuses.some((c) => zoomSet.includes(c))) : [];
  // bubbles: hostels on AGENTX plus grey ones near each school (ids, so a group bubble counts a place once)
  const camps = dir
    .map((c) => ({
      ...c,
      ids: shown
        .filter((x) => x.campus === c.name)
        .map((x) => 'h' + x.id)
        .concat(ghAll.filter((g) => g.campuses.includes(c.name)).map((g) => 'g' + g.id)),
    }))
    .filter((c) => c.ids.length);
  const ghList = fq || F.campus ? ghAll : [];
  const selH = sel != null && !ai.open ? hostels.find((x) => x.id === sel) : null;
  const ghSel = ghost != null ? places.find((g) => g.id === ghost) : null;
  const total = shown.length + ghAll.length;

  // filters and picks
  const pickCampus = (names) => (setF((f) => ({ ...f, campus: names[0] || '', zoom: [] })), setArea([]), setSel(null), setGhost(null), setRoute(null));
  // a bubble with one school opens it; a bubble with several zooms in until they split into their own bubbles
  // (schools too close to split even zoomed in show their hostels together)
  const tapBubble = (names, zoom) =>
    names.length === 1 ? pickCampus(names) : zoom >= 12.5 ? (setF((f) => ({ ...f, campus: '', zoom: names })), setArea([])) : setArea(names);
  // guesses while typing: towns, schools, AGENTX hostels and the grey ones, closest first; when nothing matches, the name they likely meant
  const sug = useMemo(() => {
    if (q.trim().length < 2) return null;
    const items = [
      ...TOWNS.map((t) => ({ key: 't' + t, icon: 'pin', label: t, sub: 'Town', text: t, pick: () => setQ(t) })),
      ...dir.map((c) => ({
        key: 'c' + c.name,
        icon: 'school',
        label: c.name,
        sub: hsTypeName(c.type),
        text: c.name + ' ' + c.short,
        pick: () => (pickCampus([c.name]), setQ('')),
      })),
      ...hostels.map((x) => ({ key: 'h' + x.id, icon: 'home', label: x.name, sub: shortOf(x.campus), text: x.name, pick: () => rowOf(x).open() })),
      // a grey place: its school on the map, with its card open
      ...places.map((g) => ({
        key: 'g' + g.id,
        icon: 'home',
        grey: true,
        label: g.name,
        sub: 'Near ' + shortOf(g.home) + ' · Not on AGENTX yet',
        text: g.name,
        pick: () => (pickCampus([g.home]), setQ(g.name), setView('map'), setGhost(g.id)),
      })),
    ];
    const list = rank(q, items, (i) => i.text).slice(0, 6);
    list.guess = list.length
      ? ''
      : didYouMean(q, [...dir.flatMap((c) => [c.short, c.name]), ...TOWNS, ...hostels.map((x) => x.name), ...places.map((g) => g.name)]);
    return list;
  }, [q, dir, hostels, places]); // eslint-disable-line react-hooks/exhaustive-deps
  const guess = fq && !shown.length && !ghAll.length ? sug?.guess || '' : '';
  const dym = guess && (
    <button className="btn sec sm hs-dym" onClick={() => setQ(guess)}>
      <Icon name="search" size={16} /> Did you mean {guess}?
    </button>
  );
  const allGhana = () => (setF((f) => ({ ...f, campus: '', zoom: [] })), setArea([]), setQ(''), setSel(null), setGhost(null), setRoute(null));

  // Directions: the road route from the student to the hostel on the map; Google Maps if we can't
  const directions = async (to) => {
    setRouting(true);
    try {
      // the phone's location, or give up after 8 seconds (a permission prompt left open never times out by itself)
      const at = await new Promise((ok, no) => {
        if (!navigator.geolocation) return no(new Error('no location'));
        const t = setTimeout(() => no(new Error('slow')), 8000);
        navigator.geolocation.getCurrentPosition(
          (p) => (clearTimeout(t), ok([p.coords.latitude, p.coords.longitude])),
          (e) => (clearTimeout(t), no(e)),
          { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 },
        );
      });
      const d = await api(`/route?from=${at[0].toFixed(5)},${at[1].toFixed(5)}&to=${to.lat},${to.lng}`);
      setMe(at);
      setRoute({ ...d, to });
      setSel(null);
      setGhost(null);
    } catch (e) {
      say(
        e?.code === 1 || e?.message === 'no location'
          ? 'Turn on location to see the way there. Opening Google Maps.'
          : e?.code === 3 || e?.message === 'slow'
            ? "Couldn't find where you are. Opening Google Maps."
            : 'Opening Google Maps for the way there.',
      );
      window.open(dirUrl(to), '_blank', 'noreferrer');
    } finally {
      setRouting(false);
    }
  };
  const closeRoute = () => (setRoute(null), setMe(null));
  const clearAi = (e) => (e.stopPropagation(), setF((f) => ({ ...f, max: 0, beds: 0, free: false, sort: '' })));

  // a hostel's row: brand, fees and free beds; View opens its page
  const rowOf = (x) => {
    const free = freeOf(x);
    return {
      freeText: free > 0 ? free + ' beds free' : 'Full',
      freeCls: free > 0 ? 'hs-chip ok' : 'hs-chip',
      fromText: x.types.length ? 'From ' + money(minFee(x)) + ' a semester' : '',
      open: () => nav('/h/' + x.slug, { state: { back: '/hostels/find', bg: here } }),
    };
  };
  const logo = (x, lg) =>
    x.logo_url ? (
      <img className={'hs-logo' + (lg ? ' lg' : '')} src={x.logo_url} alt="" />
    ) : (
      <span className={'hs-logo' + (lg ? ' lg' : '')}>{hsInitials(x.name)}</span>
    );
  // a grey place: Google Maps for details, and Claim it for its manager
  const ghRow = (g) => {
    const near = F.campus && g.campuses.includes(F.campus) ? F.campus : g.home;
    return {
      near: shortOf(near),
      gmap: 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(g.name + ' near ' + shortOf(near) + ', Ghana'),
      claim: () => nav('/hostels/list', { state: { claim: { place: g.id, name: g.name, campus: near, lat: g.lat, lng: g.lng } } }),
    };
  };
  // nothing found: open the same search in Google Maps (a free link, no API key)
  const gm = (() => {
    const t = q.trim(),
      near = F.campus || (zoomSet.length === 1 ? zoomSet[0] : '');
    const look = (t ? t + (/hostel/i.test(t) ? '' : ' hostel') : 'hostels') + ' near ' + (near || 'me') + ', Ghana';
    return {
      text: t ? 'Search “' + t + '” on Google Maps' : 'Search on Google Maps',
      url: 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(look),
    };
  })();

  // Ask AGENTX: read the words, set the filters, and answer with how many match
  const ask = async (text) => {
    const raw = String(text || '').trim();
    if (!raw) return;
    const reply = (t) => setAi((a) => ({ ...a, q: '', msgs: [...a.msgs, { who: 'me', t: raw }, { who: 'ai', t }].slice(-8) }));
    setSel(null);
    if (/ (reset|clear|start over|show all|everything) /.test(norm(raw))) {
      setF(F0);
      setQ('');
      setArea([]);
      return reply('Cleared. Showing every hostel on AGENTX.');
    }
    // the free AI models turn how they said it into words the search knows; with no AI (or none answering) the search's own rules read it
    setAi((a) => ({ ...a, q: '', msgs: [...a.msgs, { who: 'me', t: raw }, { who: 'ai', t: 'Looking…', wait: true }].slice(-8) }));
    const answer = (t) => setAi((a) => ({ ...a, msgs: a.msgs.map((m) => (m.wait ? { who: 'ai', t } : m)) }));
    const phrase = await api('/ai/find', { method: 'POST', body: { text: raw } })
      .then((d) => d.phrase)
      .catch(() => null);
    let { F: f, said } = parse(phrase || raw, dir);
    if (phrase && !said.length) ({ F: f, said } = parse(raw, dir));
    if (!said.length) return answer('I can narrow the map by school, town, budget, room size and free beds. Try "single room near UCC under 9000".');
    const n = hostels.filter(
      (x) => (!f.type || typeOf(x.campus) === f.type) && (!f.campus || x.campus === f.campus) && (!f.zoom.length || f.zoom.includes(x.campus)) && aiOk(x, f),
    ).length;
    setF({ ...f, zoom: f.campus ? [] : f.zoom });
    setArea([]);
    setQ('');
    answer(
      n
        ? 'Found ' + n + (n === 1 ? ' hostel ' : ' hostels ') + said.join(', ') + '. They are on the map now.'
        : 'No hostel matches ' + said.join(', ') + ' yet. Try a higher budget or a school nearby.',
    );
  };
  const aiBits = [
    F.beds ? sizeName(F.beds) : '',
    F.max ? 'Up to ' + money(F.max) : '',
    F.free ? 'Free beds' : '',
    F.sort === 'fee' ? 'Cheapest first' : '',
  ].filter(Boolean);
  const counts = useMemo(() => {
    const o = {};
    for (const x of hostels) o[x.campus] = (o[x.campus] || 0) + 1;
    for (const g of places) for (const c of g.campuses) o[c] = (o[c] || 0) + 1;
    return o;
  }, [hostels, places]);

  // map inputs: where to fit, AGENTX pins, grey dots, the picked place's buildings, and campus labels
  const fitPts = zoomed
    ? [
        ...inZoom.map((x) => [x.lat, x.lng]),
        ...ghZoom.map((g) => [g.lat, g.lng]),
        ...zoomSet
          .map(geoOf)
          .filter(Boolean)
          .map((c) => [c.lat, c.lng]),
      ]
    : area
        .map(geoOf)
        .filter(Boolean)
        .map((c) => [c.lat, c.lng]);
  const pins = inZoom.map((x) => {
    const free = freeOf(x);
    return {
      id: x.id,
      lat: x.lat,
      lng: x.lng,
      color: free > 0 ? x.color : '#7a8a93',
      sel: sel === x.id,
      label: x.name.replace(/ Hostel$/, '') + ' · ' + (free > 0 ? free + ' free' : 'Full'),
      aria: x.name + ', ' + (free > 0 ? free + ' beds free' : 'full'),
    };
  });
  const ghosts = ghZoom.map((g) => ({ id: g.id, lat: g.lat, lng: g.lng, sel: ghost === g.id, name: g.name, aria: g.name + ', not on AGENTX yet' }));
  // where the bobbing pin goes: the grey place picked from the search, a hostel whose name was typed,
  // the school picked, or the middle of what a town or name search zoomed to
  const spot = (() => {
    const t = fq && norm(q);
    // not zoomed: a town search whose schools are all close together gets the pin at their middle
    if (!zoomed) {
      if (!t || !camps.length) return null;
      const lat = camps.map((c) => c.lat),
        lng = camps.map((c) => c.lng);
      if (Math.max(...lat) - Math.min(...lat) > 0.5 || Math.max(...lng) - Math.min(...lng) > 0.5) return null;
      return [(Math.min(...lat) + Math.max(...lat)) / 2, (Math.min(...lng) + Math.max(...lng)) / 2];
    }
    if (ghSel && t && norm(ghSel.name) === t) return [ghSel.lat, ghSel.lng];
    const named = t && (inZoom.find((x) => norm(x.name) === t) || ghZoom.find((g) => norm(g.name) === t));
    if (named) return [named.lat, named.lng];
    if (F.campus && !t) {
      const c = geoOf(F.campus);
      return c ? [c.lat, c.lng] : null;
    }
    if (!t || !fitPts.length) return null;
    const lat = fitPts.map((p) => p[0]),
      lng = fitPts.map((p) => p[1]);
    return [(Math.min(...lat) + Math.max(...lat)) / 2, (Math.min(...lng) + Math.max(...lng)) / 2];
  })();
  // a search that lands on one hostel (its name typed, or the only match) opens its card with Directions at once;
  // once per search, so tapping the map to close it keeps it closed
  const hit = (() => {
    const t = fq && norm(q);
    if (!t || !zoomed || ai.open || sugOn) return null; // not while the guesses are still open under the search box
    const h = inZoom.find((x) => norm(x.name) === t) || (inZoom.length === 1 && !ghZoom.length ? inZoom[0] : null);
    if (h) return { key: 'h' + h.id, pick: () => (setSel(h.id), setGhost(null)) };
    const g = ghZoom.find((x) => norm(x.name) === t) || (ghZoom.length === 1 && !inZoom.length ? ghZoom[0] : null);
    return g ? { key: 'g' + g.id, pick: () => (setGhost(g.id), setSel(null)) } : null;
  })();
  const hitDone = useRef('');
  useEffect(() => {
    const k = hit ? hit.key + '|' + fq : '';
    if (!k || hitDone.current === k) return;
    hitDone.current = k;
    if (view === 'map' && !route) hit.pick();
  }); // eslint-disable-line react-hooks/exhaustive-deps
  const tags = zoomed
    ? zoomSet
        .map(geoOf)
        .filter(Boolean)
        .map((c) => ({ lat: c.lat, lng: c.lng, label: c.short }))
    : [];

  return (
    <div className="hs-root">
      <div className="hs-page hs-findpg">
        <div className="hs-bar">
          <button className="hs-back" onClick={() => nav(back)} aria-label="Back">
            <Icon name="back" />
          </button>
          <b>Find a hostel</b>
          <small className="hs-bar-r">{data ? total + (total === 1 ? ' hostel' : ' hostels') : ''}</small>
        </div>

        {/* search, Map | List, campus and kind of school */}
        <div className="hs-fx-top">
          <div className="hs-row">
            <span className="hs-fx-q">
              <Icon name="search" size={16} />
              <input
                value={q}
                onChange={(e) => (setQ(e.target.value), setSel(null), setSugOn(true))}
                onFocus={() => setSugOn(true)}
                onBlur={() => setSugOn(false)}
                onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} // Enter: close the guesses (and the phone keyboard) and show the result
                placeholder="Hostel or school name"
                aria-label="Search hostels and schools"
              />
              <ClearX value={q} onClear={() => (setQ(''), setSel(null))} />
              {sugOn && sug && (
                <div className="hs-sug" onPointerDown={(e) => e.preventDefault()}>
                  {sug.map((s) => (
                    <button key={s.key} className={s.grey ? 'hs-sug-g' : undefined} onClick={() => (s.pick(), setSugOn(false))}>
                      <span className="hs-sic">
                        <Icon name={s.icon} size={16} />
                      </span>
                      <span className="hs-st">
                        <b>{s.label}</b>
                        <small>{s.sub}</small>
                      </span>
                    </button>
                  ))}
                  {!sug.length &&
                    (sug.guess ? (
                      <button onClick={() => setQ(sug.guess)}>
                        <span className="hs-sic">
                          <Icon name="search" size={16} />
                        </span>
                        <span className="hs-st">
                          <b>Did you mean {sug.guess}?</b>
                          <small>Tap to search for it</small>
                        </span>
                      </button>
                    ) : (
                      <p className="hs-sug-none">No result found</p>
                    ))}
                </div>
              )}
            </span>
            <div className="hs-fx-seg">
              {[
                ['map', 'Map'],
                ['list', 'List'],
              ].map(([k, label]) => (
                <button key={k} className={'seg' + (view === k ? ' on' : '')} onClick={() => setView(k)}>
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="hs-fx-camp">
            <button className="hs-fx-cbtn" onClick={() => setPicking(true)}>
              <Icon name="pin" size={16} />
              {F.campus ? shortOf(F.campus) : 'Any campus'}
            </button>
            {F.campus && (
              <button className="hs-fx-x" onClick={() => pickCampus([])} aria-label="Any campus">
                <Icon name="close" size={16} />
              </button>
            )}
            {[['', 'All schools'], ...HS_TYPES.slice(0, 5).map((t) => [t[0], t[2]])].map(([k, label]) => (
              <button
                key={k}
                className={'seg' + (F.type === k ? ' on' : '')}
                onClick={() => (setF((f) => ({ ...f, type: k, campus: '', zoom: [] })), setArea([]), setSel(null), setGhost(null))}
              >
                <Icon name={TYPE_IC[k]} size={16} />
                {label}
              </button>
            ))}
          </div>
        </div>

        {err && <p className="hs-empty">{err}</p>}

        {/* the map, with its pins, cards and the Ask AGENTX panel */}
        {view === 'map' && (
          <div className="hs-fx-map">
            <HsMap
              camps={camps}
              zoomed={zoomed}
              fitPts={fitPts}
              pins={pins}
              ghosts={ghosts}
              blds={ghSel?.blds || []}
              tags={tags}
              onCampus={tapBubble}
              onPin={(id) => (setSel(id), setGhost(null), closeRoute())}
              onGhost={(id) => (setGhost(id), setSel(null), closeRoute())}
              route={route}
              me={me}
              sat={sat}
              dark={mapDark}
              spot={spot}
              onTap={() => (setSel(null), setGhost(null))}
            />
            {ghZoom.length > 0 && (
              <span className="hs-osm">
                <i />
                Not on AGENTX yet
              </span>
            )}
            {!aiBits.length && data && (
              <span className="hs-fx-hint">{zoomed ? 'Tap a hostel to see its beds and fees.' : 'Tap a bubble to see the hostels there.'}</span>
            )}
            {data && (zoomed ? !pins.length && !ghosts.length : !camps.length) && (
              <div className="hs-fx-none hs-gm" onClick={(e) => e.stopPropagation()}>
                <p>No hostels listed here yet.</p>
                {dym}
                <a className="btn sec sm" href={gm.url} target="_blank" rel="noreferrer">
                  <Icon name="directions" size={16} /> {gm.text}
                </a>
              </div>
            )}
            {/* top right: the map's light / dark look next to All of Ghana (once zoomed in), and the Map / Satellite switch under them */}
            <div className="hs-fx-tr">
              <div className="hs-fx-tr-row">
                {/* satellite photos have no light or dark look */}
                {!sat && (
                  <button
                    className="hs-fx-all hs-fx-ic"
                    onClick={(e) => (e.stopPropagation(), flipMap())}
                    aria-label={mapDark ? 'Light map' : 'Dark map'}
                    title={mapDark ? 'Light map' : 'Dark map'}
                  >
                    <Icon name={mapDark ? 'sun' : 'moon'} size={16} />
                  </button>
                )}
                {(zoomed || area.length > 0) && (
                  <button className="hs-fx-all" onClick={(e) => (e.stopPropagation(), allGhana())}>
                    <Icon name="globe" size={16} /> All of Ghana
                  </button>
                )}
              </div>
              <button className="hs-fx-all" onClick={(e) => (e.stopPropagation(), setSat((s) => !s))} aria-pressed={sat}>
                <Icon name={sat ? 'map' : 'layers'} size={16} /> {sat ? 'Map' : 'Satellite'}
              </button>
            </div>
            {aiBits.length > 0 && (
              <button className="hs-ai-pill" onClick={clearAi} aria-label="Clear the AI filters">
                <Icon name="ai" size={16} />
                <span>{aiBits.join(' · ')}</span>
                <Icon name="close" size={16} />
              </button>
            )}
            {!ai.open && (
              <button
                {...aiFab}
                className={'hs-ai-fab' + (selH || route ? ' up' : ghSel ? ' up g' : '')}
                onClick={(e) => (e.stopPropagation(), setAi((a) => ({ ...a, open: true })), setSel(null))}
                aria-label="Ask AI to narrow your search"
              >
                <Icon name="ai" size={22} />
              </button>
            )}
            {ai.open && (
              <div className="hs-ai" onClick={(e) => e.stopPropagation()}>
                <div className="hs-ai-h">
                  <span className="hs-ai-ic">
                    <Icon name="ai" size={16} />
                  </span>
                  <span className="hs-grow">
                    <b>Ask AGENTX</b>
                    <small>Say what you need. I narrow the map.</small>
                  </span>
                  <button className="ib gh" onClick={() => setAi((a) => ({ ...a, open: false }))} aria-label="Close">
                    <Icon name="close" />
                  </button>
                </div>
                <div className="hs-ai-msgs">
                  {ai.msgs.map((m, i) => (
                    <p key={i} className={'hs-ai-m ' + m.who}>
                      {m.t}
                    </p>
                  ))}
                </div>
                {ai.msgs.length <= 1 && (
                  <div className="hs-ai-tips">
                    {TIPS.map((t) => (
                      <button key={t} className="seg" onClick={() => ask(t)}>
                        {t}
                      </button>
                    ))}
                  </div>
                )}
                <div className="hs-ai-in">
                  <input
                    value={ai.q}
                    onChange={(e) => setAi((a) => ({ ...a, q: e.target.value }))}
                    onKeyDown={(e) => e.key === 'Enter' && ask(ai.q)}
                    placeholder="e.g. 4 in a room near KNUST under 5000"
                  />
                  <button className="hs-ai-send" onClick={() => ask(ai.q)} aria-label="Send">
                    <Icon name="send" size={16} />
                  </button>
                </div>
              </div>
            )}
            {/* its card shows once its pop-up is closed */}
            {ghSel && !ghView && (
              <div className="hs-fx-card hs-gcard" onClick={(e) => e.stopPropagation()} style={{ '--hc': GREY }}>
                <div className="hs-gc-top">
                  <span className="hs-logo lg">
                    <Icon name="home" size={16} />
                  </span>
                  <span className="hs-find-t">
                    <b>{ghSel.name}</b>
                    <small>Near {ghRow(ghSel).near} · Not on AGENTX yet</small>
                    <small className="hs-unck">Location not checked</small>
                  </span>
                </div>
                <div className="hs-gc-btns">
                  <button className="btn sec sm" onClick={() => directions({ ...ghSel, grey: true })} disabled={routing}>
                    <Icon name="directions" size={16} /> {routing ? 'Finding…' : 'Directions'}
                  </button>
                  <a className="btn sec sm" href={ghRow(ghSel).gmap} target="_blank" rel="noreferrer">
                    <Icon name="pin" size={16} /> See on Google Maps
                  </a>
                </div>
                <button className="hs-claim" onClick={ghRow(ghSel).claim}>
                  Is this your hostel? <b>Claim it</b>
                </button>
              </div>
            )}
            {selH && (
              <div className="hs-fx-card" onClick={(e) => e.stopPropagation()} style={{ '--hc': selH.color }}>
                {logo(selH, true)}
                <span className="hs-find-t">
                  <b>{selH.name}</b>
                  <RatingBadge rating={selH.rating} />
                  <small>{selH.campus}</small>
                  <small>{rowOf(selH).fromText}</small>
                </span>
                <span className={rowOf(selH).freeCls}>{rowOf(selH).freeText}</span>
                <button className="ib hs-dir" onClick={() => directions(selH)} disabled={routing} aria-label="Directions" title="Directions">
                  <Icon name="directions" size={18} />
                </button>
                <button className="btn sm hs-btn" onClick={rowOf(selH).open}>
                  View
                </button>
              </div>
            )}
            {route && !selH && !ghSel && <RouteCard route={route} onClose={closeRoute} onOpen={route.to.grey ? null : () => rowOf(route.to).open()} />}
          </div>
        )}

        {/* the list: AGENTX hostels first, then grey ones when searching or a campus is picked */}
        {view === 'list' && (
          <div className="hs-scroll">
            <div className="hs-in">
              <p className="hs-lead">Hostels on AGENTX show real free beds and fees. Never pay anyone to &quot;find&quot; you a bed.</p>
              {findList.map((x) => {
                const r = rowOf(x);
                return (
                  <button key={x.id} className="hs-find" onClick={r.open} style={{ '--hc': x.color }}>
                    {logo(x)}
                    <span className="hs-find-t">
                      <b>{x.name}</b>
                      <RatingBadge rating={x.rating} />
                      <small>
                        {x.campus} · {hsTypeName(typeOf(x.campus))}
                      </small>
                      <small>{r.fromText}</small>
                    </span>
                    <span className={r.freeCls}>{r.freeText}</span>
                  </button>
                );
              })}
              {ghList.length > 0 && (
                <>
                  <p className="hs-gh-h">
                    Not on AGENTX yet ({ghList.length > 40 ? '40 of ' + ghList.length : ghList.length}). Names and places from OpenStreetMap, no prices or beds.
                  </p>
                  {ghList.slice(0, 40).map((g) => {
                    const r = ghRow(g);
                    return (
                      <div
                        key={g.id}
                        className="hs-find hs-gfind"
                        style={{ '--hc': GREY }}
                        onClick={(e) => !e.target.closest('a, button') && setGhView(g)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => e.key === 'Enter' && e.target === e.currentTarget && setGhView(g)}
                      >
                        <div className="hs-gc-top">
                          <span className="hs-logo">
                            <Icon name="home" size={16} />
                          </span>
                          <span className="hs-find-t">
                            <b>{g.name}</b>
                            <small>Near {r.near} · Not on AGENTX yet</small>
                            <small className="hs-unck">Location not checked</small>
                          </span>
                        </div>
                        <div className="hs-gc-btns">
                          <a className="btn sec sm" href={r.gmap} target="_blank" rel="noreferrer">
                            <Icon name="pin" size={16} /> See on Google Maps
                          </a>
                        </div>
                        <button className="hs-claim" onClick={r.claim}>
                          Is this your hostel? <b>Claim it</b>
                        </button>
                      </div>
                    );
                  })}
                </>
              )}
              {data && !shown.length && !ghList.length && (
                <div className="hs-empty hs-gm">
                  <p>No hostels match on AGENTX yet.</p>
                  {dym}
                  <p className="hs-gm-s">Google Maps may know it and can give you directions.</p>
                  <a className="btn sec sm" href={gm.url} target="_blank" rel="noreferrer">
                    <Icon name="directions" size={16} /> {gm.text}
                  </a>
                </div>
              )}
              {data && <NearLinks title="Hostels by school" />}
            </div>
          </div>
        )}
      </div>

      {ghView && (
        <GreyHostel
          g={ghView}
          near={ghRow(ghView).near}
          gmap={ghRow(ghView).gmap}
          onMap={() => (setGhView(null), pickCampus([ghView.home]), setView('map'), setGhost(ghView.id))}
          onClaim={ghRow(ghView).claim}
          onClose={() => setGhView(null)}
        />
      )}

      {picking && (
        <CampusPicker
          value={F.campus}
          counts={counts}
          onPick={(c) => (pickCampus([c.name]), setF((f) => ({ ...f, type: '' })), setPicking(false))}
          onClose={() => setPicking(false)}
        />
      )}
    </div>
  );
}

// Google Maps directions to a hostel (their app gives turn-by-turn)
const dirUrl = (h) => `https://www.google.com/maps/dir/?api=1&destination=${h.lat},${h.lng}`;

// the road route card: time and distance, Google Maps for turn-by-turn, View for AGENTX hostels
function RouteCard({ route, onClose, onOpen }) {
  const h = route.to;
  const walk = route.km <= 3 ? Math.max(1, Math.round((route.km / 4.8) * 60)) : 0;
  return (
    <div className="hs-fx-card hs-rcard" onClick={(e) => e.stopPropagation()}>
      <div className="hs-gc-top">
        <span className="hs-rc-ic">
          <Icon name="directions" />
        </span>
        <span className="hs-find-t">
          <b>
            {tripTime(route.min)} <small>by road · {route.km} km</small>
          </b>
          <small>To {h.name}</small>
          {walk > 0 && <small className="hs-rc-walk">About {walk} min on foot</small>}
        </span>
        <button className="ib gh" onClick={onClose} aria-label="Close directions">
          <Icon name="close" size={16} />
        </button>
      </div>
      <div className="hs-gc-btns">
        <a className="btn pri sm" href={dirUrl(h)} target="_blank" rel="noreferrer">
          <Icon name="pin" size={16} /> See on Google Maps
        </a>
        {onOpen && (
          <button className="btn sec sm" onClick={onOpen}>
            View hostel
          </button>
        )}
      </div>
    </div>
  );
}

import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Icon from '../../components/Icon.jsx';
import LocationMap from '../../components/LocationMap.jsx';
import CodeField from '../../components/CodeField.jsx';
import LegalBox from '../../components/LegalBox.jsx';
import { api } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.jsx';
import { useToast } from '../../lib/toast.jsx';
import { phoneOk, typePhone } from '../../lib/phone.js';
import { money } from '../../lib/rooms.js';
import { typeGps, gpsOk } from '../../lib/roomForm.js';
import { uploadFile } from '../../lib/upload.js';
import {
  HS_LOOKS,
  HS_PLANS,
  HS_RULES0,
  hsFeats,
  hsFloorName,
  hsInitials,
  hsSave,
  hsTypeName,
  rememberManager,
  setCurHostel,
  setSide,
  sizeName,
} from '../../lib/hostels.js';
import CampusPicker from './CampusPicker.jsx';
import './hostels.css';

const STEPS = ['Hostel', 'Logo', 'Rooms', 'Photos', 'Rules', 'Fees', 'Plan'];
const TITLES = ['Your hostel', 'Logo and colour', 'Blocks, floors, rooms and beds', 'Photos', 'House rules', 'Fees', 'Choose a plan'];
const TITLE_ICON = ['home', 'sparkle', 'door', 'camera', 'file', 'cash', 'tag'];
// a bedroom, kitchen and bathroom picture for each room size; kitchen and bathroom can be own, shared or none
const SLOTS = [
  ['bed', 'Bedroom', 'door'],
  ['kitchen', 'Kitchen', 'kitchen'],
  ['bath', 'Bathroom', 'bath'],
];
const USE = {
  kitchen: [
    ['own', 'Own kitchen'],
    ['shared', 'Shared'],
    ['none', 'No kitchen'],
  ],
  bath: [
    ['own', 'Own bathroom'],
    ['shared', 'Shared'],
    ['none', 'None'],
  ],
};
const USE_ICON = { own: 'user', shared: 'users', none: 'close' };
const BL = (i) => String.fromCharCode(65 + i);
const groups = (fl) => fl.types.map((g) => ({ rooms: Number(g.rooms) || 0, beds: Number(g.beds) || 1 }));
const fRooms = (fl) => groups(fl).reduce((c, g) => c + g.rooms, 0);
const fBeds = (fl) => groups(fl).reduce((c, g) => c + g.rooms * g.beds, 0);
const roomsOf = (b) => b.floors.reduce((c, fl) => c + fRooms(fl), 0);
const bedsOf = (b) => b.floors.reduce((c, fl) => c + fBeds(fl), 0);
const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);

// List my hostel: 7 steps (Hostel, Logo, Rooms, Photos, Rules, Fees, Plan), then the hostel's dashboard
export default function ListHostel() {
  const { user, setUser } = useAuth();
  const nav = useNavigate();
  const say = useToast();
  const [step, setStep] = useState(0);
  const [err, setErr] = useState('');
  const [f, setF] = useState(() => ({
    name: '',
    campus: null,
    pin: null,
    gps: '',
    mgr: user?.name || '',
    phone: user ? typePhone(user.phone) : '',
    mk: '',
    color: HS_LOOKS[0].c,
    grad: '',
    logo: null,
    layout: [{ floors: [{ types: [{ rooms: 4, beds: 4 }] }] }],
    bsel: 0,
    fees: { 4: '4200' },
    photos: { hostel: [], rooms: {} },
    rules: HS_RULES0.map((t) => ({ t, on: true })),
    newRule: '',
    parts: 2,
    plan: 'pro',
    terms: false,
  }));
  const [picking, setPicking] = useState(false);
  const [loc, setLoc] = useState({ busy: false, err: '' });
  const [menu, setMenu] = useState(''); // kitchen / bathroom drop-down that is open
  const [legal, setLegal] = useState('');
  const [codeBox, setCodeBox] = useState(null); // { code, devCode } while checking a new number
  const [busy, setBusy] = useState(false);
  const set = (o) => setF((x) => ({ ...x, ...o }));

  // start each step at the top
  useEffect(() => {
    document.querySelector('.hs-setup .hs-scroll')?.scrollTo(0, 0);
  }, [step]);

  // ---- rooms: every block and floor can be different ----
  const LAY = f.layout;
  const bi = Math.min(f.bsel, LAY.length - 1);
  const cur = LAY[bi];
  const feeOf = (n) => Number(f.fees[n]) || 0;
  const usedSizes = [...new Set(LAY.flatMap((b) => b.floors.flatMap((fl) => groups(fl).map((g) => g.beds))))].sort((a, b) => a - b);
  const totalRooms = LAY.reduce((a, b) => a + roomsOf(b), 0);
  const totalBeds = LAY.reduce((a, b) => a + bedsOf(b), 0);
  const fullPay = LAY.reduce((a, b) => a + b.floors.reduce((c, fl) => c + groups(fl).reduce((d, g) => d + g.rooms * g.beds * feeOf(g.beds), 0), 0), 0);
  const fee = usedSizes.length ? Math.min(...usedSizes.map(feeOf)) : 0;
  const setLay = (L, extra) => set({ layout: L, ...extra });
  const setBlock = (fn) => setLay(LAY.map((b, j) => (j === bi ? fn(b) : b)));
  const setFloor = (i, fn) => setBlock((b) => ({ ...b, floors: b.floors.map((fl, k) => (k === i ? { types: fn(groups(fl)) } : fl)) }));
  const firstSize = (b) => (b?.floors.length ? groups(b.floors[0])[0] : { rooms: 4, beds: 4 });

  // ---- where the hostel is ----
  const school = f.campus ? [f.campus.lat, f.campus.lng] : null;
  const center = useMemo(() => (f.campus ? [f.campus.lat, f.campus.lng] : [7.95, -1.03]), [f.campus]);
  const useMyLocation = () => {
    if (!navigator.geolocation) return setLoc({ busy: false, err: "This browser can't find your location. Try another browser." });
    setLoc({ busy: true, err: '' });
    navigator.geolocation.getCurrentPosition(
      (p) => {
        set({ pin: { lat: p.coords.latitude, lng: p.coords.longitude, here: true } });
        setLoc({ busy: false, err: '' });
        say('Pin placed where you are now.');
      },
      (e) =>
        setLoc({
          busy: false,
          err:
            e.code === 1
              ? 'Location is blocked. Allow location for this site in your browser, then try again.'
              : "We couldn't find where you are. Go outside or near a window, then try again.",
        }),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  };

  // ---- pictures stay on this phone until the hostel is created ----
  const readPic = (e, done) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) done({ file, src: URL.createObjectURL(file) });
  };
  const roomPh = (n) => ({ bed: null, kitchen: null, bath: null, kitchenUse: 'shared', bathUse: 'shared', ...f.photos.rooms[n] });
  const putRoom = (n, patch) => set({ photos: { ...f.photos, rooms: { ...f.photos.rooms, [n]: { ...roomPh(n), ...patch } } } });
  const hostelPics = f.photos.hostel;

  // ---- what's missing on each step, in the order it is asked ----
  const problem = () => {
    if (step === 0) {
      if (!f.name.trim()) return 'Enter the hostel name';
      if (!f.campus) return 'Pick the school your hostel is near';
      if (!f.pin) return 'Stand at the hostel and tap Use my current location';
      if (!gpsOk(f.gps)) return 'Enter the GPS address like AK-039-5028';
      if (!f.mgr.trim()) return "Enter the manager's name";
      if (!phoneOk(f.phone)) return 'Enter a 10-digit phone number starting with 0';
    }
    if (step === 2) {
      if (!totalRooms) return 'Add at least one room';
      const n = usedSizes.find((s) => !(feeOf(s) > 0));
      if (n) return 'Enter the fee for ' + sizeName(n);
    }
    if (step === 4 && !f.rules.some((r) => r.on)) return 'Keep at least one house rule';
    return '';
  };
  const next = () => {
    const e = problem();
    if (e) return setErr(e);
    setErr('');
    if (step < 6) return setStep(step + 1);
    if (!f.terms) return setErr('Tick the box to agree to the AGENTX terms');
    create();
  };

  // ---- create: check a number that isn't signed in here, then upload the pictures ----
  const phone = f.phone.replace(/\s/g, '');
  const sendCode = async () => {
    const d = await api('/hostels/code', { method: 'POST', body: { phone, for: 'list' } });
    setCodeBox((b) => ({ code: b?.code || '', devCode: d.devCode || '' }));
  };
  const create = async (code) => {
    setErr('');
    setBusy(true);
    try {
      if (user?.phone !== phone && !code) {
        await sendCode();
        return;
      }
      const body = {
        name: f.name.trim(),
        campus: f.campus.name,
        lat: f.pin.lat,
        lng: f.pin.lng,
        gps: f.gps,
        mgr: f.mgr.trim(),
        phone,
        mk: f.mk,
        color: f.color,
        grad: f.grad,
        layout: LAY,
        fees: f.fees,
        rules: f.rules.filter((r) => r.on).map((r) => r.t),
        parts: f.parts,
        plan: f.plan,
        agreed: true,
        code,
      };
      const { hostel } = await api('/hostels', { method: 'POST', body });
      setCodeBox(null);
      if (user?.phone !== phone) setUser((await api('/auth/me')).user);
      await saveMedia(hostel.id);
      setCurHostel(hostel.id);
      rememberManager(true);
      setSide('hostels');
      say(hostel.name + ' is ready. Your first semester is free.');
      nav('/hostel', { replace: true });
    } catch (e) {
      if (codeBox) setCodeBox((b) => ({ ...b, code: '' }));
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };
  // the logo and pictures go up once the account exists; a failed one is skipped and can be added later in Photos
  const saveMedia = async (id) => {
    const up = async (p) => (p?.file ? (await uploadFile(p.file).catch(() => null))?.url || null : null);
    const photos = [];
    for (const p of hostelPics) photos.push({ slot: 'hostel', url: await up(p) });
    for (const n of usedSizes) {
      const R = roomPh(n);
      photos.push({ slot: 'bed', beds: n, url: await up(R.bed) });
      photos.push({ slot: 'kitchen', beds: n, use: R.kitchenUse, url: R.kitchenUse === 'none' ? null : await up(R.kitchen) });
      photos.push({ slot: 'bath', beds: n, use: R.bathUse, url: R.bathUse === 'none' ? null : await up(R.bath) });
    }
    const logo = await up(f.logo);
    await api('/hostels/' + id + '/media', { method: 'PUT', body: { logo, photos } }).catch(() =>
      say('Some pictures did not upload. Add them again in Photos.'),
    );
  };

  const looks = { '--hc': f.color, '--hg': f.grad || f.color };
  const partText = fee
    ? f.parts > 1
      ? f.parts + ' parts, from ' + money(Math.ceil(fee / f.parts)) + ' per bed'
      : 'Paid once, from ' + money(fee) + ' per bed'
    : 'Enter the bed fees first';

  return (
    <div className="hs-root" style={looks}>
      <div className="hs-page hs-setup">
        <div className="hs-bar">
          <button className="hs-back" onClick={() => nav('/hostels')} aria-label="Cancel">
            <Icon name="close" />
          </button>
          <span className="lr-title">
            <b>List my hostel</b>
            <small>
              Step {step + 1} of 7 · {STEPS[step]}
            </small>
          </span>
        </div>
        {/* step dots: done steps can be opened again */}
        <div className="hs-steps lr-steps">
          {STEPS.map((name, i) => (
            <button
              key={name}
              className={'fs-step' + (i < step ? ' done' : i === step ? ' now' : '')}
              onClick={() => i < step && (setStep(i), setErr(''))}
              disabled={i >= step}
              aria-label={i < step ? 'Go back to ' + name : name}
              title={i < step ? 'Go back to ' + name : name}
            >
              <span className="fs-dot">{i < step ? '✓' : i + 1}</span>
              <small className="fs-name">{name}</small>
            </button>
          ))}
        </div>

        <div className="hs-scroll">
          <div className="hs-in hs-narrow">
            <h2 className="hs-h2 hs-h2i">
              <span className="hs-h2-ic">
                <Icon name={TITLE_ICON[step]} />
              </span>
              {TITLES[step]}
            </h2>

            {/* 1. name, school, place and the manager */}
            {step === 0 && (
              <>
                <div className="hs-col">
                  <label className="hs-f">
                    <span className="lbl">Hostel name</span>
                    <input className="in" value={f.name} onChange={(e) => set({ name: e.target.value })} placeholder="Unity Hostel" />
                  </label>
                  <div className="hs-f">
                    <span className="lbl">School nearby</span>
                    <button className={'hs-cpick' + (f.campus ? ' on' : '')} onClick={() => setPicking(true)}>
                      <Icon name="school" />
                      <span className="hs-grow">
                        <b>{f.campus ? f.campus.name : 'Pick a university or college'}</b>
                        <small>{f.campus ? hsTypeName(f.campus.type) : 'Universities, technical universities, colleges and nursing schools'}</small>
                      </span>
                      <Icon name="next" />
                    </button>
                  </div>
                  <div className="hs-f">
                    <span className="lbl">Where the hostel is</span>
                    <div className="hs-lmap">
                      <LocationMap center={center} pin={f.pin} dot={school} zoom={f.campus ? 14 : 6} label="Map showing where the hostel is" />
                    </div>
                    <button className="btn pri sm hs-lhere" onClick={useMyLocation} disabled={loc.busy}>
                      <Icon name="locate" size={16} /> {loc.busy ? 'Finding you…' : 'Use my current location'}
                    </button>
                    <span className={loc.err ? 'err' : 'hint'}>
                      {loc.err ||
                        (f.pin?.here
                          ? 'Pin placed where you are now. Now type the Ghana Post GPS address.'
                          : !f.campus
                            ? 'Pick the school first and the map zooms to it.'
                            : 'The school is the blue dot. Stand at the hostel and tap Use my current location.')}
                    </span>
                  </div>
                  <label className="hs-f">
                    <span className="lbl">Ghana Post GPS address</span>
                    <input
                      className="in"
                      value={f.gps}
                      onChange={(e) => set({ gps: typeGps(e.target.value) })}
                      placeholder="AK-039-5028"
                      autoCapitalize="characters"
                    />
                    <span className={f.gps && !gpsOk(f.gps) ? 'err' : 'hint'}>
                      {!f.gps
                        ? 'On the Ghana Post GPS app, or the plate on the building.'
                        : gpsOk(f.gps)
                          ? 'Looks right.'
                          : 'Format: two letters, then numbers, like AK-039-5028.'}
                    </span>
                  </label>
                </div>
                <div className="hs-col">
                  <label className="hs-f">
                    <span className="lbl">Manager&apos;s full name</span>
                    <input className="in" value={f.mgr} onChange={(e) => set({ mgr: e.target.value })} placeholder="Grace Asante" />
                  </label>
                  <label className="hs-f">
                    <span className="lbl">Manager&apos;s phone number</span>
                    <span className="phone-in">
                      <span className="phone-flag" aria-hidden="true">
                        <i className="gh-flag" />
                        GH
                      </span>
                      <input
                        type="tel"
                        inputMode="tel"
                        value={f.phone}
                        onChange={(e) => set({ phone: typePhone(e.target.value) })}
                        placeholder="027 700 0000"
                      />
                    </span>
                  </label>
                  <small className="hs-note">You sign in with this number. If you already use AGENTX, use the same number.</small>
                  <label className="hs-f">
                    <span className="lbl">Marketer code (optional)</span>
                    <input
                      className="in"
                      value={f.mk}
                      onChange={(e) => set({ mk: e.target.value.toUpperCase().replace(/\s/g, '').slice(0, 8) })}
                      placeholder="MK-YAW24"
                    />
                    <span className="hint">Did an AGENTX marketer help you? Type their code.</span>
                  </label>
                </div>
              </>
            )}

            {/* 2. logo or initials, and the hostel's colour */}
            {step === 1 && (
              <>
                <div className="hs-prev">
                  {f.logo ? <img className="hs-logo lg" src={f.logo.src} alt="" /> : <span className="hs-logo lg">{hsInitials(f.name)}</span>}
                  <span>
                    <b>{f.name.trim() || 'Your hostel'}</b>
                    <small>{f.campus?.name}</small>
                  </span>
                </div>
                <div className="hs-f">
                  <span className="lbl">Logo</span>
                  <div className="hs-row">
                    <label className="btn sec hs-up">
                      <Icon name="camera" /> Upload a logo
                      <input type="file" accept="image/*" onChange={(e) => readPic(e, (p) => set({ logo: p }))} style={{ display: 'none' }} />
                    </label>
                    {f.logo && (
                      <button className="btn ghost" onClick={() => set({ logo: null })}>
                        Use initials
                      </button>
                    )}
                  </div>
                  <small className="hs-note">No logo yet? We use the hostel&apos;s initials.</small>
                </div>
                <div className="hs-f">
                  <span className="lbl">Hostel colour</span>
                  <div className="hs-sws">
                    {HS_LOOKS.map((o) => (
                      <button
                        key={o.c + o.g}
                        className={'hs-sw' + (o.g ? ' grad' : '') + (f.color === o.c && f.grad === o.g ? ' on' : '')}
                        onClick={() => set({ color: o.c, grad: o.g })}
                        style={{ background: o.g || o.c }}
                        aria-label={o.g ? 'Pick this gradient' : 'Pick this colour'}
                      />
                    ))}
                  </div>
                </div>
              </>
            )}

            {/* 3. blocks, floors, room sizes and the fee per bed */}
            {step === 2 && (
              <>
                <div className="hs-btabs">
                  {LAY.map((b, i) => (
                    <button key={i} className={'hs-btab' + (i === bi ? ' on' : '')} onClick={() => set({ bsel: i })}>
                      <b>Block {BL(i)}</b>
                      <small>
                        {plural(b.floors.length, 'floor', 'floors')} · {bedsOf(b)} beds
                      </small>
                    </button>
                  ))}
                  {LAY.length < 8 && (
                    <button className="hs-btab add" onClick={() => setLay([...LAY, { floors: [{ types: [{ ...firstSize(cur) }] }] }], { bsel: LAY.length })}>
                      <Icon name="plus" />
                      <b>Add block</b>
                    </button>
                  )}
                </div>
                <div className="hs-bhead">
                  <span className="hs-grow">
                    <b>Block {BL(bi)}</b>
                    <small>
                      {plural(cur.floors.length, 'floor', 'floors')}, {roomsOf(cur)} rooms, {bedsOf(cur)} beds
                    </small>
                  </span>
                  {LAY.length > 1 && (
                    <button
                      className="btn sm ghost"
                      onClick={() =>
                        setLay(
                          LAY.filter((_, j) => j !== bi),
                          { bsel: Math.max(0, bi - 1) },
                        )
                      }
                    >
                      Remove block
                    </button>
                  )}
                </div>
                <div className="hs-steps hs-floors">
                  {cur.floors.map((fl, i, arr) => {
                    const G = groups(fl);
                    const free = [1, 2, 3, 4, 5, 6, 7, 8].filter((n) => !G.some((g) => g.beds === n));
                    return (
                      <div key={i} className="hs-floor">
                        <div className="hs-floor-h">
                          <b>{hsFloorName(i)}</b>
                          <small>
                            {plural(fRooms(fl), 'room', 'rooms')}, {fBeds(fl)} beds
                          </small>
                          {arr.length > 1 && (
                            <button
                              className="hs-fx-x"
                              onClick={() => setBlock((b) => ({ ...b, floors: b.floors.filter((_, k) => k !== i) }))}
                              aria-label="Remove floor"
                            >
                              <Icon name="close" />
                            </button>
                          )}
                        </div>
                        {G.map((g, gi) => {
                          const setG = (p) => setFloor(i, (L) => L.map((x, j) => (j === gi ? { ...x, ...p } : x)));
                          const tb = g.rooms * g.beds;
                          return (
                            <div key={gi} className="hs-grp">
                              <div className="hs-grp-r">
                                <span className="hs-grp-l">Beds in a room</span>
                                <div className="hs-bstep">
                                  <button onClick={() => setG({ beds: g.beds - 1 })} disabled={g.beds <= 1} aria-label="Fewer beds in a room">
                                    −
                                  </button>
                                  <b>{g.beds}</b>
                                  <button onClick={() => setG({ beds: g.beds + 1 })} disabled={g.beds >= 8} aria-label="More beds in a room">
                                    +
                                  </button>
                                </div>
                                <span className="hs-grp-t">
                                  <small>Total</small>
                                  <b>{plural(tb, 'bed', 'beds')}</b>
                                </span>
                              </div>
                              <div className="hs-grp-r">
                                <label className="hs-grp-in">
                                  <span>Number of rooms</span>
                                  <input
                                    className="in hs-rooms-in"
                                    inputMode="numeric"
                                    value={g.rooms ? String(g.rooms) : ''}
                                    onChange={(e) => setG({ rooms: Math.min(60, Number(e.target.value.replace(/\D/g, '')) || 0) })}
                                    placeholder="0"
                                  />
                                </label>
                                {G.length > 1 && (
                                  <button
                                    className="hs-fx-x"
                                    onClick={() => setFloor(i, (L) => L.filter((_, j) => j !== gi))}
                                    aria-label="Remove this room size"
                                  >
                                    <Icon name="trash" />
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                        {free.length > 0 && G.length < 5 && (
                          <button className="hs-addsize" onClick={() => setFloor(i, (L) => [...L, { rooms: 1, beds: free.includes(2) ? 2 : free[0] }])}>
                            <Icon name="plus" /> Another room size on this floor
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
                {cur.floors.length < 10 && (
                  <button
                    className="btn block ghost"
                    onClick={() => setBlock((b) => ({ ...b, floors: [...b.floors, { types: [{ ...groups(b.floors[b.floors.length - 1])[0] }] }] }))}
                  >
                    <Icon name="plus" /> Add a floor to Block {BL(bi)}
                  </button>
                )}
                <div className="hs-f hs-feef">
                  <span className="lbl">Fee per bed for a semester</span>
                  <div className="hs-feegrid">
                    {usedSizes.map((n) => (
                      <div key={n} className="hs-feerow">
                        <span>{sizeName(n)}</span>
                        <span className="hs-money">
                          GH₵
                          <input
                            inputMode="numeric"
                            value={f.fees[n] || ''}
                            onChange={(e) => set({ fees: { ...f.fees, [n]: e.target.value.replace(/\D/g, '').slice(0, 6) } })}
                            placeholder="0"
                            aria-label={'Fee for ' + sizeName(n)}
                          />
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="hs-sum">
                  <b>
                    {totalBeds} beds in {totalRooms} rooms, {plural(LAY.length, 'block', 'blocks')}
                  </b>
                  {fullPay > 0 && <small>Up to {money(fullPay)} a semester when full</small>}
                </div>
                <small className="hs-note">You can change single rooms and fees later in Rooms and beds.</small>
              </>
            )}

            {/* 4. pictures of the hostel and of each room size */}
            {step === 3 && (
              <>
                <p className="hs-lead">
                  Students choose with their eyes. Add pictures of the hostel and of each room type you set up. You can add or change them later in Photos.
                </p>
                <div className="hs-f hs-phcard">
                  <span className="lbl">Pictures of the hostel · {hostelPics.length} of 6</span>
                  <small className="hs-note">The building, gate, compound and common areas. Students see these first.</small>
                  <div className="hs-pics">
                    {hostelPics.map((p, i) => (
                      <span key={p.src} className="hs-pic">
                        <img src={p.src} alt="Hostel picture" />
                        <button
                          className="hs-pic-x"
                          onClick={() => set({ photos: { ...f.photos, hostel: hostelPics.filter((_, j) => j !== i) } })}
                          aria-label="Remove picture"
                        >
                          <Icon name="close" />
                        </button>
                      </span>
                    ))}
                    {hostelPics.length < 6 && (
                      <label className="hs-pic add">
                        <Icon name="camera" />
                        <span>Add picture</span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => readPic(e, (p) => set({ photos: { ...f.photos, hostel: [...hostelPics, p].slice(0, 6) } }))}
                          style={{ display: 'none' }}
                        />
                      </label>
                    )}
                  </div>
                </div>
                <span className="lbl hs-phsep">Pictures of each room type</span>
                {usedSizes.map((n) => {
                  const R = roomPh(n);
                  const need = SLOTS.filter(([k]) => k === 'bed' || R[k + 'Use'] !== 'none');
                  const done = need.filter(([k]) => R[k]).length;
                  return (
                    <div key={n} className="hs-phroom">
                      <div className="hs-phroom-h">
                        <b>{sizeName(n)}</b>
                        <span className={'hs-chip' + (done === need.length ? ' ok' : '')}>
                          {done} of {need.length} pictures
                        </span>
                      </div>
                      <div className="hs-slots">
                        {SLOTS.map(([k, label, ic]) => {
                          const off = k !== 'bed' && R[k + 'Use'] === 'none';
                          const use = R[k + 'Use'];
                          const id = n + k;
                          return (
                            <div key={k} className="hs-slot">
                              {off ? (
                                <span className="hs-pic off">
                                  <Icon name={ic} />
                                  <span>{k === 'kitchen' ? 'No kitchen' : 'No bathroom'}</span>
                                </span>
                              ) : R[k] ? (
                                <span className="hs-pic">
                                  <img src={R[k].src} alt={label} />
                                  <button className="hs-pic-x" onClick={() => putRoom(n, { [k]: null })} aria-label="Remove picture">
                                    <Icon name="close" />
                                  </button>
                                </span>
                              ) : (
                                <label className="hs-pic add">
                                  <Icon name={ic} />
                                  <span>Add</span>
                                  <input type="file" accept="image/*" onChange={(e) => readPic(e, (p) => putRoom(n, { [k]: p }))} style={{ display: 'none' }} />
                                </label>
                              )}
                              <b className="hs-slot-t">{label}</b>
                              {/* kitchen and bathroom: own, shared or none */}
                              {k !== 'bed' && (
                                <div className="hs-dd">
                                  <button
                                    className="hs-dd-b"
                                    onClick={() => setMenu(menu === id ? '' : id)}
                                    aria-label={label + ': ' + (USE[k].find((u) => u[0] === use) || USE[k][1])[1]}
                                  >
                                    <Icon name={USE_ICON[use]} size={16} />
                                    <span>{(USE[k].find((u) => u[0] === use) || USE[k][1])[1]}</span>
                                    <Icon name="next" size={16} />
                                  </button>
                                  {menu === id && (
                                    <>
                                      <div className="hs-dd-bg" onClick={() => setMenu('')} />
                                      <div className="hs-dd-m" role="menu">
                                        {USE[k].map(([v, t]) => (
                                          <button
                                            key={v}
                                            className={'hs-dd-o' + (use === v ? ' on' : '')}
                                            onClick={() => (putRoom(n, { [k + 'Use']: v }), setMenu(''))}
                                            role="menuitem"
                                          >
                                            <Icon name={USE_ICON[v]} size={16} />
                                            <span>{t}</span>
                                          </button>
                                        ))}
                                      </div>
                                    </>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </>
            )}

            {/* 5. house rules: tap to switch one off, or add your own */}
            {step === 4 && (
              <>
                <p className="hs-lead">Students must accept these before they get their room. Tap a rule to switch it off.</p>
                <div className="hs-rules">
                  {f.rules.map((r, i) => (
                    <button
                      key={i}
                      className={'hs-rule' + (r.on ? ' on' : '')}
                      onClick={() => set({ rules: f.rules.map((x, j) => (j === i ? { ...x, on: !x.on } : x)) })}
                    >
                      <span className="hs-tick">
                        <Icon name="check" size={14} />
                      </span>
                      {r.t}
                    </button>
                  ))}
                </div>
                <div className="hs-row">
                  <input
                    className="in"
                    value={f.newRule}
                    onChange={(e) => set({ newRule: e.target.value })}
                    onKeyDown={(e) => e.key === 'Enter' && f.newRule.trim() && set({ rules: [...f.rules, { t: f.newRule.trim(), on: true }], newRule: '' })}
                    placeholder="Add your own rule"
                    maxLength={200}
                  />
                  <button className="btn sec" onClick={() => f.newRule.trim() && set({ rules: [...f.rules, { t: f.newRule.trim(), on: true }], newRule: '' })}>
                    Add
                  </button>
                </div>
              </>
            )}

            {/* 6. how students pay the semester fee */}
            {step === 5 && (
              <>
                <p className="hs-lead">Students pay by MoMo in the app and get a receipt. You see who owes at a glance.</p>
                <div className="hs-f hs-full">
                  <span className="lbl">How students pay the semester fee</span>
                  <div className="segs">
                    {[
                      [1, 'Pay in full', 'cash'],
                      [2, '2 parts', 'half'],
                      [3, '3 parts', 'thirds'],
                    ].map(([n, label, ic]) => (
                      <button key={n} className={'seg' + (f.parts === n ? ' on' : '')} onClick={() => set({ parts: n })}>
                        <Icon name={ic} size={16} />
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="hs-sum">
                  <b>{partText}</b>
                  <small>Reminders go out by SMS before each part is due.</small>
                </div>
              </>
            )}

            {/* 7. first semester free, then Basic or Pro */}
            {step === 6 && (
              <>
                <div className="hs-free">
                  <Icon name="sparkle" />
                  <span>
                    <b>Your first semester is free.</b> Your first bill comes when you start the next semester. Launch prices below.
                  </span>
                </div>
                <div className="hs-plans">
                  {['basic', 'pro'].map((k) => {
                    const P = HS_PLANS[k];
                    return (
                      <button key={k} className={'hs-plan' + (k === 'pro' ? ' pop' : '') + (f.plan === k ? ' on' : '')} onClick={() => set({ plan: k })}>
                        <span className="hs-plan-top">
                          <b>{P.name}</b>
                          {P.tag && <span className="hs-plan-tag">{P.tag}</span>}
                        </span>
                        <span className="hs-pricerow">
                          <s className="hs-was">GH₵{P.was}</s>
                          <span className="hs-price">GH₵{P.per}</span>
                          <span className="hs-save">{hsSave(k)}</span>
                        </span>
                        <small className="hs-per">per bed, each semester</small>
                        {totalBeds > 0 && (
                          <small>
                            About {money(P.per * totalBeds)} a semester for {totalBeds} beds
                          </small>
                        )}
                        <span className="hs-feats">
                          {hsFeats(k, f.parts).map((t) => (
                            <span key={t}>
                              <Icon name="check" size={14} />
                              {t}
                            </span>
                          ))}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <button className={'hs-agree' + (f.terms ? ' on' : '')} onClick={() => set({ terms: !f.terms })} role="checkbox" aria-checked={f.terms}>
                  <span className="hs-tick">
                    <Icon name="check" size={14} />
                  </span>
                  I agree to the AGENTX Terms of use and Privacy policy
                </button>
                <span className="lg-links">
                  Read the{' '}
                  <button className="lgd-link" onClick={() => setLegal('terms')}>
                    manager terms
                  </button>{' '}
                  and{' '}
                  <button className="lgd-link" onClick={() => setLegal('privacy')}>
                    privacy policy
                  </button>
                </span>
              </>
            )}

            {err && !codeBox && <span className="err">{err}</span>}
            <div className="hs-foot">
              {step > 0 && (
                <button className="btn ghost" onClick={() => (setStep(step - 1), setErr(''))}>
                  Back
                </button>
              )}
              <button className="btn grow hs-btn" onClick={next} disabled={busy}>
                {step === 6 ? (busy ? 'Creating…' : 'Create my hostel') : 'Next'}
              </button>
            </div>
          </div>
        </div>
      </div>

      {picking && (
        <CampusPicker
          value={f.campus?.name}
          onPick={(c) => {
            set({ campus: c, pin: null });
            setPicking(false);
            if (c.added) say(c.name + ' added. Our team checks new schools before they show to students.');
          }}
          onClose={() => setPicking(false)}
        />
      )}

      {/* a number that isn't signed in on this phone: check it with a code first */}
      {codeBox && (
        <div className="hs-modal-bg" onClick={() => !busy && setCodeBox(null)}>
          <div className="hs-modal" role="dialog" aria-modal="true" aria-label="Check your number" onClick={(e) => e.stopPropagation()}>
            <div className="hs-mh">
              <b>Check your number</b>
              <button className="ib gh" onClick={() => setCodeBox(null)} aria-label="Close">
                <Icon name="close" />
              </button>
            </div>
            <CodeField
              phone={f.phone}
              value={codeBox.code}
              onChange={(code) => setCodeBox((b) => ({ ...b, code }))}
              onResend={() => sendCode().catch((e) => setErr(e.message))}
              devCode={codeBox.devCode}
            />
            {err && <span className="err">{err}</span>}
            <button className="btn block hs-btn" onClick={() => create(codeBox.code)} disabled={busy}>
              {busy ? 'Creating…' : 'Create my hostel'}
            </button>
          </div>
        </div>
      )}
      {legal && <LegalBox start={legal} who="manager" onClose={() => setLegal('')} />}
    </div>
  );
}

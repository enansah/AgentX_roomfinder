import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import Icon from '../../components/Icon.jsx';
import GpsBox from '../../components/GpsBox.jsx';
import Dropdown from '../../components/Dropdown.jsx';
import LocationMap from '../../components/LocationMap.jsx';
import PhotoSlider from '../../components/PhotoSlider.jsx';
import { api } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.jsx';
import { useToast } from '../../lib/toast.jsx';
import { typePhone } from '../../lib/phone.js';
import { money } from '../../lib/rooms.js';
import { uploadFile } from '../../lib/upload.js';
import { checkPhoto, isBlocked } from '../../lib/photoCheck.js';
import PhotoWarn, { PhotoWarnDot } from '../../components/PhotoWarn.jsx';
import { STEP_NAMES, STEP_HERO, REGIONS, OPTIONS, SIZE_LONG, FORM0, months, labelOf, typeGps, gpsOk, photoCount, stepProblems } from '../../lib/roomForm.js';
import { goToError } from '../../lib/goToError.js';
import { useBack } from '../../lib/back.js';
import { useIconPop } from '../../lib/iconPop.js';

// the drop-downs on the Room and Facilities steps: title, form key, icon
const ROOM_GROUPS = [
  ['Room type', 'type', 'home'],
  ['Room size', 'size', 'ruler'],
  ['Advance you ask for', 'adv', 'cash'],
  ['Agreement length', 'agr', 'calendar'],
];
const FAC_GROUPS = [
  ['Water', 'water', 'water'],
  ['Electricity meter', 'meter', 'bolt'],
  ['Washroom', 'washroom', 'bath'],
  ['Kitchen', 'kitchen', 'kitchen'],
  ['Do you live in the house?', 'onSite', 'home'],
  ['Road to the house', 'road', 'map'],
];
const SLOTS = [
  ['room', 'Room'],
  ['kitchen', 'Kitchen'],
  ['washroom', 'Washroom'],
  ['compound', 'Compound'],
];
const MAX_ROOM_PHOTOS = 3;

// the field each step's first problem is about, in the same order as stepProblems, so Next can take them there
const firstField = (step, f, uploading) => {
  if (step === 0) return !f.pin ? 'pin' : 'gps';
  if (step === 1) return ['type', 'size', 'price', 'adv', 'agr'].find((k) => (k === 'price' ? !(Number(f.price) > 0) : !f[k]));
  if (step === 2) return FAC_GROUPS.map((g) => g[1]).find((k) => f[k] === '');
  if (step === 3) return uploading || !f.photos.room.length ? 'photos' : 'phone';
};

// Add a room: five steps (Location, Room, Facilities, Photos, Check), then publish to the map.
// Edit room uses the same form (at /landlord/rooms/:id/edit), filled in from the saved room, and ends with Save changes.
export default function AddRoom() {
  const { user } = useAuth();
  const nav = useNavigate();
  const say = useToast();
  const from = useSearchParams()[0].get('from');
  const { id: editId } = useParams();

  const [step, setStep] = useState(from ? 1 : 0);
  const [f, setF] = useState({ ...FORM0, phone: typePhone(user.phone) });
  const [loading, setLoading] = useState(!!from || !!editId);
  const [loadErr, setLoadErr] = useState(''); // Edit room: the room could not be loaded
  const [tries, setTries] = useState(0); // goes up each time Next is tapped with gaps, to show and shake the list
  const [openDd, setOpenDd] = useState(''); // which drop-down is open
  const [loc, setLoc] = useState({ busy: false, err: '' });
  const [uploading, setUploading] = useState({}); // slot → true while its photo uploads
  const [photoWarn, setPhotoWarn] = useState(null); // a dark or blurry photo: { slot, kind, url }
  const [serverErr, setServerErr] = useState([]);
  const [busy, setBusy] = useState(false);
  const picker = useRef(null);
  const pickFor = useRef('');
  const body = useRef(null);
  // each step's cards slide in one after another and the step's icon bounces, like the account pages
  const popRef = useIconPop(step, false);
  const bodyRef = useCallback((n) => ((body.current = n), popRef(n)), [popRef]);

  const set = (patch) => setF((old) => ({ ...old, ...patch }));
  const anyUploading = Object.values(uploading).some(Boolean);
  const problems = tries ? stepProblems(step, f, anyUploading) : [];
  const shown = problems.length ? problems : serverErr;

  // "Add a different room here": copy the address, house details and shared photos from that room
  useEffect(() => {
    if (!from) return;
    api('/landlord/rooms/' + from)
      .then(({ room: r }) => {
        const shared = (k) => {
          const p = r.photos.find((x) => x.kind === k && x.upload_id);
          return p ? { id: p.upload_id, url: p.url } : null;
        };
        set({
          region: r.region, pin: r.lat != null ? { lat: r.lat, lng: r.lng } : null, gps: r.gps_address || '',
          water: r.water || '', meter: r.meter || '', washroom: r.washroom || '', kitchen: r.kitchen || '',
          onSite: r.landlord_on_site ? 'yes' : 'no', road: r.road || '', phone: typePhone(r.phone || user.phone),
          photos: { room: [], kitchen: shared('kitchen'), washroom: shared('washroom'), compound: shared('compound') },
          sameAs: r.type.toLowerCase(),
        });
      })
      .catch(() => setStep(0)) // room not found: start a fresh form
      .finally(() => setLoading(false));
  }, [from]); // eslint-disable-line react-hooks/exhaustive-deps

  // Edit room: fill the whole form in from the saved room
  useEffect(() => {
    if (!editId) return;
    api('/landlord/rooms/' + editId)
      .then(({ room: r }) => {
        const file = (p) => (p && p.upload_id ? { id: p.upload_id, url: p.url } : null);
        set({
          region: r.region, pin: r.lat != null ? { lat: r.lat, lng: r.lng } : null, gps: r.gps_address || '',
          type: r.type, size: r.size || '', price: String(r.price), adv: r.advance_months, agr: r.agreement_months, rooms: r.rooms_count,
          water: r.water || '', meter: r.meter || '', washroom: r.washroom || '', kitchen: r.kitchen || '',
          onSite: r.landlord_on_site ? 'yes' : 'no', road: r.road || '', phone: typePhone(r.phone || user.phone),
          photos: {
            room: r.photos.filter((p) => p.kind === 'room').map(file).filter(Boolean).slice(0, MAX_ROOM_PHOTOS),
            kitchen: file(r.photos.find((p) => p.kind === 'kitchen')),
            washroom: file(r.photos.find((p) => p.kind === 'washroom')),
            compound: file(r.photos.find((p) => p.kind === 'compound')),
          },
          agreement: r.agreement ? { id: r.agreement.id, url: r.agreement.url } : null,
        });
      })
      .catch((e) => setLoadErr(e.message))
      .finally(() => setLoading(false));
  }, [editId]); // eslint-disable-line react-hooks/exhaustive-deps

  // each new step starts at the top
  useEffect(() => {
    body.current?.scrollTo(0, 0);
  }, [step]);

  const leave = () => nav('/landlord/rooms');
  const back = () => (step === 0 ? leave() : goTo(step - 1));
  // phone Back goes to the step before
  useBack(() => goTo(step - 1), step > 0 && 'step' + step);
  const goTo = (i) => {
    setTries(0);
    setServerErr([]);
    setOpenDd('');
    setStep(i);
  };

  // Next: only moves on when the step is complete; otherwise lists what's missing
  const next = () => {
    if (step === 4) return publish();
    if (stepProblems(step, f, anyUploading).length) return setTries((t) => t + 1), goToError(null, firstField(step, f, anyUploading));
    goTo(step + 1);
  };

  // put the pin where the landlord is standing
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
          err: e.code === 1 ? 'Location is blocked. Allow location for this site in your browser, then try again.' : "We couldn't find where you are. Go outside or near a window, then try again.",
        }),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  };

  // open the phone's camera or gallery for one photo slot (or the agreement)
  const pick = (slot) => {
    pickFor.current = slot;
    picker.current.accept = slot === 'agreement' ? 'image/*,application/pdf' : 'image/*';
    picker.current.value = '';
    picker.current.click();
  };

  // upload the chosen file and put it in its slot; a dark or blurry photo gets a note (it is still kept)
  const onPicked = async (e) => {
    const file = e.target.files[0];
    const slot = pickFor.current;
    if (!file) return;
    setUploading((u) => ({ ...u, [slot]: true }));
    const look = slot === 'agreement' || file.type === 'application/pdf' ? Promise.resolve({ warn: null }) : checkPhoto(file).catch(() => ({ warn: null }));
    try {
      // too dark or blurry to use: not uploaded or added, it has to be retaken
      const first = await look;
      if (isBlocked(first.warn)) return setPhotoWarn({ slot, kind: first.warn, url: URL.createObjectURL(file), blocked: true });
      const up = await uploadFile(file, slot === 'agreement' ? 'agreement' : 'photo');
      const { warn } = first;
      setPhotoWarn(warn ? { slot, kind: warn, url: up.url } : null);
      setF((old) => {
        if (slot === 'agreement') return { ...old, agreement: up };
        if (slot === 'room') return { ...old, photos: { ...old.photos, room: [...old.photos.room, up].slice(0, MAX_ROOM_PHOTOS) } };
        return { ...old, photos: { ...old.photos, [slot]: up } };
      });
    } catch (err) {
      say(err.message);
    } finally {
      setUploading((u) => ({ ...u, [slot]: false }));
    }
  };

  // tap a slot: Room adds another photo (up to 3); the others add one, or take it off if there's one already
  const tapSlot = (k) => {
    if (uploading[k]) return;
    if (k === 'room') return f.photos.room.length < MAX_ROOM_PHOTOS && pick('room');
    if (f.photos[k]) return set({ photos: { ...f.photos, [k]: null } });
    pick(k);
  };
  const dropRoomPhoto = () => set({ photos: { ...f.photos, room: f.photos.room.slice(0, -1) } });

  // the dark or blurry photo note: Retake takes that photo off and opens the camera again; Keep anyway hides the note.
  // A blocked photo was never added: Retake opens the camera again, Remove hides the note.
  const retake = () => {
    const w = photoWarn;
    setPhotoWarn(null);
    if (w.blocked) return pick(w.slot);
    if (w.slot === 'room') set({ photos: { ...f.photos, room: f.photos.room.filter((p) => p.url !== w.url) } });
    else set({ photos: { ...f.photos, [w.slot]: null } });
    pick(w.slot);
  };
  const warnShown = photoWarn && (photoWarn.blocked || (photoWarn.slot === 'room' ? f.photos.room.some((p) => p.url === photoWarn.url) : f.photos[photoWarn.slot]?.url === photoWarn.url));

  // send the room to the server; a new room goes live on the map straight away, an edited one is updated
  const publish = async () => {
    setBusy(true);
    setServerErr([]);
    try {
      await api('/landlord/rooms' + (editId ? '/' + editId : ''), {
        method: editId ? 'PUT' : 'POST',
        body: {
          region: f.region, lat: f.pin?.lat, lng: f.pin?.lng, gps: f.gps, type: f.type, size: f.size, price: Number(f.price),
          adv: f.adv, agr: f.agr, rooms: f.rooms, water: f.water, meter: f.meter, washroom: f.washroom, kitchen: f.kitchen,
          onSite: f.onSite, road: f.road, phone: f.phone,
          photos: { room: f.photos.room.map((p) => p.id), kitchen: f.photos.kitchen?.id, washroom: f.photos.washroom?.id, compound: f.photos.compound?.id },
          agreement: f.agreement?.id,
        },
      });
      say(editId ? 'Changes saved.' : f.sameAs ? 'This room is live too, at the same address.' : 'Your room is live on the map. Tenants can now find it.');
      leave();
    } catch (e) {
      setServerErr([e.message]);
      setTries(0);
      goToError(); // the message, near the bottom
    } finally {
      setBusy(false);
    }
  };

  // one drop-down card (Room and Facilities steps)
  const group = ([title, key, icon]) => {
    const open = openDd === key;
    const cur = OPTIONS[key].find((o) => o.v === f[key]);
    return (
      <div key={key} className={'lr-card lr-ddc' + (open ? ' open' : '')} data-err={key}>
        <span className="lbl">
          <span className="lr-ic">
            <Icon name={icon} size={16} />
          </span>
          {title}
        </span>
        <Dropdown
          label={title}
          text={cur ? cur.short || cur.label : 'Choose'}
          open={open}
          onToggle={() => setOpenDd(open ? '' : key)}
          onClose={() => setOpenDd('')}
          options={OPTIONS[key]}
          value={f[key]}
          onPick={(v) => {
            setOpenDd('');
            set({ [key]: v });
          }}
        />
      </div>
    );
  };

  // unverified landlords can't list yet
  if (!user.verified && !editId) {
    return (
      <div className="page-in">
        <div className="empty">
          <span className="empty-ic">
            <Icon name="shield" size={26} />
          </span>
          <b>Verify your identity</b>
          <span>Finish verifying before you list a room. Tenants trust verified landlords.</span>
          <button className="btn" onClick={() => nav('/landlord/verify', { state: { for: 'list', from: '/landlord/rooms' } })}>
            Verify now
          </button>
        </div>
      </div>
    );
  }

  // Edit room: the room was removed or isn't this landlord's
  if (loadErr) {
    return (
      <div className="page-in">
        <div className="empty">
          <span className="empty-ic">
            <Icon name="door" size={26} />
          </span>
          <b>{loadErr}</b>
          <span>It may have been removed.</span>
          <button className="btn sec" onClick={leave}>
            Back to My rooms
          </button>
        </div>
      </div>
    );
  }

  const hero = STEP_HERO[step];
  const gpsGood = gpsOk(f.gps);
  const roomUrls = f.photos.room.map((p) => p.url);

  return (
    <div className="lr-form">
      {/* top bar: back, title with the step, cancel */}
      <div className="formhead">
        <button className="ib gh" onClick={back} aria-label="Back">
          <Icon name="back" />
        </button>
        <span className="lr-title">
          <b>{editId ? 'Edit room' : 'List a room'}</b>
          <small>
            Step {step + 1} of {STEP_NAMES.length} · {STEP_NAMES[step]}
          </small>
        </span>
        <button className="btn ghost sm" onClick={leave}>
          Cancel
        </button>
      </div>

      {/* step dots: finished steps can be tapped to go back */}
      <div className="formsteps lr-steps">
        {STEP_NAMES.map((name, i) => (
          <button key={name} className={'fs-step' + (i < step ? ' done' : i === step ? ' now' : '')} onClick={() => i < step && goTo(i)} disabled={i >= step} aria-label={i < step ? 'Go back to ' + name : name} title={i < step ? 'Go back to ' + name : name}>
            <span className="fs-dot">{i < step ? '✓' : i + 1}</span>
            <small className="fs-name">{name}</small>
          </button>
        ))}
      </div>

      <div className="form-body" ref={bodyRef}>
        {/* step banner */}
        <div className="lr-hero">
          <span className="lr-hero-ic">
            <Icon name={hero[0]} size={26} />
          </span>
          <span className="lr-hero-t">
            <small>
              Step {step + 1} of {STEP_NAMES.length}
            </small>
            <b>{hero[1]}</b>
            <span>{hero[2]}</span>
          </span>
        </div>

        {loading && <p className="muted">{editId ? 'Loading the room…' : 'Copying the address…'}</p>}

        {/* Step 1: Location */}
        {step === 0 && (
          <div className="locgrid">
            <div className="loc-region lr-card">
              <span className="lbl">
                <span className="lr-ic">
                  <Icon name="pin" size={16} />
                </span>
                Region
              </span>
              <Dropdown
                label="Regions"
                icon="pin"
                text={f.region}
                open={openDd === 'region'}
                onToggle={() => setOpenDd(openDd === 'region' ? '' : 'region')}
                onClose={() => setOpenDd('')}
                options={Object.keys(REGIONS).map((r) => ({ v: r, label: r }))}
                value={f.region}
                onPick={(v) => {
                  setOpenDd('');
                  if (v !== f.region) setLoc({ busy: false, err: '' });
                  set({ region: v, pin: v === f.region ? f.pin : null });
                }}
              />
            </div>
            <label className="loc-gps lr-card" data-err="gps">
              <span className="lbl">
                <span className="lr-ic">
                  <Icon name="locate" size={16} />
                </span>
                Ghana Post GPS address
              </span>
              <GpsBox value={f.gps} onChange={(e) => set({ gps: typeGps(e.target.value) })} placeholder="GA-123-4567" />
              <span className={f.gps && !gpsGood ? 'err' : 'hint'}>{!f.gps ? 'On the Ghana Post GPS app, or the plate on the house.' : gpsGood ? 'Looks right.' : 'Format: two letters, then numbers, like GA-123-4567.'}</span>
            </label>
            <div className="loc-map lr-card" data-err="pin">
              <span className="lbl">
                <span className="lr-ic">
                  <Icon name="map" size={16} />
                </span>
                Where the room is
              </span>
              <LocationMap center={REGIONS[f.region]} pin={f.pin} />
              <button className="btn pri sm" onClick={useMyLocation} disabled={loc.busy}>
                <Icon name="locate" size={16} /> {loc.busy ? 'Finding you…' : 'Use my current location'}
              </button>
              <span className={loc.err ? 'err' : 'hint'}>
                {loc.err || (f.pin?.here ? 'Pin placed where you are now. Now type the Ghana Post GPS address.' : f.pin ? 'Pin placed.' : `Zoomed to ${f.region}. Stand at the house and tap Use my current location.`)}
              </span>
            </div>
          </div>
        )}

        {/* Step 2: Room */}
        {step === 1 && (
          <div className="fstack">
            {f.sameAs && (
              <div className="note">
                <Icon name="pin" size={16} />
                <span>
                  Same address as your {f.sameAs} at {f.gps}. The location, house details and the kitchen, washroom and compound photos are copied. Change anything that is different for this room.
                </span>
              </div>
            )}
            <div className="lr-dd2">{ROOM_GROUPS.map(group)}</div>
            <div className="lr-card">
              <span className="lbl">
                <span className="lr-ic">
                  <Icon name="list" size={16} />
                </span>
                Rooms like this
              </span>
              <div className="lr-count">
                <button className="ib" onClick={() => setF((o) => ({ ...o, rooms: Math.max(1, o.rooms - 1) }))} aria-label="Fewer rooms">
                  <Icon name="minus" />
                </button>
                <b>{f.rooms}</b>
                <button className="ib" onClick={() => setF((o) => ({ ...o, rooms: Math.min(20, o.rooms + 1) }))} aria-label="More rooms">
                  <Icon name="plus" />
                </button>
              </div>
              <span className="hint">Count only rooms with the same type, size and price. A different room gets its own listing: after you publish, tap "Add a different room here" on this listing.</span>
            </div>
            <label className="lr-card" data-err="price">
              <span className="lbl">
                <span className="lr-ic">
                  <Icon name="cash" size={16} />
                </span>
                Rent per month
              </span>
              <span className="price-in">
                GH₵
                <input inputMode="numeric" value={f.price} onChange={(e) => set({ price: e.target.value.replace(/\D/g, '').slice(0, 6) })} placeholder="400" />
                /month
              </span>
              <span className="hint">
                {Number(f.price) > 0 ? 'That is ' + money(f.price * 12) + ' a year.' + (f.adv > 6 ? ' Note: the Rent Act limits advance to 6 months.' : '') : 'Tenants see this per month and per year.'}
              </span>
            </label>
          </div>
        )}

        {/* Step 3: Facilities */}
        {step === 2 && <div className="lr-dd2 lr-dd3">{FAC_GROUPS.map(group)}</div>}

        {/* Step 4: Photos, tenancy agreement and phone number */}
        {step === 3 && (
          <div className="lr-card fstack" data-err="photos">
            <span className="lbl">
              <span className="lr-ic">
                <Icon name="camera" size={16} />
              </span>
              Photos (at least 1 room photo is needed)
            </span>
            <div className="slots">
              {SLOTS.map(([k, label]) => {
                const has = k === 'room' ? roomUrls.length > 0 : !!f.photos[k];
                return (
                  <button key={k} className={'slot' + (has ? ' has' : '')} onClick={() => tapSlot(k)} aria-label={has && k !== 'room' ? label + ' photo, tap to remove' : 'Add a ' + label.toLowerCase() + ' photo'}>
                    {has && k === 'room' && <PhotoSlider urls={roomUrls} />}
                    {has && k !== 'room' && <img src={f.photos[k].url} alt={label} />}
                    {has && <em>{k === 'room' ? `${label} · ${roomUrls.length} of ${MAX_ROOM_PHOTOS}` : label}</em>}
                    {!has && (
                      <>
                        <Icon name="camera" />
                        <span>{uploading[k] ? 'Uploading…' : label}</span>
                        <small>{k === 'room' ? 'Needed · up to 3' : 'Optional'}</small>
                      </>
                    )}
                    {has && uploading[k] && <span className="slot-up">Uploading…</span>}
                    {warnShown && !photoWarn.blocked && photoWarn.slot === k && <PhotoWarnDot />}
                  </button>
                );
              })}
            </div>
            {warnShown && <PhotoWarn kind={photoWarn.kind} src={photoWarn.url} onRetake={retake} onKeep={() => setPhotoWarn(null)} onRemove={() => setPhotoWarn(null)} />}
            <div className="ph-row">
              <span>
                <b>
                  Room photos: {roomUrls.length} of {MAX_ROOM_PHOTOS}
                </b>
                <br />
                <span className="muted-s">Show the room from different sides.</span>
              </span>
              <button className="btn sec sm" onClick={() => tapSlot('room')} disabled={roomUrls.length >= MAX_ROOM_PHOTOS || uploading.room}>
                <Icon name="plus" size={16} /> Add
              </button>
              {roomUrls.length > 0 && (
                <button className="btn ghost sm red" onClick={dropRoomPhoto} aria-label="Remove a room photo">
                  <Icon name="trash" size={16} />
                </button>
              )}
            </div>
            <button className="btn sec block lr-agr" onClick={() => (f.agreement ? set({ agreement: null }) : pick('agreement'))} disabled={uploading.agreement}>
              <Icon name="file" />
              {uploading.agreement ? 'Uploading…' : f.agreement ? 'Tenancy agreement added · tap to remove' : 'Add your tenancy agreement (optional, photo or PDF)'}
            </button>
            {!f.agreement && <small className="agr-hint">You can add it later from Edit room.</small>}
            <label className="lr-card" data-err="phone">
              <span className="lbl">
                <span className="lr-ic">
                  <Icon name="phone" size={16} />
                </span>
                Your phone number
              </span>
              <span className="telin">
                <span className="telpre">
                  <i className="telflag" aria-hidden="true" />
                  GH
                </span>
                <input className="in" type="tel" inputMode="tel" value={f.phone} onChange={(e) => set({ phone: typePhone(e.target.value) })} placeholder="024 123 4567" />
              </span>
              <span className="hint">Tenants reach you through AGENTX calls. Your number stays private.</span>
            </label>
          </div>
        )}

        {/* Step 5: Check */}
        {step === 4 && (
          <div className="fstack">
            <span className="lr-cover">
              <PhotoSlider urls={roomUrls} className="rv-sl" />
            </span>
            <div>
              <b className="rv-price">{money(f.price)}</b>
              <span className="muted-s">/month</span>
            </div>
            <div className="lr-sum">
              {[
                ['Type', f.type, 'door'],
                ['Size', SIZE_LONG[f.size], 'ruler'],
                ['Advance', f.adv && months(f.adv), 'cash'],
                ['Agreement', f.agr && months(f.agr), 'calendar'],
                ['Water', labelOf('water', f.water), 'water'],
                ['Meter', labelOf('meter', f.meter), 'bolt'],
                ['Washroom', labelOf('washroom', f.washroom), 'bath'],
                ['Kitchen', labelOf('kitchen', f.kitchen), 'kitchen'],
                ['GPS address', f.gps, 'locate'],
                ['Region', f.region, 'pin'],
                ['Photos', photoCount(f.photos) + ' added', 'camera'],
                ['Phone', f.phone, 'phone'],
              ].map(([k, v, icon]) => (
                <div className="lr-sit" key={k}>
                  <span className="lr-sic">
                    <Icon name={icon} size={17} />
                  </span>
                  <span className="lr-sit-t">
                    <small>{k}</small>
                    <b>{v || 'Not set'}</b>
                  </span>
                </div>
              ))}
            </div>
            <div className="trust">
              <Icon name="shield" />
              <span>Your room shows with a "Verified landlord" badge because you checked your Ghana Card.</span>
            </div>
          </div>
        )}

        {/* what's still missing (shakes again on each try) */}
        {shown.length > 0 && (
          <div className="lr-probs" role="alert" key={tries}>
            {shown.map((p) => (
              <span key={p}>{p}</span>
            ))}
          </div>
        )}
      </div>

      {/* bottom buttons */}
      <div className="formfoot">
        {step === 4 && (
          <button className="btn sec" onClick={() => goTo(0)} aria-label="Edit all sections from the start" title="Edit all sections from the start">
            <Icon name="edit" size={16} /> Edit
          </button>
        )}
        <button className="btn pri" onClick={next} disabled={busy || loading}>
          {busy ? (editId ? 'Saving…' : 'Publishing…') : step === 4 ? (editId ? 'Save changes' : 'Publish room') : 'Next: ' + STEP_NAMES[step + 1]} <Icon name="next" size={16} />
        </button>
      </div>

      {/* hidden file picker shared by all the photo slots */}
      <input ref={picker} type="file" hidden onChange={onPicked} />
    </div>
  );
}

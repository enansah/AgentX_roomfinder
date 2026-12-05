import { useState } from 'react';
import { EmptyState, Field, Icon, SectionTitle, Segmented } from './ui.jsx';
import { RoomRow } from './RoomCard.jsx';
import { ROOM_TYPES } from '../data/regions.js';
import { ADVANCE_OPTIONS, AGREEMENT_LENGTHS, KITCHEN, METER, PHOTO_SLOTS, ROAD, ROOM_SIZES, WASHROOM, WATER, labelOf, monthsLabel } from '../data/options.js';
import { checkGps, formatDistance, money, nearestPlace, regionFor } from '../lib/geo.js';
import { compressImage, readFileAsDataUrl } from '../lib/photo.js';

const STEPS = ['Location', 'Room', 'Facilities', 'Photos', 'Check'];
const MAX_AGREEMENT_BYTES = 3 * 1024 * 1024;

const EMPTY = {
  gps: '',
  type: ROOM_TYPES[0],
  size: 'medium',
  roomsAvailable: 1,
  price: '',
  advanceMonths: 6,
  agreementMonths: 12,
  water: '',
  meter: '',
  washroom: '',
  kitchen: '',
  landlordOnSite: null,
  road: '',
  photos: {}, // slot -> dataUrl
  agreement: null, // { name, type, dataUrl }
  phone: '',
};

// Landlord home: their rooms, plus a button to list a new one.
function PortalHome({ myRooms, onStart, onViewRoom, onDelete, saved, onToggleSave }) {
  return (
    <div className="page-inner">
      <div className="hero-card">
        <span className="hero-icon"><Icon name="home" size={26} /></span>
        <div>
          <h2>Landlord portal</h2>
          <p>List your room for free. Tenants find you directly, with no agents in between.</p>
        </div>
        <button className="btn btn-accent block" onClick={onStart}>
          <Icon name="plus" /> List a room
        </button>
      </div>

      <SectionTitle>Your listings</SectionTitle>
      {myRooms.length === 0 ? (
        <EmptyState icon="door" title="No rooms yet">Rooms you list show up here.</EmptyState>
      ) : (
        <div className="rows">
          {myRooms.map((l) => (
            <div key={l.id} className="my-room">
              <RoomRow l={l} saved={saved.has(l.id)} onToggleSave={() => onToggleSave(l.id)} onOpen={() => onViewRoom(l.id)} />
              <button
                className="btn btn-ghost danger sm"
                onClick={() => {
                  if (confirm('Remove this room from AGENTX?')) onDelete(l.id);
                }}
              >
                <Icon name="trash" size={16} /> Remove
              </button>
            </div>
          ))}
        </div>
      )}
      <p className="muted small">For now your rooms are saved only on this phone.</p>
    </div>
  );
}

function Progress({ step }) {
  return (
    <ol className="progress" aria-label="Steps">
      {STEPS.map((s, i) => (
        <li key={s} className={i < step ? 'done' : i === step ? 'now' : ''} aria-current={i === step ? 'step' : undefined}>
          <span>{i < step ? <Icon name="check" size={12} /> : i + 1}</span>
          <small>{s}</small>
        </li>
      ))}
    </ol>
  );
}

function YesNo({ value, onChange, name }) {
  return (
    <Segmented name={name} value={value} onChange={onChange} options={[{ v: true, label: 'Yes' }, { v: false, label: 'No' }]} />
  );
}

export default function LandlordPortal({ mode, setMode, step, setStep, pin, onUseMyLocation, locating, myRooms, onPublish, onDelete, onViewRoom, saved, onToggleSave, onNotice }) {
  const [form, setForm] = useState(EMPTY);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = (key) => (v) => setForm((f) => ({ ...f, [key]: v }));

  if (mode === 'home') {
    return (
      <PortalHome
        myRooms={myRooms}
        saved={saved}
        onToggleSave={onToggleSave}
        onViewRoom={onViewRoom}
        onDelete={onDelete}
        onStart={() => {
          setForm(EMPTY);
          setTried(false);
          setStep(0);
          setMode('form');
        }}
      />
    );
  }

  const place = pin ? regionFor(pin) : null;
  const near = pin ? nearestPlace(pin) : null;
  const gpsCheck = checkGps(form.gps, place?.region);
  const phoneOk = /^0\d{9}$/.test(form.phone.replace(/\s/g, ''));

  // What must be filled on each step.
  const problems = [
    [!pin && 'Set the pin on the map', !form.gps && 'Enter the GPS address', form.gps && !gpsCheck.ok && gpsCheck.message].filter(Boolean),
    [!(Number(form.price) > 0) && 'Enter the monthly rent'].filter(Boolean),
    [!form.water && 'Water', !form.meter && 'Meter', !form.washroom && 'Washroom', !form.kitchen && 'Kitchen', form.landlordOnSite === null && 'Landlord lives here', !form.road && 'Road access']
      .filter(Boolean)
      .map((x) => `Choose: ${x}`),
    [!form.photos.room && 'Add a photo of the room', !phoneOk && 'Enter a 10-digit phone number starting with 0'].filter(Boolean),
    [],
  ][step];

  function next() {
    setTried(true);
    if (problems.length) return;
    setTried(false);
    setStep(step + 1);
  }

  async function addPhoto(slot, file) {
    if (!file) return;
    setBusy(true);
    try {
      const dataUrl = await compressImage(file);
      setForm((f) => ({ ...f, photos: { ...f.photos, [slot]: dataUrl } }));
    } catch (e) {
      onNotice(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function addAgreement(file) {
    if (!file) return;
    if (file.size > MAX_AGREEMENT_BYTES) return onNotice('That file is too big. Please use one under 3 MB.');
    const dataUrl = file.type.startsWith('image/') ? await compressImage(file, 1800, 0.8) : await readFileAsDataUrl(file);
    set('agreement')({ name: file.name, type: file.type.startsWith('image/') ? 'image/jpeg' : file.type, dataUrl });
  }

  function publish() {
    onPublish({
      id: `u${Date.now()}`,
      type: form.type,
      price: Number(form.price),
      advanceMonths: form.advanceMonths,
      agreementMonths: form.agreementMonths,
      size: form.size,
      roomsAvailable: form.roomsAvailable,
      water: form.water,
      meter: form.meter,
      washroom: form.washroom,
      kitchen: form.kitchen,
      landlordOnSite: form.landlordOnSite,
      road: form.road,
      region: place.region,
      area: place.name,
      lat: pin.lat,
      lng: pin.lng,
      gps: gpsCheck.code,
      photos: PHOTO_SLOTS.filter((s) => form.photos[s.v]).map((s) => ({ kind: s.v, label: s.label, src: form.photos[s.v] })),
      agreement: form.agreement,
      phone: form.phone.trim(),
      sample: false,
      createdAt: Date.now(),
    });
    setMode('home');
  }

  return (
    <div className="portal">
      <div className="portal-head">
        <button className="icon-btn ghost" onClick={() => (step ? setStep(step - 1) : setMode('home'))} aria-label="Back">
          <Icon name="chevronLeft" />
        </button>
        <h2>List a room</h2>
        <button className="btn btn-ghost sm" onClick={() => setMode('home')}>Cancel</button>
      </div>
      <Progress step={step} />

      <div className="portal-body">
        {step === 0 && (
          <>
            <div className={`pin-status ${pin ? 'done' : ''}`}>
              <Icon name={pin ? 'check' : 'pin'} />
              {pin ? (
                <span>
                  <strong>{place.name}, {place.region}</strong>
                  <small>Near {near.name} ({formatDistance(near.km)}). Drag the pin to the exact spot.</small>
                </span>
              ) : (
                <span>
                  <strong>Tap the map where the room is</strong>
                  <small>Zoom in close. Satellite view helps you find the house.</small>
                </span>
              )}
            </div>
            <button className="btn btn-secondary block" onClick={onUseMyLocation} disabled={locating}>
              <Icon name="locate" /> {locating ? 'Finding you…' : "I'm at the room: use my location"}
            </button>
            <Field
              label="Ghana Post GPS address"
              hint="Find it in the GhanaPostGPS app while standing at the house."
              error={tried && !form.gps ? 'The GPS address is required' : !gpsCheck.ok ? gpsCheck.message : null}
              warn={gpsCheck.warning}
            >
              <input
                className="input"
                value={form.gps}
                onChange={(e) => set('gps')(e.target.value)}
                onBlur={() => set('gps')(checkGps(form.gps).code)}
                placeholder="GA-123-4567"
                autoCapitalize="characters"
              />
            </Field>
          </>
        )}

        {step === 1 && (
          <>
            <Field label="Room type">
              <Segmented name="Room type" value={form.type} onChange={set('type')} options={ROOM_TYPES.map((t) => ({ v: t, label: t }))} />
            </Field>
            <Field label="Room size">
              <Segmented name="Room size" value={form.size} onChange={set('size')} options={ROOM_SIZES.map((s) => ({ v: s.v, label: `${s.label} · ${s.hint}` }))} />
            </Field>
            <Field label="Rooms available">
              <div className="stepper">
                <button type="button" className="icon-btn" onClick={() => set('roomsAvailable')(Math.max(1, form.roomsAvailable - 1))} aria-label="Fewer">
                  <Icon name="minus" />
                </button>
                <strong>{form.roomsAvailable}</strong>
                <button type="button" className="icon-btn" onClick={() => set('roomsAvailable')(Math.min(20, form.roomsAvailable + 1))} aria-label="More">
                  <Icon name="plus" />
                </button>
              </div>
            </Field>
            <Field label="Rent per month" error={tried && !(Number(form.price) > 0) ? 'Enter the monthly rent' : null} hint={Number(form.price) > 0 ? `${money(form.price * 12)} per year` : null}>
              <div className="money-input">
                <span>GH₵</span>
                <input inputMode="numeric" value={form.price} onChange={(e) => set('price')(e.target.value.replace(/\D/g, ''))} placeholder="500" />
                <span className="muted">/month</span>
              </div>
            </Field>
            <Field label="Rent advance" hint={Number(form.price) > 0 ? `Tenant pays ${money(form.price * form.advanceMonths)} to move in` : null}>
              <Segmented name="Advance" value={form.advanceMonths} onChange={set('advanceMonths')} options={ADVANCE_OPTIONS} />
            </Field>
            <Field label="Agreement length">
              <Segmented name="Agreement length" value={form.agreementMonths} onChange={set('agreementMonths')} options={AGREEMENT_LENGTHS} />
            </Field>
          </>
        )}

        {step === 2 && (
          <>
            <Field label="Water" error={tried && !form.water ? 'Choose one' : null}><Segmented name="Water" value={form.water} onChange={set('water')} options={WATER} /></Field>
            <Field label="Electricity meter" error={tried && !form.meter ? 'Choose one' : null}><Segmented name="Meter" value={form.meter} onChange={set('meter')} options={METER} /></Field>
            <Field label="Washroom" error={tried && !form.washroom ? 'Choose one' : null}><Segmented name="Washroom" value={form.washroom} onChange={set('washroom')} options={WASHROOM} /></Field>
            <Field label="Kitchen" error={tried && !form.kitchen ? 'Choose one' : null}><Segmented name="Kitchen" value={form.kitchen} onChange={set('kitchen')} options={KITCHEN} /></Field>
            <Field label="Do you live in the house?" error={tried && form.landlordOnSite === null ? 'Choose one' : null}><YesNo name="Landlord lives here" value={form.landlordOnSite} onChange={set('landlordOnSite')} /></Field>
            <Field label="Road to the house" error={tried && !form.road ? 'Choose one' : null}><Segmented name="Road access" value={form.road} onChange={set('road')} options={ROAD} /></Field>
          </>
        )}

        {step === 3 && (
          <>
            <Field label="Photos" hint="Clear daylight photos get more calls. They are made smaller to save data." error={tried && !form.photos.room ? 'A photo of the room is required' : null}>
              <div className="photo-grid">
                {PHOTO_SLOTS.map((s) => (
                  <label key={s.v} className={`photo-slot ${form.photos[s.v] ? 'has' : ''}`}>
                    {form.photos[s.v] ? <img src={form.photos[s.v]} alt={`${s.label} photo`} /> : <Icon name="camera" size={24} />}
                    <span>{s.label}{s.required ? ' *' : ''}</span>
                    <input type="file" accept="image/*" onChange={(e) => addPhoto(s.v, e.target.files[0])} />
                  </label>
                ))}
              </div>
              {busy && <span className="field-hint">Preparing photo…</span>}
            </Field>
            <Field label="Tenancy agreement (optional)" hint="A photo or PDF of the agreement tenants will sign. Under 3 MB.">
              <label className="file-row">
                <Icon name="file" />
                <span className="grow">{form.agreement ? form.agreement.name : 'Upload agreement'}</span>
                {form.agreement ? <Icon name="check" /> : <Icon name="plus" />}
                <input type="file" accept="image/*,application/pdf" onChange={(e) => addAgreement(e.target.files[0])} />
              </label>
            </Field>
            <Field label="Your phone number" hint="Tenants call this number." error={tried && !phoneOk ? 'Enter a 10-digit number starting with 0' : null}>
              <input className="input" type="tel" inputMode="tel" value={form.phone} onChange={(e) => set('phone')(e.target.value)} placeholder="024 123 4567" />
            </Field>
          </>
        )}

        {step === 4 && (
          <div className="review">
            <div className="review-cover">
              {form.photos.room && <img src={form.photos.room} alt="" />}
              <div>
                <strong className="price-big">{money(form.price)}</strong><span className="muted"> /month</span>
                <div>{form.type} · {place?.name}</div>
                <div className="muted small">{place?.region} Region · {gpsCheck.code}</div>
              </div>
            </div>
            <dl className="review-list">
              <dt>Size</dt><dd>{labelOf(ROOM_SIZES, form.size)}</dd>
              <dt>Rooms available</dt><dd>{form.roomsAvailable}</dd>
              <dt>Advance</dt><dd>{monthsLabel(form.advanceMonths)} ({money(form.price * form.advanceMonths)})</dd>
              <dt>Agreement</dt><dd>{monthsLabel(form.agreementMonths)}</dd>
              <dt>Water</dt><dd>{labelOf(WATER, form.water)}</dd>
              <dt>Meter</dt><dd>{labelOf(METER, form.meter)}</dd>
              <dt>Washroom</dt><dd>{labelOf(WASHROOM, form.washroom)}</dd>
              <dt>Kitchen</dt><dd>{labelOf(KITCHEN, form.kitchen)}</dd>
              <dt>You live here</dt><dd>{form.landlordOnSite ? 'Yes' : 'No'}</dd>
              <dt>Road</dt><dd>{labelOf(ROAD, form.road)}</dd>
              <dt>Photos</dt><dd>{Object.keys(form.photos).length}</dd>
              <dt>Agreement file</dt><dd>{form.agreement ? 'Uploaded' : 'Not uploaded'}</dd>
              <dt>Phone</dt><dd>{form.phone}</dd>
            </dl>
            <p className="muted small">By publishing, you confirm these details are true. Tenants can report listings that don't match.</p>
          </div>
        )}

        {tried && problems.length > 0 && (
          <div className="error-box" role="alert">
            {problems.map((p) => <div key={p}>{p}</div>)}
          </div>
        )}
      </div>

      <div className="portal-foot">
        {step < 4 ? (
          <button className="btn btn-primary block" onClick={next} disabled={busy}>
            Next: {STEPS[step + 1]} <Icon name="chevronRight" />
          </button>
        ) : (
          <button className="btn btn-accent block" onClick={publish}>
            <Icon name="check" /> Publish room
          </button>
        )}
      </div>
    </div>
  );
}

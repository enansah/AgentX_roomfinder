import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import Logo from '../components/Logo.jsx';
import GpsBox from '../components/GpsBox.jsx';
import LocationMap from '../components/LocationMap.jsx';
import PhotoWarn from '../components/PhotoWarn.jsx';
import { api } from '../lib/api.js';
import { uploadFile } from '../lib/upload.js';
import { checkPhoto, isBlocked } from '../lib/photoCheck.js';
import { REGIONS, typeGps, gpsOk } from '../lib/roomForm.js';
import { goToError } from '../lib/goToError.js';

const SLOTS = [
  ['kitchen', 'Kitchen'],
  ['washroom', 'Washroom'],
  ['compound', 'Compound'],
];
const MAX_ROOM = 3;

// The page a landlord's link opens for someone at the house (no account): set the location, type the GPS address and
// add photos, only what was asked. Everything is saved as they go; Send closes the link and tells the landlord.
export default function HouseLink() {
  const { token } = useParams();
  const at = '/house/' + token;
  const [d, setD] = useState(null);
  const [err, setErr] = useState(''); // the link has ended, or could not be opened
  const [gps, setGps] = useState('');
  const [loc, setLoc] = useState({ busy: false, err: '' });
  const [up, setUp] = useState(''); // the slot whose photo is uploading
  const [warn, setWarn] = useState(null); // a dark or blurry photo: { slot, kind, src, id }
  const [upErr, setUpErr] = useState('');
  const [miss, setMiss] = useState('');
  const [busy, setBusy] = useState(false);
  const picker = useRef(null);
  const slotRef = useRef('');

  useEffect(() => {
    document.title = 'Add the house · AgentX Rent';
    api(at)
      .then((x) => (setD(x), setGps(sessionStorage.getItem('agx-gps') || '')))
      .catch((e) => setErr(e.message));
  }, [at]);

  // the typed address is kept in this tab, in case the phone reloads the page after the camera
  useEffect(() => {
    if (gps) sessionStorage.setItem('agx-gps', gps);
  }, [gps]);

  // the landlord cancelled, or it was already sent: show that instead of the form
  const failed = (e, show) => {
    if (e.code === 'ended') setErr(e.message);
    else if (e.code === 'sent') setD((o) => ({ ...o, done: true }));
    else show(e.message);
  };

  // put the pin where they stand (the server refuses a place outside Ghana)
  const locate = () => {
    if (!navigator.geolocation) return setLoc({ busy: false, err: "This browser can't find your location. Try another browser." });
    setLoc({ busy: true, err: '' });
    navigator.geolocation.getCurrentPosition(
      (p) =>
        api(at + '/pin', { method: 'POST', body: { lat: p.coords.latitude, lng: p.coords.longitude } })
          .then(({ pin }) => {
            setD((o) => ({ ...o, pin }));
            setLoc({ busy: false, err: '' });
            setMiss('');
          })
          .catch((e) => (setLoc({ busy: false, err: '' }), failed(e, (m) => setLoc({ busy: false, err: m })))),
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

  // photos: open the camera or gallery, check the photo, then send it straight away
  const pick = (slot) => {
    slotRef.current = slot;
    picker.current.value = '';
    picker.current.click();
  };
  const onPicked = async (e) => {
    const file = e.target.files[0];
    const slot = slotRef.current;
    if (!file) return;
    setUp(slot);
    setUpErr('');
    setWarn(null);
    try {
      const { warn: kind } = await checkPhoto(file).catch(() => ({ warn: null }));
      if (isBlocked(kind)) return setWarn({ slot, kind, src: URL.createObjectURL(file) });
      const out = await uploadFile(file, 'photo', `/api${at}/photo?slot=${slot}`);
      setD((o) => ({ ...o, photos: out.photos }));
      setMiss('');
      if (kind) setWarn({ slot, kind, src: out.url, id: out.id });
    } catch (x) {
      failed(x, setUpErr);
    } finally {
      setUp('');
    }
  };
  const drop = (id) =>
    api(at + '/drop', { method: 'POST', body: { id } })
      .then(({ photos }) => setD((o) => ({ ...o, photos })))
      .catch((e) => failed(e, setUpErr));
  const retake = async () => {
    const w = warn;
    setWarn(null);
    pick(w.slot); // first, while the tap still allows the camera to open
    if (w.id) await drop(w.id);
  };

  // Send: only when everything asked for is there
  const send = async () => {
    const no = !d.pin ? 'pin' : d.wantsGps && !gpsOk(gps) ? 'gps' : d.wantsPhotos && !d.photos.room?.length ? 'photos' : '';
    setMiss(no);
    if (no) return goToError(null, no);
    setBusy(true);
    try {
      await api(at + '/send', { method: 'POST', body: { gps: d.wantsGps ? gps : '' } });
      sessionStorage.removeItem('agx-gps');
      setD((o) => ({ ...o, done: true }));
      window.scrollTo(0, 0);
    } catch (e) {
      failed(e, setUpErr);
    } finally {
      setBusy(false);
    }
  };

  // loading, ended and finished: one small card
  if (!d || err || d.done) {
    return (
      <div className="rk-page">
        <div className="rk-card">
          <Link to="/" className="rk-logo" aria-label="AGENTX home">
            <Logo />
          </Link>
          {!d && !err && <p className="muted">Opening…</p>}
          {err && (
            <>
              <span className="rk-badge no">
                <Icon name="close" size={30} />
              </span>
              <h1>This link can't be opened</h1>
              <p className="hl-p">{err}</p>
            </>
          )}
          {!err && d?.done && (
            <>
              <span className="rk-badge ok">
                <Icon name="check" size={30} />
              </span>
              <h1>Sent. Thank you!</h1>
              <p className="hl-p">{d.landlord} has it now. There is nothing more to do, and you can close this page.</p>
            </>
          )}
        </div>
      </div>
    );
  }

  const room = d.photos.room || [];
  const jobs = ['set the location', d.wantsGps && 'type the GPS address', d.wantsPhotos && 'add photos'].filter(Boolean);
  const jobText = jobs.length > 1 ? jobs.slice(0, -1).join(', ') + ' and ' + jobs.at(-1) : jobs[0];

  return (
    <div className="hl-page">
      <header className="hl-top">
        <Link to="/" className="rk-logo" aria-label="AGENTX home">
          <Logo />
        </Link>
      </header>

      <main className={'hl-in' + (d.wantsGps || d.wantsPhotos ? ' two' : '')}>
        {/* who is asking, and for what */}
        <div className="lr-hero">
          <span className="lr-hero-ic">
            <Icon name="home" size={26} />
          </span>
          <span className="lr-hero-t">
            <small>
              {d.type} · {d.region}
            </small>
            <b>{d.landlord} needs your help</b>
            <span>
              {d.name}, stand at the house, {jobText}, then tap Send.
            </span>
          </span>
        </div>

        {/* the location */}
        <section className="lr-card hl-pin" data-err="pin">
          <span className="lbl">
            <span className="lr-ic">
              <Icon name="map" size={16} />
            </span>
            Where the house is
          </span>
          <LocationMap center={REGIONS[d.region] || REGIONS['Greater Accra']} pin={d.pin} />
          <button className="btn pri" onClick={locate} disabled={loc.busy}>
            <Icon name="locate" size={16} /> {loc.busy ? 'Finding you…' : d.pin ? 'Set it again' : 'Use my current location'}
          </button>
          <span className={loc.err || miss === 'pin' ? 'err' : 'hint'} role={loc.err ? 'alert' : undefined}>
            {loc.err || (d.pin ? 'Pin placed. Check that it is on the house.' : 'Stand at the house, then tap the button.')}
          </span>
        </section>

        {/* on a PC these sit beside the map */}
        {(d.wantsGps || d.wantsPhotos) && (
          <div className="hl-side">
            {/* the GPS address, when the landlord left it out */}
            {d.wantsGps && (
              <label className="lr-card" data-err="gps">
                <span className="lbl">
                  <span className="lr-ic">
                    <Icon name="locate" size={16} />
                  </span>
                  Ghana Post GPS address
                </span>
                <GpsBox value={gps} onChange={(e) => (setGps(typeGps(e.target.value)), setMiss(''))} placeholder="GA-123-4567" />
                <span className={miss === 'gps' || (gps && !gpsOk(gps)) ? 'err' : 'hint'}>
                  {!gps
                    ? 'On the plate on the house, or the Ghana Post GPS app.'
                    : gpsOk(gps)
                      ? 'Looks right.'
                      : 'Format: two letters, then numbers, like GA-123-4567.'}
                </span>
              </label>
            )}

            {/* the photos, when asked */}
            {d.wantsPhotos && (
              <section className="lr-card" data-err="photos">
                <span className="lbl">
                  <span className="lr-ic">
                    <Icon name="camera" size={16} />
                  </span>
                  Photos (at least 1 of the room)
                </span>
                <div className="slots">
                  {room.map((p, i) => (
                    <button key={p.id} type="button" className="slot has" onClick={() => drop(p.id)} aria-label={`Room photo ${i + 1}, tap to remove`}>
                      <img src={p.url} alt="" />
                      <em>Room {i + 1}</em>
                      <span className="hl-x" aria-hidden="true">
                        <Icon name="close" size={14} />
                      </span>
                    </button>
                  ))}
                  {room.length < MAX_ROOM && (
                    <button type="button" className="slot" onClick={() => pick('room')} disabled={!!up}>
                      <Icon name="camera" />
                      <span>{up === 'room' ? 'Uploading…' : room.length ? 'Another side' : 'Room'}</span>
                      <small>{room.length ? `${room.length} of ${MAX_ROOM}` : 'Needed · up to 3'}</small>
                    </button>
                  )}
                  {SLOTS.map(([k, label]) =>
                    d.photos[k] ? (
                      <button key={k} type="button" className="slot has" onClick={() => drop(d.photos[k].id)} aria-label={label + ' photo, tap to remove'}>
                        <img src={d.photos[k].url} alt="" />
                        <em>{label}</em>
                        <span className="hl-x" aria-hidden="true">
                          <Icon name="close" size={14} />
                        </span>
                      </button>
                    ) : (
                      <button key={k} type="button" className="slot" onClick={() => pick(k)} disabled={!!up}>
                        <Icon name="camera" />
                        <span>{up === k ? 'Uploading…' : label}</span>
                        <small>Optional</small>
                      </button>
                    ),
                  )}
                </div>
                {warn && <PhotoWarn kind={warn.kind} src={warn.src} onRetake={retake} onKeep={() => setWarn(null)} onRemove={() => setWarn(null)} />}
                {miss === 'photos' && <span className="err">Add a photo of the room.</span>}
              </section>
            )}
          </div>
        )}

        <div className="hl-foot">
          {upErr && (
            <div className="lr-probs" role="alert">
              {upErr}
            </div>
          )}
          <button className="btn pri hl-send" onClick={send} disabled={busy || !!up || loc.busy}>
            <Icon name="send" size={16} /> {busy ? 'Sending…' : 'Send to ' + d.landlord.split(' ')[0]}
          </button>
          <small className="hl-note">Only {d.landlord.split(' ')[0]} gets this. Your number is deleted once you send.</small>
        </div>
      </main>
      <input ref={picker} type="file" accept="image/*" hidden onChange={onPicked} />
    </div>
  );
}

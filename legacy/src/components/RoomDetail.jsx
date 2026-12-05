import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon, Modal } from './ui.jsx';
import { TYPE_COLORS } from '../data/regions.js';
import { KITCHEN, METER, ROAD, ROOM_SIZES, WASHROOM, WATER, labelOf, monthsLabel } from '../data/options.js';
import { directionsUrl, distanceKm, formatDistance, money, nearestOfKind, nearestPlace } from '../lib/geo.js';
import { photoSrc } from '../lib/photo.js';

const NEARBY = [
  { kind: 'hospital', icon: 'hospital', label: 'Hospital' },
  { kind: 'school', icon: 'school', label: 'University / school' },
  { kind: 'station', icon: 'bus', label: 'Trotro station' },
  { kind: 'market', icon: 'market', label: 'Market' },
];

function Gallery({ l }) {
  const ref = useRef(null);
  const [index, setIndex] = useState(0);
  const photos = l.photos?.length ? l.photos : [{ kind: 'room', label: 'Room' }];
  return (
    <div className="gallery">
      <div
        className="gallery-track"
        ref={ref}
        onScroll={(e) => setIndex(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}
      >
        {photos.map((p, i) => (
          <figure key={i}>
            <img src={photoSrc(l, p)} alt={`${p.label} photo`} loading={i ? 'lazy' : 'eager'} />
            <figcaption>{p.label}</figcaption>
          </figure>
        ))}
      </div>
      {photos.length > 1 && (
        <div className="gallery-dots">
          {photos.map((p, i) => (
            <button
              key={i}
              className={i === index ? 'on' : ''}
              aria-label={`Show ${p.label} photo`}
              onClick={() => ref.current.scrollTo({ left: i * ref.current.clientWidth, behavior: 'smooth' })}
            />
          ))}
        </div>
      )}
      {l.sample && <span className="gallery-note">Sample pictures</span>}
    </div>
  );
}

function Fact({ icon, label, value }) {
  return (
    <div className="fact">
      <span className="fact-icon"><Icon name={icon} size={18} /></span>
      <span>
        <small>{label}</small>
        <strong>{value}</strong>
      </span>
    </div>
  );
}

// The sample agreement is generated from the room's own terms.
function AgreementView({ l, onClose }) {
  const url = useMemo(() => {
    if (!l.agreement?.dataUrl) return null;
    return l.agreement.dataUrl;
  }, [l]);
  const isImage = l.agreement?.type?.startsWith('image/');

  return (
    <Modal title="Tenancy agreement" onClose={onClose} size="lg">
      {l.agreement?.sample ? (
        <div className="agreement">
          <p className="badge badge-warn">Sample only. Not a legal document.</p>
          <h3>Tenancy agreement</h3>
          <p>This agreement is between the <b>landlord</b> and the <b>tenant</b> for the {l.type.toLowerCase()} at {l.area}, {l.region} Region (GPS address {l.gps}).</p>
          <ol>
            <li>Rent is <b>{money(l.price)}</b> per month.</li>
            <li>The tenant pays <b>{monthsLabel(l.advanceMonths)}</b> rent in advance ({money(l.price * l.advanceMonths)}).</li>
            <li>The agreement lasts <b>{monthsLabel(l.agreementMonths)}</b> and can be renewed if both sides agree.</li>
            <li>Electricity: <b>{labelOf(METER, l.meter).toLowerCase()}</b>. Water: <b>{labelOf(WATER, l.water).toLowerCase()}</b>.</li>
            <li>Either side gives written notice before leaving or ending the agreement.</li>
          </ol>
          <p className="muted small">The real agreement is uploaded by the landlord with each listing.</p>
        </div>
      ) : url ? (
        isImage ? (
          <img className="agreement-img" src={url} alt="Tenancy agreement" />
        ) : (
          <div className="agreement">
            <p><Icon name="file" /> {l.agreement.name}</p>
            <a className="btn btn-primary" href={url} download={l.agreement.name || 'agreement.pdf'}>Open agreement</a>
          </div>
        )
      ) : (
        <p>The landlord has not uploaded an agreement yet. Ask for a copy before you pay anything.</p>
      )}
    </Modal>
  );
}

export default function RoomDetail({ l, userPos, saved, onToggleSave, onReport, reported, onShowOnMap, onOpenRentHelp, onCall, onClose }) {
  const [showAgreement, setShowAgreement] = useState(false);
  const [copied, setCopied] = useState(false);
  const near = nearestPlace(l);
  const away = userPos ? formatDistance(distanceKm(userPos, l)) : null;
  const size = ROOM_SIZES.find((s) => s.v === l.size);

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && !showAgreement && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, showAgreement]);

  function copyGps() {
    navigator.clipboard?.writeText(l.gps).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  }

  return (
    <div className="detail-backdrop" onClick={onClose}>
      <section className="detail" role="dialog" aria-modal="true" aria-label={`${l.type} in ${l.area}`} onClick={(e) => e.stopPropagation()}>
        <header className="detail-bar">
          <button className="icon-btn ghost" onClick={onClose} aria-label="Back">
            <Icon name="chevronLeft" />
          </button>
          <span className="detail-bar-title">{l.area}</span>
          <button className={`icon-btn ghost ${saved ? 'saved' : ''}`} onClick={onToggleSave} aria-label={saved ? 'Remove from saved' : 'Save room'} aria-pressed={saved}>
            <Icon name="heart" filled={saved} />
          </button>
        </header>

        <div className="detail-scroll">
          <Gallery l={l} />

          <div className="detail-body">
            <div className="price-block">
              <div>
                <span className="price-big">{money(l.price)}</span><span className="muted"> /month</span>
                <div className="muted">{money(l.price * 12)} per year</div>
              </div>
              <span className="type-pill" style={{ '--c': TYPE_COLORS[l.type] }}>{l.type}</span>
            </div>

            <div className="move-in">
              <Icon name="cash" />
              <span>
                <b>{money(l.price * l.advanceMonths)}</b> to move in ({monthsLabel(l.advanceMonths)} advance)
              </span>
            </div>
            {l.advanceMonths > 6 && (
              <button className="notice-box" onClick={onOpenRentHelp}>
                <Icon name="info" />
                <span>This landlord asks for more than 6 months' advance. Check your rights before you pay.</span>
                <Icon name="chevronRight" />
              </button>
            )}

            <h1 className="detail-title">{l.type} in {l.area}</h1>
            <p className="muted">
              {l.region} Region · near {near.name}
              {away ? ` · ${away} from you` : ''}
            </p>
            {l.verified && (
              <p className="landlord-line">
                <Icon name="user" size={16} /> Listed by <b>{l.landlordName}</b>
                <span className="badge badge-ok"><Icon name="shield" size={12} /> Verified landlord</span>
              </p>
            )}

            <button className="gps-chip" onClick={copyGps}>
              <Icon name="pin" size={16} />
              <span>GPS address <b>{l.gps}</b></span>
              <span className="gps-copy">{copied ? <><Icon name="check" size={14} /> Copied</> : <><Icon name="copy" size={14} /> Copy</>}</span>
            </button>

            <h2 className="detail-h">About the room</h2>
            <div className="facts">
              <Fact icon="ruler" label="Room size" value={size ? `${size.label} (${size.hint})` : '—'} />
              <Fact icon="door" label="Rooms available" value={l.roomsAvailable} />
              <Fact icon="calendar" label="Agreement length" value={monthsLabel(l.agreementMonths)} />
              <Fact icon="cash" label="Advance" value={monthsLabel(l.advanceMonths)} />
              <Fact icon="water" label="Water" value={labelOf(WATER, l.water)} />
              <Fact icon="bolt" label="Electricity" value={labelOf(METER, l.meter)} />
              <Fact icon="bath" label="Washroom" value={labelOf(WASHROOM, l.washroom)} />
              <Fact icon="kitchen" label="Kitchen" value={labelOf(KITCHEN, l.kitchen)} />
              <Fact icon="user" label="Landlord lives here" value={l.landlordOnSite ? 'Yes' : 'No'} />
              <Fact icon="road" label="Road access" value={labelOf(ROAD, l.road)} />
            </div>

            <h2 className="detail-h">What's nearby</h2>
            <ul className="nearby">
              {NEARBY.map((n) => {
                const hit = nearestOfKind(l, n.kind);
                return (
                  <li key={n.kind}>
                    <span className="fact-icon"><Icon name={n.icon} size={18} /></span>
                    <span className="grow">
                      <small>{n.label}</small>
                      <strong>{hit ? hit.name : 'None in our list yet'}</strong>
                    </span>
                    {hit && <span className="badge">{formatDistance(hit.km)}</span>}
                  </li>
                );
              })}
            </ul>
            <button className="btn btn-secondary block" onClick={onShowOnMap}>
              <Icon name="map" /> Show on map
            </button>

            <h2 className="detail-h">Tenancy agreement</h2>
            <button className="row-btn" onClick={() => setShowAgreement(true)}>
              <span className="fact-icon"><Icon name="file" size={18} /></span>
              <span className="grow">
                <strong>{l.agreement?.sample ? 'Read the sample agreement' : l.agreement ? 'Read the agreement' : 'No agreement uploaded'}</strong>
                <small>Read it before you pay any money</small>
              </span>
              <Icon name="chevronRight" />
            </button>

            <div className="trust-box">
              <Icon name="shield" />
              <p>AGENTX has no agents. Never pay anyone to "show" you this room. Pay only the landlord, and only after you've seen the room and read the agreement.</p>
            </div>

            <button className="btn btn-ghost danger block" onClick={onReport} disabled={reported}>
              <Icon name="flag" /> {reported ? 'You reported this listing' : 'Report this listing'}
            </button>
          </div>
        </div>

        <footer className="detail-foot">
          <a className="btn btn-secondary" href={directionsUrl(l.lat, l.lng)} target="_blank" rel="noreferrer">
            <Icon name="directions" /> Directions
          </a>
          <button className="btn btn-primary grow" onClick={onCall}>
            <Icon name="phone" /> Call landlord
          </button>
        </footer>
      </section>

      {showAgreement && (
        <div onClick={(e) => e.stopPropagation()}>
          <AgreementView l={l} onClose={() => setShowAgreement(false)} />
        </div>
      )}
    </div>
  );
}

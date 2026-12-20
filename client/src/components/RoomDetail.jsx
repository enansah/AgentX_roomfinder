import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import Icon from './Icon.jsx';
import PhotoSlider from './PhotoSlider.jsx';
import RoomArt from './RoomArt.jsx';
import { TYPE_COLOR, money, roomAvail } from '../lib/rooms.js';
import { SIZE_LONG, labelOf, months } from '../lib/roomForm.js';
import { useBack } from '../lib/back.js';
import { RatingBadge, ReviewList } from './Reviews.jsx';

// photo labels, in the order the slider shows them
const PHOTO_LABEL = { room: 'Room', kitchen: 'Kitchen', washroom: 'Washroom', compound: 'Compound' };
// the four places listed under "What's nearby"
const NEAR = [
  ['hospital', 'hospital', 'Hospital'],
  ['school', 'school', 'University / school'],
  ['station', 'bus', 'Trotro station'],
  ['market', 'market', 'Market'],
];

// The scrolling middle of a room's page, shared by the landlord (mine) and tenants.
// tenant: { onChat, onReport, onMovedIn } for the buttons only tenants see.
export function RoomBody({ r, mine = false, copied, copyGps, openAgreement, helpTo, tenant }) {
  const photos = r.photos || [];
  const av = roomAvail({ rooms_count: r.rooms_count, rented: r.rented });
  const initials = String(r.landlord || 'L').trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  const facts = [
    ['ruler', 'Room size', SIZE_LONG[r.size]],
    ['door', 'Rooms available', String(r.rooms_count - Math.min(r.rooms_count, r.rented || 0))],
    ['calendar', 'Agreement length', months(r.agreement_months)],
    ['cash', 'Advance', months(r.advance_months)],
    ['water', 'Water', labelOf('water', r.water)],
    ['bolt', 'Electricity', labelOf('meter', r.meter)],
    ['bath', 'Washroom', labelOf('washroom', r.washroom)],
    ['kitchen', 'Kitchen', labelOf('kitchen', r.kitchen)],
    ['user', 'Landlord lives here', r.landlord_on_site ? 'Yes' : 'No'],
    ['road', 'Road', labelOf('road', r.road)],
  ];

  return (
    <div className="rp-body">
      {/* photos ("Your photos" in the corner for the landlord) */}
      <div className="rp-photos">
        {photos.length ? (
          <PhotoSlider urls={photos.map((p) => p.url)} captions={photos.map((p) => PHOTO_LABEL[p.kind])} />
        ) : (
          <RoomArt type={r.type} className="rp-art" />
        )}
        {mine && <span className="rp-ptag">Your photos</span>}
      </div>

      <div className="rp-main">
        {/* price and room type */}
        <div className="rp-price">
          <div>
            <b>{money(r.price)}</b>
            <span className="muted-s"> /month</span>
            <div className="muted-s">{money(r.price * 12)} per year</div>
          </div>
          <span className="dt-chip" style={{ '--tc': TYPE_COLOR[r.type] }}>
            <span className="dt-ic">
              <Icon name="door" size={15} />
            </span>
            {r.type}
          </span>
        </div>

        {/* all rooms in this listing are rented */}
        {av.full && (
          <div className="taken-strip">
            <Icon name="info" size={16} />
            <span>
              <b>All rooms here are taken right now.</b>{' '}
              {mine ? 'Every room in this listing has a tenant. It shows as taken to people searching.' : 'You can still save it. We will tell you when a room is free.'}
            </span>
          </div>
        )}

        {/* money to move in */}
        <div className="rp-movein">
          <Icon name="cash" />
          <span>
            <b>{money(r.price * r.advance_months)}</b> to move in ({months(r.advance_months)} advance)
          </span>
        </div>

        {/* more than 6 months' advance: point to the tenant's rights */}
        {r.advance_months > 6 &&
          (helpTo ? (
            <Link className="warn" to={helpTo}>
              <Icon name="info" />
              <span className="grow">This landlord asks for more than 6 months' advance. Check your rights before you pay.</span>
              <Icon name="next" size={16} />
            </Link>
          ) : (
            <div className="warn">
              <Icon name="info" />
              <span className="grow">This landlord asks for more than 6 months' advance. Check your rights before you pay.</span>
            </div>
          ))}

        <div>
          <h1 className="rp-h1">
            {r.type} in {r.area}
          </h1>
          <div className="muted-s">{r.region} Region</div>
        </div>

        {/* landlord card */}
        <div className="rp-ll">
          <span className="rp-llav">{initials}</span>
          <span className="rp-lltxt">
            <small>Landlord</small>
            <b>{r.landlord}</b>
            <span className="rp-llmeta">
              <span className="rp-llver">
                <Icon name="shield" size={13} /> {mine ? 'Verified landlord (you)' : 'Verified landlord'}
              </span>
              <RatingBadge rating={r.rating} />
            </span>
          </span>
          {tenant && (
            <button className="ll-chat" onClick={tenant.onChat} aria-label="Chat with landlord" title="Chat with landlord">
              <Icon name="chat" />
            </button>
          )}
        </div>

        {/* GPS address with a copy button */}
        <button className="rp-gps" onClick={copyGps}>
          <Icon name="pin" />
          <span className="grow">
            GPS address <b>{r.gps_address}</b>
          </span>
          <span className="rp-copy">
            <Icon name="copy" size={16} />
            {copied ? 'Copied' : 'Copy'}
          </span>
        </button>

        <h2 className="rp-h2">About the room</h2>
        <div className="rp-facts">
          {facts.map(([icon, k, v]) => (
            <div className="fact" key={k}>
              <span className="ico">
                <Icon name={icon} size={16} />
              </span>
              <span className="fact-t">
                <small>{k}</small>
                <b>{v || 'Not set'}</b>
              </span>
            </div>
          ))}
        </div>

        {/* nearby places from OpenStreetMap (filled in shortly after the room is listed) */}
        <h2 className="rp-h2">What's nearby</h2>
        <div className="rp-near">
          {NEAR.map(([key, icon, k]) => {
            const p = r.near?.[key];
            return (
              <div className="rp-nrow" key={key}>
                <span className="rp-nic">
                  <Icon name={icon} size={16} />
                </span>
                <span className="grow">
                  <small>{k}</small>
                  <b>{!r.near ? 'Not checked yet' : p ? p.name : 'None within 15 km'}</b>
                </span>
                {p && <b className="rp-km">{p.km} km</b>}
              </div>
            );
          })}
        </div>

        {/* tenancy agreement (opens a pop-up) */}
        <button className="rp-agr" onClick={openAgreement}>
          <span className="rp-agr-ic">
            <Icon name="file" />
          </span>
          <span className="grow">
            <b>Tenancy agreement</b>
            <small>Read it before you pay</small>
          </span>
          <Icon name="next" size={16} />
        </button>

        <div className="trust">
          <Icon name="shield" />
          <span>AGENTX has no agents. Never pay anyone to "show" you this room. Pay only the landlord, after you've seen the room and read the agreement.</span>
        </div>

        {/* what past tenants say about this landlord */}
        {r.id && <ReviewList kind="landlord" src={'/reviews/room/' + r.id} title={mine ? 'Reviews of you' : undefined} />}

        {/* tenants: report a bad listing, or say you live here */}
        {tenant && (
          <>
            <button className="btn ghost block red" onClick={tenant.onReport}>
              <Icon name="flag" size={16} /> Report this listing
            </button>
            {!av.full && (
              <button className="btn sec block" onClick={tenant.onMovedIn}>
                <Icon name="home" size={16} /> I've moved into this room
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}

// Tenancy agreement pop-up: the landlord's own copy if they added one, otherwise a sample made from the room's terms
export function AgreementSheet({ r, mine = false, onClose }) {
  // phone Back closes it
  useBack(onClose);
  const own = r.agreement || (r.agreement_url ? { url: r.agreement_url } : null);
  const isPdf = own && (own.mime === 'application/pdf' || /\.pdf$/i.test(own.url));

  // close with the Esc key
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="sheet-bg" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label="Tenancy agreement" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2>Tenancy agreement</h2>
          <button className="ib gh" onClick={onClose} aria-label="Close">
            <Icon name="close" />
          </button>
        </div>
        <div className="sheet-body">
          {own && !isPdf && <img className="agr-img" src={own.url} alt={mine ? 'Your tenancy agreement' : "The landlord's tenancy agreement"} />}
          {own && isPdf && (
            <a className="btn sec block" href={own.url} target="_blank" rel="noreferrer">
              <Icon name="file" /> Open the agreement (PDF)
            </a>
          )}
          {!own && (
            <div className="agr-paper">
              <b className="agr-title">TENANCY AGREEMENT</b>
              <span>
                This agreement is between <b>{r.landlord}</b> (landlord) and the tenant named below, for the {r.type.toLowerCase()} at <b>{r.gps_address}</b>, {r.area}, {r.region} Region.
              </span>
              <span>
                1. Rent is <b>{money(r.price)}</b> per month.
              </span>
              <span>
                2. The tenant pays <b>{months(r.advance_months)}</b> in advance: <b>{money(r.price * r.advance_months)}</b>.
              </span>
              <span>
                3. The agreement lasts <b>{months(r.agreement_months)}</b>.
              </span>
              <span>
                4. Water: {labelOf('water', r.water)}. Electricity: {labelOf('meter', r.meter)}.
              </span>
              <span>5. Either side gives one month's notice in writing.</span>
              <span className="agr-sign">Tenant: ______________________</span>
            </div>
          )}
          <div className="note">
            <Icon name="info" size={16} />
            <span>
              {mine
                ? own
                  ? 'Your own copy. Tenants see this before they pay.'
                  : "Sample agreement made from this room's terms. Add your own copy from Edit room."
                : own
                  ? "The landlord's own copy. Read it before you pay."
                  : "Sample agreement made from this room's terms."}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

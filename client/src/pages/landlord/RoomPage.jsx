import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useOutletContext, useParams } from 'react-router-dom';
import Icon from '../../components/Icon.jsx';
import Dialog from '../../components/Dialog.jsx';
import PhotoSlider from '../../components/PhotoSlider.jsx';
import RoomArt from '../../components/RoomArt.jsx';
import ShareBox from '../../components/ShareBox.jsx';
import { api } from '../../lib/api.js';
import { useToast } from '../../lib/toast.jsx';
import { TYPE_COLOR, money, roomAvail } from '../../lib/rooms.js';
import { SIZE_LONG, labelOf, months } from '../../lib/roomForm.js';

// photo labels, in the order the slider shows them
const PHOTO_LABEL = { room: 'Room', kitchen: 'Kitchen', washroom: 'Washroom', compound: 'Compound' };
// the four places listed under "What's nearby"
const NEAR = [
  ['hospital', 'Hospital'],
  ['school', 'University / school'],
  ['bus', 'Trotro station'],
  ['market', 'Market'],
];

// Room page: the landlord's own listing as tenants see it, with Remove and Edit room details at the bottom.
// Opens over My rooms: full screen on phones, a panel on the right on tablets and PCs.
export default function RoomPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const say = useToast();
  const { onRemoved } = useOutletContext() || {};
  const [r, setR] = useState(null); // the room (null while loading)
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [sheet, setSheet] = useState(''); // 'agreement' | 'share' | 'remove'
  const [busy, setBusy] = useState(false);

  const close = useCallback(() => nav('/landlord/rooms'), [nav]);

  // load the room when the page opens
  useEffect(() => {
    setR(null);
    setError('');
    api('/landlord/rooms/' + id)
      .then((d) => setR(d.room))
      .catch((e) => setError(e.message));
  }, [id]);

  // Esc closes the page (when no pop-up is open)
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && !sheet && close();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sheet, close]);

  // copy the GPS address so tenants can paste it into a map
  const copyGps = async () => {
    try {
      await navigator.clipboard.writeText(r.gps_address);
    } catch {}
    setCopied(true);
  };

  // take the room off the map after the landlord says yes
  const remove = async () => {
    setBusy(true);
    try {
      await api('/landlord/rooms/' + id, { method: 'DELETE' });
      onRemoved?.(id);
      say('Room removed.');
      close();
    } catch (e) {
      say(e.message);
      setBusy(false);
    }
  };

  return (
    <>
      {/* dark cover over My rooms on tablets and PCs; tap it to close */}
      <div className="rp-scrim" onClick={close} aria-hidden="true" />

      <div className="rp" role="dialog" aria-label="Room page">
        {/* top bar: back, area, save, share */}
        <div className="rp-top">
          <button className="ib gh" onClick={close} aria-label="Back">
            <Icon name="back" />
          </button>
          <b className="rp-area">{r?.area || 'Room'}</b>
          <button className="ib gh" onClick={() => say('Saving rooms comes with the tenant pages.')} aria-label="Save room" disabled={!r}>
            <Icon name="heart" />
          </button>
          <button className="ib" onClick={() => setSheet('share')} aria-label="Share room" disabled={!r}>
            <Icon name="share" />
          </button>
        </div>

        {/* loading and error states */}
        {!r && !error && <p className="muted rp-msg">Loading the room…</p>}
        {error && (
          <div className="empty rp-msg">
            <span className="empty-ic">
              <Icon name="door" size={26} />
            </span>
            <b>{error}</b>
            <span>It may have been removed.</span>
            <button className="btn sec" onClick={close}>
              Back to My rooms
            </button>
          </div>
        )}

        {r && <RoomBody r={r} copied={copied} copyGps={copyGps} openAgreement={() => setSheet('agreement')} />}

        {/* bottom buttons */}
        {r && (
          <div className="rp-foot">
            <button className="btn ghost red" onClick={() => setSheet('remove')}>
              <Icon name="trash" size={16} /> Remove
            </button>
            <Link className="btn pri grow" to={`/landlord/rooms/${id}/edit`}>
              <Icon name="edit" size={16} /> Edit room details
            </Link>
          </div>
        )}
      </div>

      {/* pop-ups */}
      {sheet === 'agreement' && <AgreementSheet r={r} onClose={() => setSheet('')} />}
      {sheet === 'share' && (
        <ShareBox
          title="Share this room"
          text={`${r.type} in ${r.area} · ${money(r.price)} a month, on AGENTX.`}
          url={`${window.location.origin}/room/${r.id}`}
          onClose={() => setSheet('')}
        />
      )}
      {sheet === 'remove' && (
        <Dialog title="Remove this room?" okLabel="Remove" danger busy={busy} onCancel={() => setSheet('')} onOk={remove}>
          {r.type} in {r.area} comes off the map. Tenants can no longer find it.
        </Dialog>
      )}
    </>
  );
}

// the scrolling middle of the Room page
function RoomBody({ r, copied, copyGps, openAgreement }) {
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
      {/* photos, with "Your photos" in the corner */}
      <div className="rp-photos">
        {photos.length ? (
          <PhotoSlider urls={photos.map((p) => p.url)} captions={photos.map((p) => PHOTO_LABEL[p.kind])} />
        ) : (
          <RoomArt type={r.type} className="rp-art" />
        )}
        <span className="rp-ptag">Your photos</span>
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
              <b>All rooms here are taken right now.</b> Every room in this listing has a tenant. It shows as taken to people searching.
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
        {r.advance_months > 6 && (
          <Link className="warn" to="/landlord/help">
            <Icon name="info" />
            <span className="grow">This landlord asks for more than 6 months' advance. Check your rights before you pay.</span>
            <Icon name="next" size={16} />
          </Link>
        )}

        <div>
          <h1 className="rp-h1">
            {r.type} in {r.area}
          </h1>
          <div className="muted-s">{r.region} Region</div>
        </div>

        {/* landlord card (you) */}
        <div className="rp-ll">
          <span className="rp-llav">{initials}</span>
          <span className="rp-lltxt">
            <small>Landlord</small>
            <b>{r.landlord}</b>
            <span className="rp-llmeta">
              <span className="rp-llver">
                <Icon name="shield" size={13} /> Verified landlord (you)
              </span>
            </span>
          </span>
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

        {/* nearby places: filled in once map places are added to the server */}
        <h2 className="rp-h2">What's nearby</h2>
        <div className="rp-near">
          {NEAR.map(([icon, k]) => (
            <div className="rp-nrow" key={k}>
              <span className="rp-nic">
                <Icon name={icon} size={16} />
              </span>
              <span className="grow">
                <small>{k}</small>
                <b>Not checked yet</b>
              </span>
            </div>
          ))}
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
      </div>
    </div>
  );
}

// Tenancy agreement pop-up: the landlord's own copy if they added one, otherwise a sample made from the room's terms
function AgreementSheet({ r, onClose }) {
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
          {own && !isPdf && <img className="agr-img" src={own.url} alt="Your tenancy agreement" />}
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
            <span>{own ? 'Your own copy. Tenants see this before they pay.' : "Sample agreement made from this room's terms. Add your own copy from Edit room."}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

import { lazy, Suspense, useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import Icon from '../../components/Icon.jsx';
import ShareBox from '../../components/ShareBox.jsx';
import { RatingBadge, ReviewList } from '../../components/Reviews.jsx';
import { api } from '../../lib/api.js';
import { phoneOk, typePhone } from '../../lib/phone.js';
import { money } from '../../lib/rooms.js';
import { useToast } from '../../lib/toast.jsx';
import { useIconPop } from '../../lib/iconPop.js';
import { hsInitials, hsLook, sizeName } from '../../lib/hostels.js';
import '../welcome.css';
import '../landlord/room.css';
import { lazyPage } from '../../lib/lazyPage.js';
import './hostels.css';
// the chat with the hostel loads only when a student opens it
const HsGuestChat = lazy(lazyPage(() => import('./HsGuestChat.jsx')));

// the three pictures inside a room type, and how kitchens and bathrooms are described
const SLOTS = [
  ['bed', 'Bedroom', 'door'],
  ['kitchen', 'Kitchen', 'kitchen'],
  ['bath', 'Bathroom', 'bath'],
];
const textOfUse = (k, v) =>
  (k === 'kitchen'
    ? { own: 'Own kitchen', shared: 'Shared kitchen', none: 'No kitchen' }
    : { own: 'Own bathroom', shared: 'Shared bathroom', none: 'No bathroom' })[v || 'shared'];

// The hostel's public page (/h/<name>): what the QR and link open. Anyone can see it and ask for a bed.
export default function HostelPage({ pop }) {
  const { slug } = useParams();
  const nav = useNavigate();
  const say = useToast();
  const [h, setH] = useState(null);
  const [miss, setMiss] = useState('');
  const popRef = useIconPop(slug, false); // the hostel's rows slide in one after another and its logo bounces
  const [f, setF] = useState({ name: '', phone: '', beds: 0 });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [share, setShare] = useState(false);
  // chat or call the hostel, with no account ('chat' or 'call'); a phone alert opens the chat (?chat=1)
  const [qs, setQs] = useSearchParams();
  const [talk, setTalk] = useState(() => (qs.get('chat') === '1' ? 'chat' : ''));
  useEffect(() => {
    if (qs.get('chat')) setQs({}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // load the page
  useEffect(() => {
    api('/hostels/public/' + encodeURIComponent(slug))
      .then((d) => setH(d.hostel))
      .catch((e) => setMiss(e.message));
  }, [slug]);

  // back to Find a hostel when it opened from there
  const back = useLocation().state?.back || '/hostels';
  const close = () => (pop ? nav(-1) : nav(back)); // over Find a hostel: back to it as it was

  // check the form, then send the request
  const request = async () => {
    if (!f.name.trim()) return setErr('Enter your full name');
    if (!phoneOk(f.phone)) return setErr('Enter a 10-digit phone number starting with 0');
    if (!f.beds) return setErr('Pick a room type');
    setErr('');
    setBusy(true);
    try {
      await api('/hostels/public/' + encodeURIComponent(slug) + '/requests', { method: 'POST', body: f });
      nav('/hostels');
      say('Request sent to ' + h.name + '. They will text you to confirm your bed.');
    } catch (e) {
      setErr(e.message);
      setBusy(false);
    }
  };

  // not found, or still loading
  if (!h)
    return (
      <div className={'hs-root' + (pop ? ' hs-pop' : '')}>
        <div className="hs-modal-bg" onClick={close}>
          <div className="hs-modal" onClick={(e) => e.stopPropagation()}>
            <div className="hs-mh">
              <b>{miss ? 'Hostel not found' : 'Opening the hostel…'}</b>
              <button className="ib gh" onClick={close} aria-label="Close">
                <Icon name="close" />
              </button>
            </div>
            {miss && <p className="hs-empty">{miss} Check the link, or find a hostel on AGENTX.</p>}
          </div>
        </div>
      </div>
    );

  const seeN = f.beds || h.types[0]?.beds;
  const T = h.types.find((t) => t.beds === seeN);
  return (
    <div className={'hs-root' + (pop ? ' hs-pop' : '')}>
      <div className="hs-modal-bg hs-view-bg" onClick={close}>
        <div className="hs-modal hs-view" onClick={(e) => e.stopPropagation()} style={hsLook(h)} ref={popRef}>
          {/* logo, name and campus, with Share and Close */}
          <div className="hs-pubband">
            {h.logo_url ? <img className="hs-logo lg" src={h.logo_url} alt="" /> : <span className="hs-logo lg">{hsInitials(h.name)}</span>}
            <span>
              <b>{h.name}</b>
              <small>{h.campus}</small>
              <RatingBadge rating={h.rating} />
            </span>
            <button className="ib gh" onClick={() => setShare(true)} aria-label="Share hostel">
              <Icon name="share" />
            </button>
            <button className="ib gh" onClick={close} aria-label="Close">
              <Icon name="close" />
            </button>
          </div>

          {/* pictures of the hostel */}
          {h.pics.length > 0 && (
            <div className="hs-gal">
              {h.pics.map((src) => (
                <img key={src} src={src} alt={h.name} />
              ))}
            </div>
          )}

          {/* room types: price, beds free, kitchen and bathroom */}
          <div className="hs-f">
            <span className="lbl">Pick a room type</span>
            <div className="hs-types">
              {h.types.map((t) => (
                <button key={t.beds} className={'hs-type' + (f.beds === t.beds ? ' on' : '')} onClick={() => setF({ ...f, beds: t.beds })}>
                  <b>
                    {sizeName(t.beds)} · {money(t.fee)}
                  </b>
                  <small>
                    {t.free > 0 ? t.free + ' free' : 'Full'} · {textOfUse('kitchen', t.kitchenUse)}, {textOfUse('bath', t.bathUse).toLowerCase()}
                  </small>
                </button>
              ))}
            </div>
          </div>

          {/* inside the room type picked (the first one until a pick) */}
          {T && (
            <div className="hs-f">
              <span className="lbl">Inside a room for {seeN}</span>
              <div className="hs-slots">
                {SLOTS.map(([k, label, ic]) => {
                  const none = k !== 'bed' && T[k + 'Use'] === 'none';
                  const has = !!T[k] && !none;
                  return (
                    <div key={k} className="hs-slot">
                      {has ? (
                        <span className="hs-pic">
                          <img src={T[k]} alt={label} />
                        </span>
                      ) : (
                        <span className="hs-pic off">
                          <Icon name={ic} />
                          <span>{none ? textOfUse(k, 'none') : 'No picture yet'}</span>
                        </span>
                      )}
                      <b className="hs-slot-t">{label}</b>
                      <small className="hs-slot-s">{k === 'bed' ? money(T.fee) + ' a bed' : textOfUse(k, T[k + 'Use'])}</small>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* up to four house rules */}
          <div className="hs-f">
            <span className="lbl">House rules</span>
            <ul className="hs-ul">
              {h.rules.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          </div>

          {/* listed by staff and not approved yet: no bed requests */}
          {h.pending && (
            <div className="hs-pend">
              <Icon name="shield" size={16} />
              <span className="hs-grow">
                <b>Waiting for the owner to approve</b>
                <small>This hostel was listed by its staff. You can request a bed once the owner approves it.</small>
              </span>
            </div>
          )}
          {/* ask for a bed */}
          {!h.pending && (
            <>
              <div className="hs-row">
                <input className="in" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Your full name" />
                <input
                  className="in"
                  type="tel"
                  inputMode="tel"
                  value={f.phone}
                  onChange={(e) => setF({ ...f, phone: typePhone(e.target.value) })}
                  placeholder="Phone number"
                />
              </div>
              {err && <span className="err">{err}</span>}
              <button className="btn block hs-btn" onClick={request} disabled={busy}>
                Request a bed
              </button>
              <small className="hs-note">The hostel texts you to confirm. Pay only in the app or at the hostel office.</small>
              {/* questions first? chat or call the hostel for free, no account needed */}
              <div className="hs-talk">
                <button className="btn sec" onClick={() => setTalk('chat')}>
                  <Icon name="chat" size={18} />
                  Chat
                </button>
                <button className="btn sec" onClick={() => setTalk('call')}>
                  <Icon name="phone" size={18} />
                  Call
                </button>
              </div>
            </>
          )}

          {/* what students who stayed here say */}
          <ReviewList kind="hostel" src={'/reviews/hostel/' + h.slug} />
        </div>
      </div>
      {share && (
        <ShareBox
          title="Share this hostel"
          text={h.name + (h.campus ? ' near ' + h.campus : '') + ', on AGENTX.'}
          url={window.location.origin + '/h/' + h.slug}
          onClose={() => setShare(false)}
        />
      )}
      {talk && h && !h.pending && (
        <Suspense fallback={null}>
          <HsGuestChat slug={h.slug} start={talk} onClose={() => setTalk('')} />
        </Suspense>
      )}
    </div>
  );
}

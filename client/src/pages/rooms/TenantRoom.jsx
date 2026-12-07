import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useOutletContext, useParams } from 'react-router-dom';
import Icon from '../../components/Icon.jsx';
import ShareBox from '../../components/ShareBox.jsx';
import { AgreementSheet, RoomBody } from '../../components/RoomDetail.jsx';
import { api } from '../../lib/api.js';
import { useToast } from '../../lib/toast.jsx';
import { money, roomAvail } from '../../lib/rooms.js';
import { googleDir, savedIds, toggleSaved } from '../../lib/find.js';
import RequestSheet from '../tenant/RequestSheet.jsx';
import { useAuth } from '../../lib/auth.jsx';
import { useLive } from '../../lib/realtime.jsx';
import ReportSheet from '../tenant/ReportSheet.jsx';

// A room as tenants see it: photos, price, landlord, facts, nearby places and the agreement.
// Opens over the map: full screen on phones, a panel on the right on tablets and PCs.
// Booking, "I've moved in" and Report open their pop-ups. Chat and free calls need an account (signed-out people sign in first).
export default function TenantRoom() {
  const { id } = useParams();
  const nav = useNavigate();
  const say = useToast();
  const ctx = useOutletContext() || {};
  const [r, setR] = useState(null);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [sheet, setSheet] = useState(''); // 'agreement' | 'share' | 'book' | 'movein' | 'report'
  const [saved, setSaved] = useState(() => savedIds().includes(String(id)));

  const close = useCallback(() => nav('/rooms'), [nav]);
  const { user } = useAuth();
  const { startCall } = useLive();

  // open my chat with this room's landlord (sign in first if needed), then chat or call
  const withChat = async (then) => {
    if (!user) return nav('/sign-in?next=' + encodeURIComponent('/rooms/' + id));
    try {
      const d = await api('/chats/start', { method: 'POST', body: { roomId: r.id } });
      then(d.id);
    } catch (e) {
      say(e.message);
    }
  };
  const chat = () => withChat((cid) => nav('/chats/' + cid));

  // "Tell me when it's free": one SMS when a room here is free (sign in first)
  const watch = async () => {
    if (!user) return nav('/sign-in?next=' + encodeURIComponent('/rooms/' + id));
    try {
      const { watching } = await api('/rooms/' + r.id + '/watch', { method: 'POST' });
      setR((x) => ({ ...x, watching }));
      say(watching ? 'We will send you an SMS when a room here is free.' : 'Okay, no alert for this room.');
    } catch (e) {
      say(e.message);
    }
  };
  const call = () => withChat((cid) => startCall?.({ chatId: cid, who: r.landlord, sub: r.type + ' · ' + r.area }));

  // load the room when the page opens
  useEffect(() => {
    setR(null);
    setError('');
    api('/rooms/' + id)
      .then((d) => setR(d.room))
      .catch((e) => setError(e.message));
  }, [id]);

  // keep the heart in step with the map
  useEffect(() => setSaved((ctx.saved || savedIds()).includes(String(id))), [ctx.saved, id]);

  // Esc closes the page (when no pop-up is open)
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && !sheet && close();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sheet, close]);

  const copyGps = async () => {
    try {
      await navigator.clipboard.writeText(r.gps_address);
    } catch {}
    setCopied(true);
  };
  const save = () => {
    if (ctx.onSave) return ctx.onSave(r.id);
    const on = toggleSaved(r.id);
    setSaved(on);
    say(on ? 'Saved. Find it again on this phone.' : 'Removed from saved rooms.');
  };
  // directions: the route on the map behind, or Google Maps when the page was opened on its own
  const directions = () => {
    if (ctx.onDir) {
      close();
      ctx.onDir(r);
    } else window.open(googleDir(r), '_blank', 'noreferrer');
  };

  const full = r && roomAvail({ rooms_count: r.rooms_count, rented: r.rented }).full;

  return (
    <>
      <div className="rp-scrim" onClick={close} aria-hidden="true" />
      <div className="rp" role="dialog" aria-label="Room page">
        {/* top bar: back, area, save, share */}
        <div className="rp-top">
          <button className="ib gh" onClick={close} aria-label="Back">
            <Icon name="back" />
          </button>
          <b className="rp-area">{r?.area || 'Room'}</b>
          <button className={'ib' + (saved ? ' on' : ' gh')} onClick={save} aria-label="Save room" aria-pressed={saved} disabled={!r}>
            <Icon name="heart" />
          </button>
          <button className="ib" onClick={() => setSheet('share')} aria-label="Share room" disabled={!r}>
            <Icon name="share" />
          </button>
        </div>

        {!r && !error && <p className="muted rp-msg">Loading the room…</p>}
        {error && (
          <div className="empty rp-msg">
            <span className="empty-ic">
              <Icon name="door" size={26} />
            </span>
            <b>{error}</b>
            <span>The landlord may have rented it out or taken it off the map.</span>
            <button className="btn sec" onClick={close}>
              Back to the map
            </button>
          </div>
        )}

        {r && (
          <RoomBody
            r={r}
            copied={copied}
            copyGps={copyGps}
            openAgreement={() => setSheet('agreement')}
            tenant={r.mine ? null : { onChat: chat, onReport: () => setSheet('report'), onMovedIn: () => setSheet('movein') }}
          />
        )}

        {/* is the landlord on AGENTX right now (free chat and calls) */}
        {r && !r.mine && (
          <div className="hm-onl">
            <i className={'hm-dot' + (r.landlord_online ? ' on' : '')}></i>
            <span>
              {r.landlord_online ? 'Online now · calls and chat are free over the internet' : 'Offline · send a chat, or ring their phone with call credit'}
            </span>
          </div>
        )}

        {/* bottom buttons: directions, chat, call, book (or ask to hear when it's free) */}
        {r && (
          <div className="rp-foot">
            <button className="btn sec callic" onClick={directions} aria-label="Directions" title="Directions">
              <Icon name="directions" />
            </button>
            <button className="btn sec callic" onClick={chat} aria-label="Chat with landlord" title="Chat with landlord">
              <Icon name="chat" />
            </button>
            {full ? (
              <button className={'btn watch grow' + (r.watching ? ' on' : '')} onClick={watch} aria-pressed={!!r.watching}>
                <Icon name="bell" /> {r.watching ? 'We will tell you' : "Tell me when it's free"}
              </button>
            ) : (
              <>
                <button className="btn sec callic" onClick={call} aria-label="Call landlord" title="Call landlord">
                  <Icon name="phone" />
                </button>
                <button className="btn pri grow" onClick={() => setSheet('book')}>
                  <Icon name="calendar" /> Book this room
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {sheet === 'agreement' && <AgreementSheet r={r} onClose={() => setSheet('')} />}
      {(sheet === 'book' || sheet === 'movein') && <RequestSheet room={r} kind={sheet} onClose={() => setSheet('')} />}
      {sheet === 'report' && <ReportSheet roomId={r.id} onClose={() => setSheet('')} />}
      {sheet === 'share' && (
        <ShareBox
          title="Share this room"
          text={`${r.type} in ${r.area} · ${money(r.price)} a month, on AGENTX.`}
          url={`${window.location.origin}/rooms/${r.id}`}
          onClose={() => setSheet('')}
        />
      )}
    </>
  );
}

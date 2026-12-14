import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useOutletContext, useParams, useSearchParams } from 'react-router-dom';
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
import WhoSheet from './WhoSheet.jsx';
import ChatPage from '../chat/ChatPage.jsx';

// A room as tenants see it: photos, price, landlord, facts, nearby places and the agreement.
// Opens over the map: full screen on phones, a panel on the right on tablets and PCs.
// Booking, "I've moved in" and Report open their pop-ups. Chat and free calls need a renter identity: guests fill in
// "Tell landlords who you are" once, then the chat opens inside this pop-up. On tablets and PCs the pop-up can be resized.
const RP_W = 'agx-rp-w'; // the room pop-up's width on this device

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
  // the chat open inside this pop-up, kept in the address (?chat=) so it stays open when signing in redraws the page
  const [sp, setSp] = useSearchParams();
  const chatId = sp.get('chat');
  const setChatId = (c) => setSp(c ? { chat: c } : {}, { replace: true });
  // guests: the button they tapped waits in the address (?do=) while they say who they are, then runs
  const act = sp.get('do');
  const [who, setWho] = useState(false); // the "Tell landlords who you are" pop-up
  const [send, setSend] = useState(false); // the booking pop-up sends the request at once
  const [w, setW] = useState(() => Number(localStorage.getItem(RP_W)) || 0); // the width they dragged it to (0: the usual)

  const close = useCallback(() => nav('/rooms'), [nav]);
  const { user } = useAuth();
  const { startCall, socket } = useLive();

  // open my chat with this room's landlord, then show it or call
  const withChat = async (then) => {
    try {
      const d = await api('/chats/start', { method: 'POST', body: { roomId: r.id } });
      then(d.id);
    } catch (e) {
      say(e.message);
    }
  };

  // what each button does for a signed-in renter
  const RUN = {
    chat: () => withChat((cid) => setChatId(cid)),
    call: () => withChat((cid) => startCall?.({ chatId: cid, who: r.landlord, sub: r.type + ' · ' + r.area })),
    // after the Who pop-up the booking goes straight through
    book: (now) => (setSend(!!now), setSheet('book')),
    // "Tell me when it's free": one SMS when a room here is free
    watch: async () => {
      try {
        const { watching } = await api('/rooms/' + r.id + '/watch', { method: 'POST' });
        setR((x) => ({ ...x, watching }));
        say(watching ? 'We will send you an SMS when a room here is free.' : 'Okay, no alert for this room.');
      } catch (e) {
        say(e.message);
      }
    },
  };
  // signed in: do it now; a guest says who they are first
  const ask = (what) => {
    if (user) return RUN[what]();
    setSp({ do: what }, { replace: true });
    setWho(true);
  };

  // once the guest is signed in (and, for a call, connected), run the button they tapped
  useEffect(() => {
    if (!user || !r || !RUN[act] || (act === 'call' && !socket)) return;
    setSp({}, { replace: true });
    RUN[act](true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, r, act, socket]);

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
    const onKey = (e) => e.key === 'Escape' && !sheet && !who && (chatId ? setChatId(null) : close());
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sheet, who, chatId, close]);

  // drag the pop-up's left edge to make it wider or narrower (tablets and PCs); the width is kept on this device
  const grip = (e) => {
    e.preventDefault();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const move = (ev) => setW(Math.round(Math.min(Math.max(window.innerWidth - ev.clientX, 380), Math.min(960, window.innerWidth - 80))));
    const up = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      setW((x) => (localStorage.setItem(RP_W, x), x));
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
  };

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
      <div className="rp" role="dialog" aria-label="Room page" style={w ? { '--rp-w': w + 'px' } : undefined}>
        {/* tablets and PCs: drag this edge to resize */}
        <span
          className="rp-grip"
          onPointerDown={grip}
          onDoubleClick={() => (setW(0), localStorage.removeItem(RP_W))}
          title="Drag to resize · double-click for the usual size"
          aria-hidden="true"
        />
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
            tenant={r.mine ? null : { onChat: () => ask('chat'), onReport: () => setSheet('report'), onMovedIn: () => setSheet('movein') }}
          />
        )}

        {/* is the landlord on AGENTX right now (free chat and calls) */}
        {r && !r.mine && (
          <div className="hm-onl">
            <i className={'hm-dot' + (r.landlord_online ? ' on' : '')}></i>
            <span>
              {r.landlord_online ? 'Online now · calls and chat are free over the internet' : "Offline · send a chat and they'll see it when they're back"}
            </span>
          </div>
        )}

        {/* bottom buttons: directions, chat, call, book (or ask to hear when it's free) */}
        {r && (
          <div className="rp-foot">
            <button className="btn sec callic" onClick={directions} aria-label="Directions" title="Directions">
              <Icon name="directions" />
            </button>
            <button className="btn sec callic" onClick={() => ask('chat')} aria-label="Chat with landlord" title="Chat with landlord">
              <Icon name="chat" />
            </button>
            {full ? (
              <button className={'btn watch grow' + (r.watching ? ' on' : '')} onClick={() => ask('watch')} aria-pressed={!!r.watching}>
                <Icon name="bell" /> {r.watching ? 'We will tell you' : "Tell me when it's free"}
              </button>
            ) : (
              <>
                <button className="btn sec callic" onClick={() => ask('call')} aria-label="Call landlord" title="Call landlord">
                  <Icon name="phone" />
                </button>
                <button className="btn pri grow" onClick={() => ask('book')}>
                  <Icon name="calendar" /> Book this room
                </button>
              </>
            )}
          </div>
        )}
        {/* the chat with the landlord fills this pop-up; Back returns to the room */}
        {chatId && <ChatPage chatId={chatId} onBack={() => setChatId(null)} />}
      </div>

      {sheet === 'agreement' && <AgreementSheet r={r} onClose={() => setSheet('')} />}
      {who && r && <WhoSheet onClose={() => (setWho(false), setSp({}, { replace: true }))} onDone={() => setWho(false)} />}
      {(sheet === 'book' || sheet === 'movein') && <RequestSheet room={r} kind={sheet} send={send} onClose={() => (setSheet(''), setSend(false))} />}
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

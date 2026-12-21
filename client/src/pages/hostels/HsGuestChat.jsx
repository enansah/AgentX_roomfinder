import { useEffect, useRef, useState } from 'react';
import Icon from '../../components/Icon.jsx';
import Sheet from '../../components/Sheet.jsx';
import PhoneAlerts from '../../components/PhoneAlerts.jsx';
import { api } from '../../lib/api.js';
import { useToast } from '../../lib/toast.jsx';
import { useBack } from '../../lib/back.js';
import { LiveProvider, useLive, useLiveEvent } from '../../lib/realtime.jsx';
import HsChat from './HsChat.jsx';

// A student chats with or calls a hostel with no account: the first time, only "What should the hostel call you?".
// This phone or browser keeps the chat (a private cookie); another phone starts a new one.
// start: 'chat' or 'call' (the button they tapped on the hostel's page)
export default function HsGuestChat({ slug, start = 'chat', onClose }) {
  const [d, setD] = useState(null); // { chat, hostel, messages }
  const [err, setErr] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [callNow, setCallNow] = useState(start === 'call');
  useBack(onClose);

  // load my chat with this hostel (none yet: ask for a name)
  useEffect(() => {
    api('/hostel-chat/g/' + encodeURIComponent(slug))
      .then(setD)
      .catch((e) => setErr(e.message));
  }, [slug]);

  const begin = async () => {
    if (!name.trim()) return setErr('Type what the hostel should call you.');
    setBusy(true);
    setErr('');
    try {
      const r = await api('/hostel-chat/g/' + encodeURIComponent(slug) + '/start', { method: 'POST', body: { name } });
      setD((x) => ({ ...x, chat: r.chat }));
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  // first time: just a name
  if (!d?.chat)
    return (
      <div className="lc-page hs-gchat">
        <div className="lc-head">
          <button className="ib gh" onClick={onClose} aria-label="Back">
            <Icon name="back" />
          </button>
          <span className="lc-who">
            <b>{d?.hostel.name || 'Hostel'}</b>
            <small>{start === 'call' ? 'Free internet call' : 'Chat'}</small>
          </span>
        </div>
        <div className="lc-body hs-gname">
          {d && (
            <div className="card hs-gname-c">
              <span className="hs-gname-ic">
                <Icon name={start === 'call' ? 'phone' : 'chat'} size={24} />
              </span>
              <b>What should the hostel call you?</b>
              <small>No account or phone number needed. This phone keeps your chat.</small>
              <input
                className="in"
                value={name}
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && begin()}
                placeholder="Your first name"
                maxLength={40}
                autoFocus
              />
              {err && <span className="err">{err}</span>}
              <button className="btn pri block" onClick={begin} disabled={busy}>
                {busy ? 'Please wait…' : start === 'call' ? 'Call the hostel' : 'Start chat'}
              </button>
            </div>
          )}
          {!d && (err ? <p className="muted rp-msg">{err}</p> : <p className="muted rp-msg">Loading…</p>)}
        </div>
      </div>
    );

  // the chat, with its own live connection as a guest
  return (
    <LiveProvider ns="/hg" nobody="Hostel unavailable" nobodyNote="Nobody at the hostel is free right now. Send them a message instead.">
      <GuestRoom slug={slug} d={d} setD={setD} callNow={callNow} called={() => setCallNow(false)} onClose={onClose} />
    </LiveProvider>
  );
}

function GuestRoom({ slug, d, setD, callNow, called, onClose }) {
  const say = useToast();
  const { socket, startCall } = useLive();
  const [msgs, setMsgs] = useState(d.messages);
  const [typing, setTyping] = useState(false);
  const [alerts, setAlerts] = useState(false);
  const typingT = useRef(null);
  const lastTyping = useRef(0);
  const base = '/hostel-chat/g/' + encodeURIComponent(slug);
  const chat = d.chat;

  // live: the hostel's replies (and my own from another tab), read ticks, typing, blocked
  useLiveEvent('msg', (m) => {
    if (String(m.chat_id) !== chat.id) return;
    setMsgs((L) => (L.some((x) => String(x.id) === String(m.id)) ? L : [...L, m]));
    if (!m.from_guest) {
      setTyping(false);
      api(base + '/read', { method: 'POST' }).catch(() => {});
    }
  });
  // a message edited or deleted (by me on another page, or by the hostel)
  const putMsg = (m) => setMsgs((L) => L.map((x) => (String(x.id) === String(m.id) ? m : x)));
  useLiveEvent('mchange', (m) => String(m.chat_id) === chat.id && putMsg(m));
  useLiveEvent('ticks', ({ chatId, ids }) => {
    if (chatId !== chat.id) return;
    const now = new Date().toISOString();
    setMsgs((L) => L.map((m) => (ids.includes(String(m.id)) ? { ...m, read_at: now } : m)));
  });
  useLiveEvent('typing', ({ chatId }) => {
    if (chatId !== chat.id) return;
    setTyping(true);
    clearTimeout(typingT.current);
    typingT.current = setTimeout(() => setTyping(false), 3000);
  });
  useLiveEvent('blocked', ({ chatId, on }) => chatId === chat.id && setD((x) => ({ ...x, chat: { ...x.chat, blocked: on } })));

  // Call: ring the hostel (right away when they tapped Call on the hostel's page)
  const call = () => startCall?.({ chatId: chat.id, who: d.hostel.name, sub: 'Free internet call' });
  useEffect(() => {
    if (callNow && socket && startCall) {
      called();
      call();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [callNow, socket, startCall]);

  const send = async (text) => {
    try {
      const r = await api(base + '/messages', { method: 'POST', body: { text } });
      setMsgs((L) => (L.some((x) => String(x.id) === String(r.message.id)) ? L : [...L, r.message]));
      return true;
    } catch (e) {
      say(e.message);
      return false;
    }
  };
  // tell the hostel I'm typing (at most every 2 seconds)
  const onDraft = () => {
    if (Date.now() - lastTyping.current < 2000) return;
    lastTyping.current = Date.now();
    socket?.emit('typing', { chatId: chat.id });
  };

  return (
    <>
      <HsChat
        className="hs-gchat"
        side="guest"
        head={{ name: d.hostel.name, logo: d.hostel.logo, online: d.hostel.online, sub: d.hostel.online ? 'online' : 'Replies when someone is free' }}
        msgs={msgs}
        typing={typing}
        onBack={onClose}
        onSend={send}
        msgUrl={base + '/messages'}
        onPut={putMsg}
        onDraft={onDraft}
        onCall={chat.blocked ? null : call}
        tools={
          <button className="ib gh" onClick={() => setAlerts(true)} aria-label="Alerts" title="Get an alert when the hostel replies">
            <Icon name="bell" />
          </button>
        }
        empty={
          <span className="lc-empty">
            Hi {chat.name}. Ask {d.hostel.name} about beds, fees or a visit.
          </span>
        }
        foot={
          chat.blocked && (
            <div className="lc-foot lc-ro">
              <span className="lh-grow">
                <b>You can't message this hostel</b>
                <small>This hostel is not taking your messages or calls.</small>
              </span>
            </div>
          )
        }
      />
      {alerts && (
        <Sheet title="Alerts" onClose={() => setAlerts(false)}>
          <p className="muted">Turn alerts on to hear when {d.hostel.name} replies, even with this page closed.</p>
          <PhoneAlerts as="guest" url={'/h/' + slug + '?chat=1'} />
        </Sheet>
      )}
    </>
  );
}

import { useEffect, useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import Icon from '../../components/Icon.jsx';
import Dialog from '../../components/Dialog.jsx';
import Sheet from '../../components/Sheet.jsx';
import { api } from '../../lib/api.js';
import { hasSide, useAuth } from '../../lib/auth.jsx';
import { useToast } from '../../lib/toast.jsx';
import { useLive, useLiveEvent } from '../../lib/realtime.jsx';
import { curHostel } from '../../lib/hostels.js';
import HsChat, { hsCallText, hsInitialsOf } from './HsChat.jsx';
import './hostels.css';

// the last line: "You: …" for my reply, "Amos: …" for someone else's at the hostel
const lastText = (c) =>
  c.last_kind === 'call' ? hsCallText(c.last_secs) : (c.last_mine ? 'You: ' : c.last_by ? c.last_by + ': ' : '') + c.last_body;

// Students' chats with the hostel (guests, no account), newest first; updates live. Used in Messages & help and
// beside the open chat on tablets and computers. active: the chat open beside the list
export function HsChatList({ hid, onOpen, active, empty }) {
  const [chats, setChats] = useState(null);
  const [reads, setReads] = useState(false); // the manager, while porters answer: read only
  const load = () =>
    api('/hostel-chat/h/' + hid + '/chats')
      .then((d) => (setChats(d.chats), setReads(d.canReply === false)))
      .catch(() => setChats([]));
  useEffect(() => {
    if (hid) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hid, active]);
  // a new message, or one being read at the hostel, updates the list
  useLiveEvent('hmsg', (m) => String(m.hostel_id) === String(hid) && load());
  useLiveEvent('hread', load);
  useLiveEvent('mchange', (m) => String(m.hostel_id) === String(hid) && load()); // an edit or delete changes the last line
  if (chats === null) return <p className="muted">Loading students' chats…</p>;
  if (!chats.length) return empty || null;
  return (
    <>
      <h3 className="ms-h">Students' chats</h3>
      {reads && <p className="muted ms-ro">Your porters answer students. You can read chats and block a student.</p>}
      <div className="card ms-list">
        {chats.map((c) => (
          <button key={c.id} className={'srow ms-row' + (String(c.id) === String(active) ? ' on' : '')} onClick={() => onOpen(c)}>
            <span className="lc-av ms-av">
              {hsInitialsOf(c.name)}
              <i className={c.online ? 'on' : ''}></i>
            </span>
            <span className="ms-t">
              <b>{c.name}</b>
              <small className="ms-room">{c.blocked_at ? 'Blocked' : 'Student · no account'}</small>
              <small className={'ms-last' + (c.unread ? ' new' : '')}>{lastText(c)}</small>
            </span>
            {c.unread > 0 && <span className="ms-count">{c.unread}</span>}
          </button>
        ))}
      </div>
    </>
  );
}

// the number of students' messages nobody at the hostel has read (the dot on the chat button); updates live
export function useHsUnread(hid, on) {
  const [n, setN] = useState(0);
  const load = () =>
    on && hid
      ? api('/hostel-chat/h/' + hid + '/unread')
          .then((d) => setN(d.unread))
          .catch(() => {})
      : setN(0);
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hid, on]);
  useLiveEvent('hmsg', (m) => String(m.hostel_id) === String(hid) && load());
  useLiveEvent('hread', load);
  return n;
}

// tablets on their side and computers: the list and the open chat side by side
const WIDE = '(min-width: 900px)';
function useWide() {
  const [wide, setWide] = useState(() => window.matchMedia(WIDE).matches);
  useEffect(() => {
    const mq = window.matchMedia(WIDE);
    const ch = () => setWide(mq.matches);
    mq.addEventListener('change', ch);
    return () => mq.removeEventListener('change', ch);
  }, []);
  return wide;
}

// /hostel/messages/:cid?: the hostel's chats with students (the manager, and porters allowed to answer)
export default function HsMessages() {
  const { user, loading } = useAuth();
  const { pathname } = useLocation();
  const [hid, setHid] = useState(curHostel());
  useEffect(() => {
    if (hid || !user) return;
    api('/hostels/mine')
      .then((d) => setHid(String(d.hostels?.[0]?.id || '')))
      .catch(() => {});
  }, [hid, user]);
  if (loading) return null;
  if (!user) return <Navigate to="/hostels/sign-in" replace />;
  // signed in on Homes only: type the code sent to this number first, then back to this chat
  if (!hasSide(user, 'hostels')) return <Navigate to="/hostels/sign-in" state={{ phone: user.phone || user.email, next: pathname }} replace />;
  if (!hid) return null;
  return <Messages hid={hid} />;
}

function Messages({ hid }) {
  const { cid } = useParams();
  const nav = useNavigate();
  const wide = useWide();
  const open = (c) => nav('/hostel/messages/' + c.id, { replace: !!cid }); // switching chats doesn't pile up Back steps
  const home = () => nav('/hostel');
  // a phone with a chat picked: the chat on its own
  if (!wide && cid) return <StaffChat key={cid} hid={hid} cid={cid} onBack={() => nav(-1)} />;
  return (
    <div className="lc-two hs-msgs">
      <aside className={'lc-side' + (wide ? '' : ' alone')}>
        <div className="lc-side-h">
          <button className="ib gh" onClick={home} aria-label="Back">
            <Icon name="back" />
          </button>
          <b>Students' chats</b>
        </div>
        <div className="lc-side-l">
          <HsChatList
            hid={hid}
            onOpen={open}
            active={cid}
            empty={<p className="muted lc-side-none">No chats yet. When a student chats with or calls your hostel from its page, it shows here.</p>}
          />
        </div>
      </aside>
      {wide &&
        (cid ? (
          <StaffChat key={cid} hid={hid} cid={cid} onBack={home} />
        ) : (
          <div className="lc-pick">
            <span className="lc-pick-ic">
              <Icon name="chatPen" size={30} />
            </span>
            <b>Pick a chat</b>
            <small>Choose a student's chat on the left to read and reply.</small>
          </div>
        ))}
    </div>
  );
}

// one student's chat, as the hostel sees it: reply, and block or unblock
function StaffChat({ hid, cid, onBack }) {
  const say = useToast();
  const { user } = useAuth();
  const { socket } = useLive();
  const [chat, setChat] = useState(null);
  const [msgs, setMsgs] = useState([]);
  const [err, setErr] = useState('');
  const [typing, setTyping] = useState(false);
  const [menu, setMenu] = useState(false); // the ⋮ menu
  const [ask, setAsk] = useState(false); // "Block …?" open
  const [busy, setBusy] = useState(false);
  const typingT = useRef(null);
  const lastTyping = useRef(0);
  const base = '/hostel-chat/h/' + hid + '/chats/' + cid;

  // load it; opening it marks the student's messages read
  useEffect(() => {
    api(base)
      .then((d) => (setChat(d.chat), setMsgs(d.messages)))
      .catch((e) => setErr(e.message));
  }, [base]);

  // live: the student's messages (and replies from others at the hostel), read ticks, typing
  useLiveEvent('hmsg', (m) => {
    if (String(m.chat_id) !== String(cid)) return;
    setMsgs((L) => (L.some((x) => String(x.id) === String(m.id)) ? L : [...L, m]));
    if (m.from_guest) {
      setTyping(false);
      if (chat?.canReply) api(base + '/read', { method: 'POST' }).catch(() => {});
    }
  });
  // a message edited or deleted (by me on another page, the student, or someone else at the hostel)
  const putMsg = (m) => setMsgs((L) => L.map((x) => (String(x.id) === String(m.id) ? m : x)));
  useLiveEvent('mchange', (m) => String(m.chat_id) === String(cid) && putMsg(m));
  useLiveEvent('hticks', ({ chatId, ids }) => {
    if (chatId !== String(cid)) return;
    const now = new Date().toISOString();
    setMsgs((L) => L.map((m) => (ids.includes(String(m.id)) ? { ...m, read_at: now } : m)));
  });
  useLiveEvent('htyping', ({ chatId }) => {
    if (chatId !== String(cid)) return;
    setTyping(true);
    clearTimeout(typingT.current);
    typingT.current = setTimeout(() => setTyping(false), 3000);
  });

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
  const onDraft = () => {
    if (Date.now() - lastTyping.current < 2000) return;
    lastTyping.current = Date.now();
    socket?.emit('htyping', { chatId: cid });
  };
  // block (asks first) or unblock
  const block = async (on) => {
    setBusy(true);
    try {
      await api(base + '/block', { method: on ? 'PUT' : 'DELETE' });
      setChat((c) => ({ ...c, blocked: on }));
      setAsk(false);
      say(on ? chat.name + ' is blocked. They can no longer message or call your hostel.' : chat.name + ' is unblocked.');
    } catch (e) {
      say(e.message);
    } finally {
      setBusy(false);
    }
  };

  if (!chat)
    return (
      <div className="lc-page">
        <div className="lc-head">
          <button className="ib gh" onClick={onBack} aria-label="Back">
            <Icon name="back" />
          </button>
        </div>
        <p className="muted rp-msg">{err || 'Loading…'}</p>
      </div>
    );
  return (
    <>
      <HsChat
        side="staff"
        head={{ name: chat.name, online: chat.online, sub: chat.blocked ? 'Blocked' : chat.online ? 'online' : 'Student · no account' }}
        msgs={msgs}
        typing={typing}
        onBack={onBack}
        onSend={send}
        msgUrl={base + '/messages'}
        meId={user?.id}
        staff={chat.staff}
        onPut={putMsg}
        onDraft={onDraft}
        tools={
          !chat.blocked && (
            <button className="ib gh" onClick={() => setMenu(true)} aria-label="More" title="More">
              <Icon name="dots" />
            </button>
          )
        }
        foot={
          chat.blocked ? (
            <div className="lc-foot lc-ro">
              <span className="lh-grow">
                <b>You blocked {chat.name}</b>
                <small>They can't message or call your hostel.</small>
              </span>
              <button className="btn sec sm" onClick={() => block(false)} disabled={busy}>
                Unblock
              </button>
            </div>
          ) : (
            !chat.canReply && (
              <div className="lc-foot lc-ro">
                <span className="lh-grow">
                  <b>Your porters answer students</b>
                  <small>You can read this chat and block {chat.name}. You reply only while no porter has Messages and calls on.</small>
                </span>
              </div>
            )
          )
        }
      />
      {menu && (
        <Sheet title={chat.name} onClose={() => setMenu(false)}>
          <div className="card" style={{ overflow: 'hidden' }}>
            <button className="srow" onClick={() => (setMenu(false), setAsk(true))}>
              <Icon name="shield" />
              <span className="ms-t">
                <b>Block {chat.name}</b>
                <small>They can no longer message or call your hostel</small>
              </span>
            </button>
          </div>
        </Sheet>
      )}
      {ask && (
        <Dialog title={'Block ' + chat.name + '?'} okLabel="Block" onCancel={() => setAsk(false)} onOk={() => block(true)} danger busy={busy}>
          They can no longer message or call your hostel from this phone. You can unblock them later.
        </Dialog>
      )}
    </>
  );
}

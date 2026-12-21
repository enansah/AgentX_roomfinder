import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import Icon from '../../components/Icon.jsx';
import { api } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.jsx';
import { useToast } from '../../lib/toast.jsx';
import { money } from '../../lib/rooms.js';
import { seenText, useLive, useLiveEvent } from '../../lib/realtime.jsx';
import { useBack } from '../../lib/back.js';
import { VoiceButton, VoiceNote, postVoice } from '../../components/Voice.jsx';
import NotifyBell from '../../components/NotifyBell.jsx';
import MsgMenu, { Deleted, Edited } from '../../components/MsgMenu.jsx';
import SendBtn from '../../components/SendBtn.jsx';

const QUICK = ['Is the room still free?', 'Can I come and see it?', 'What about water and light?'];
const ONE = 'M4 12.5l5 5L20 6.5';
const TWO = 'M1.5 12.5l5 5L17 7 M10.5 16l1.5 1.5L22.5 7';
const time = (t) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const dayOf = (t) => {
  const d = new Date(t);
  const days = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 864e5);
  return days <= 0 ? 'Today' : days === 1 ? 'Yesterday' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
};
// "Missed call", "Call · 3:12", or "Phone call · 3:12" for calls to a normal phone with call credit
const callText = (m) =>
  m.call_secs == null ? 'Missed call' : (m.body === 'phone' ? 'Phone call · ' : 'Call · ') + Math.floor(m.call_secs / 60) + ':' + String(m.call_secs % 60).padStart(2, '0');

// A chat between a renter and a landlord about one room. New messages, typing and ticks arrive live.
// chatId and onBack: the chat shown inside a room's pop-up (Back returns to the room) instead of its own page
export default function ChatPage({ chatId, onBack }) {
  const params = useParams();
  const id = chatId || params.id;
  const nav = useNavigate();
  const say = useToast();
  const { user } = useAuth();
  const { startCall, refreshUnread } = useLive();
  const [chat, setChat] = useState(null);
  const [msgs, setMsgs] = useState([]);
  const [error, setError] = useState('');
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState(null); // the message I'm changing: { id, text }
  const [typing, setTyping] = useState(false);
  const body = useRef(null);
  const typingT = useRef(null);
  const lastTyping = useRef(0);
  const me = String(user?.id);

  // load the chat; opening it marks the other person's messages as read
  useEffect(() => {
    setChat(null);
    setError('');
    api('/chats/' + id)
      .then((d) => {
        setChat(d.chat);
        setMsgs(d.messages);
        refreshUnread?.();
      })
      .catch((e) => setError(e.message));
  }, [id, refreshUnread]);

  // keep the newest message in view
  useEffect(() => {
    if (body.current) body.current.scrollTop = body.current.scrollHeight;
  }, [msgs, typing]);

  // live: new messages, ticks, typing, online status
  useLiveEvent('msg', (m) => {
    if (String(m.chat_id) !== String(id)) return;
    setMsgs((L) => (L.some((x) => String(x.id) === String(m.id)) ? L : [...L, m]));
    if (String(m.sender_id) !== me) {
      setTyping(false);
      api('/chats/' + id + '/read', { method: 'POST' })
        .then(() => refreshUnread?.())
        .catch(() => {});
    }
  });
  // a message was changed or deleted (by me on another page, or by the other person)
  useLiveEvent('msg:edit', (m) => {
    if (String(m.chat_id) !== String(id)) return;
    setMsgs((L) => L.map((x) => (String(x.id) === String(m.id) ? m : x)));
  });
  useLiveEvent('ticks', ({ chatId, ids, state }) => {
    if (String(chatId) !== String(id)) return;
    const now = new Date().toISOString();
    setMsgs((L) => L.map((m) => (ids.includes(String(m.id)) ? { ...m, delivered_at: m.delivered_at || now, read_at: state === 'read' ? now : m.read_at } : m)));
  });
  useLiveEvent('typing', ({ chatId }) => {
    if (String(chatId) !== String(id)) return;
    setTyping(true);
    clearTimeout(typingT.current);
    typingT.current = setTimeout(() => setTyping(false), 3000);
  });
  useLiveEvent('presence', ({ userId, online, lastSeen }) => {
    if (chat && String(userId) === chat.other.id) setChat((c) => ({ ...c, other: { ...c.other, online, last_seen: lastSeen || c.other.last_seen } }));
  });
  const { socket } = useLive();

  // send a message (typed, or one of the quick questions)
  const send = async (raw) => {
    const text = String(raw ?? draft).trim();
    if (!text) return;
    if (editing && raw == null) return saveEdit(text);
    if (raw == null) setDraft('');
    try {
      const d = await api('/chats/' + id + '/messages', { method: 'POST', body: { text } });
      setMsgs((L) => (L.some((x) => String(x.id) === String(d.message.id)) ? L : [...L, d.message]));
    } catch (e) {
      say(e.message);
      if (raw == null) setDraft(text);
    }
  };
  // edit and delete my own messages (the ⋮ on a message)
  const putMsg = (m) => setMsgs((L) => L.map((x) => (String(x.id) === String(m.id) ? m : x)));
  const startEdit = (m) => (setEditing({ id: m.id, text: m.body }), setDraft(m.body));
  const stopEdit = () => (setEditing(null), setDraft(''));
  const saveEdit = async (text) => {
    try {
      const d = await api('/chats/' + id + '/messages/' + editing.id, { method: 'PATCH', body: { text } });
      putMsg(d.message);
      stopEdit();
    } catch (e) {
      say(e.message);
    }
  };
  const delMsg = async (m) => putMsg((await api('/chats/' + id + '/messages/' + m.id, { method: 'DELETE' })).message);
  // send a voice note
  const sendVoice = async (blob, secs) => {
    const d = await postVoice('/chats/' + id + '/voice', blob, secs);
    setMsgs((L) => (L.some((x) => String(x.id) === String(d.message.id)) ? L : [...L, d.message]));
  };
  // tell the other person I am typing (at most every 2 seconds)
  const onDraft = (e) => {
    setDraft(e.target.value);
    if (Date.now() - lastTyping.current > 2000) {
      lastTyping.current = Date.now();
      socket?.emit('typing', { chatId: id });
    }
  };

  const back = onBack || (() => (window.history.length > 1 ? nav(-1) : nav(chat?.mine ? '/landlord' : '/rooms/' + (chat?.room_id || ''))));
  // inside a room's pop-up, the phone's Back returns to the room
  useBack(() => onBack?.(), !!onBack);
  const o = chat?.other;
  const first = o?.name.split(' ')[0];
  const initials = o ? o.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase() : '';
  const call = () => startCall?.({ chatId: id, who: o.name, sub: chat.type + ' · ' + chat.area });
  const offline = o && !o.online && msgs.some((m) => String(m.sender_id) === me && m.kind !== 'call' && !m.delivered_at);

  return (
    <div className={'lc-page' + (onBack ? ' lc-in' : '')}>
      {/* top: back, who, online or last seen, call */}
      <div className="lc-head">
        <button className="ib gh" onClick={back} aria-label="Back">
          <Icon name="back" />
        </button>
        {o && (
          <>
            <span className="lc-av">
              {initials}
              <i className={o.online ? 'on' : ''}></i>
            </span>
            <span className="lc-who">
              <b>{o.name}</b>
              <small className={o.online ? 'on' : ''}>{typing ? 'typing…' : seenText(o.online, o.last_seen)}</small>
            </span>
            {/* the renter: tell me when the landlord replies (phone alert and/or one email) */}
            {!chat.mine && <NotifyBell base={'/chats/' + chat.id} url={'/chats/' + chat.id} who={o.name.split(' ')[0]} check={chat.id} />}
            {!chat.readOnly && (
              <button className="ib gh" onClick={call} aria-label={chat.mine ? 'Call' : 'Call landlord'} title={chat.mine ? 'Call' : 'Call landlord'}>
                <Icon name="phone" />
              </button>
            )}
          </>
        )}
      </div>

      {error && <p className="muted rp-msg">{error}</p>}
      {chat && (
        <>
          {/* the room this chat is about */}
          <button className="lc-room" onClick={() => (onBack ? onBack() : nav(chat.mine ? '/landlord/rooms/' + chat.room_id : '/rooms/' + chat.room_id))}>
            {chat.cover ? <img src={chat.cover} alt="" /> : <span className="lc-noimg"><Icon name="door" /></span>}
            <span>
              <b>{chat.type}</b>
              <small>
                {money(chat.price)} /month · {chat.area}
              </small>
            </span>
          </button>

          <div className="lc-body" ref={body}>
            <div className="lc-note">
              <Icon name="shield" size={16} />
              <span>Chat uses the internet, not SMS. Phone numbers typed in chat are hidden. Never send money before you see the room and read the agreement.</span>
            </div>
            {msgs.length === 0 && (
              <>
                <span className="lc-empty">{chat.mine ? 'No messages yet.' : 'Say hello and ask about the room.'}</span>
                {!chat.mine && (
                  <div className="lc-quick">
                    {QUICK.map((q) => (
                      <button key={q} className="lc-q" onClick={() => send(q)}>
                        {q}
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
            {msgs.map((m, i) => {
              const mine = String(m.sender_id) === me;
              const day = dayOf(m.created_at);
              const newDay = i === 0 || dayOf(msgs[i - 1].created_at) !== day;
              const state = m.read_at ? 'read' : m.delivered_at ? 'got' : 'sent';
              return (
                <div key={m.id} className="lc-row">
                  {newDay && <span className="lc-day">{day}</span>}
                  {m.kind === 'call' ? (
                    <span className="lc-call">
                      <Icon name="phone" size={14} /> {callText(m)} · {time(m.created_at)}
                    </span>
                  ) : (
                    <div className={'lc-m ' + (mine ? 'me' : 'them') + (m.kind === 'voice' && !m.deleted_at ? ' lc-voice' : '') + (m.deleted_at ? '' : ' has-msgm')}>
                      {/* ⋮: copy, edit, delete */}
                      {!m.deleted_at && (
                        <MsgMenu
                          text={m.kind === 'voice' ? '' : m.body}
                          mine={mine && !chat.readOnly}
                          sentAt={m.created_at}
                          onEdit={() => startEdit(m)}
                          onDelete={() => delMsg(m)}
                        />
                      )}
                      {m.deleted_at ? (
                        <Deleted />
                      ) : m.kind === 'voice' ? (
                        <VoiceNote src={m.voice_on ? `/api/chats/${id}/voice/${m.id}` : null} secs={m.voice_secs} mine={mine} />
                      ) : (
                        <span>{m.body}</span>
                      )}
                      <small>
                        {time(m.created_at)}
                        <Edited m={m} />
                        {mine && (
                          <svg className={'lc-tick' + (state === 'read' ? ' read' : '')} viewBox="0 0 24 24" role="img" aria-label={state === 'read' ? 'Read' : state === 'got' ? 'Delivered' : 'Sent'}>
                            <path d={state === 'sent' ? ONE : TWO} />
                          </svg>
                        )}
                      </small>
                    </div>
                  )}
                </div>
              );
            })}
            {typing && <div className="lc-m them lc-typing">typing…</div>}
            {offline && (
              <small className="lc-off">
                {o.last_seen ? first + ' was ' + seenText(false, o.last_seen) : first + ' is offline'}. They will see your message when they are back online.
              </small>
            )}
          </div>

          {/* read only (the landlord's plan is unpaid): no typing, a note and Pay instead */}
          {chat.readOnly ? (
            <div className="lc-foot lc-ro">
              <span className="lh-grow">
                <b>Your account is read only</b>
                <small>Your plan is unpaid, so you can't reply or call. Pay to answer {first}.</small>
              </span>
              <button className="btn pri sm" onClick={() => nav('/landlord/plan', { state: { pay: 'plan' } })}>
                Pay GH₵49
              </button>
            </div>
          ) : (
            <>
            {/* changing a message: the old words and ✕ */}
            {editing && (
              <div className="msg-editbar lc-editbar">
                <Icon name="edit" size={14} />
                <span>Editing: {editing.text}</span>
                <button type="button" onClick={stopEdit} aria-label="Cancel editing">
                  <Icon name="close" size={14} />
                </button>
              </div>
            )}
            <div className="lc-foot">
              <input
                className="in"
                value={draft}
                onChange={onDraft}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    send();
                  }
                }}
                placeholder="Type a message…"
                aria-label="Message"
                maxLength={2000}
              />
              {!editing && <VoiceButton onSend={sendVoice} />}
              <SendBtn className="lc-send" editing={!!editing} onClick={() => send()} />
            </div>
            </>
          )}
        </>
      )}
    </div>
  );
}

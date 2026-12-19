import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Sheet from './Sheet.jsx';
import Icon from './Icon.jsx';
import { api } from '../lib/api.js';
import { useLiveEvent } from '../lib/realtime.jsx';
import { HelpSheet, RateSheet } from '../pages/help/HelpSheets.jsx';
import HelpChat from './HelpChat.jsx';
import { useLiveOpen } from '../lib/liveHours.js';

const initialsOf = (name) =>
  name
    .split(/\s+/)
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
const lastText = (c) =>
  c.last_kind === 'voice' ? (c.last_mine ? 'You: ' : '') + 'Voice note' : c.last_kind === 'call' ? (c.last_secs == null ? 'Missed call' : c.last_body === 'phone' ? 'Phone call' : 'Call') : (c.last_mine ? 'You: ' : '') + c.last_body;

// one chat row: who, which room, the last message, unread count (on: the chat open beside the list)
function ChatRow({ c, open, on }) {
  return (
    <button className={'srow ms-row' + (on ? ' on' : '')} onClick={open} aria-current={on || undefined}>
      <span className="lc-av ms-av">
        {initialsOf(c.other_name)}
        <i className={c.online ? 'on' : ''}></i>
      </span>
      <span className="ms-t">
        <b>{c.other_name}</b>
        <small className="ms-room">
          {c.type} · {c.area}
        </small>
        <small className={'ms-last' + (c.unread ? ' new' : '')}>{lastText(c)}</small>
      </span>
      {c.unread > 0 && <span className="ms-count">{c.unread}</span>}
    </button>
  );
}

// the room chats, in two groups (chats about my rooms, my chats with landlords). Updates live.
// onOpen(chat); active: the id of the chat shown beside the list (the wide Chats page)
export function ChatList({ onOpen, active, empty }) {
  const [chats, setChats] = useState(null);
  const load = () =>
    api('/chats')
      .then((d) => setChats(d.chats))
      .catch(() => setChats([]));
  useEffect(() => {
    load();
  }, [active]);
  // a new message or someone coming online updates the list
  useLiveEvent('msg', load);
  useLiveEvent('msg:edit', load);
  useLiveEvent('presence', ({ userId, online }) => setChats((L) => L && L.map((c) => (String(c.other_id) === String(userId) ? { ...c, online } : c))));
  const mine = (chats || []).filter((c) => c.about_my_room);
  const theirs = (chats || []).filter((c) => !c.about_my_room);
  const row = (c) => <ChatRow key={c.id} c={c} open={() => onOpen(c)} on={String(c.id) === String(active)} />;
  return (
    <>
      {chats === null && <p className="muted">Loading your chats…</p>}
      {chats?.length === 0 && empty}
      {mine.length > 0 && (
        <>
          <h3 className="ms-h">Chats about your rooms</h3>
          <div className="card ms-list">{mine.map(row)}</div>
        </>
      )}
      {theirs.length > 0 && (
        <>
          <h3 className="ms-h">Your chats with landlords</h3>
          <div className="card ms-list">{theirs.map(row)}</div>
        </>
      )}
    </>
  );
}

// "Messages & help": chats about rooms (landlords: chats about their rooms; renters: chats they started), then help rows
export default function MessagesSheet({ onClose, helpPath }) {
  const nav = useNavigate();
  const [sub, setSub] = useState(''); // 'help', 'rate' or 'chat', shown in place of this sheet
  const [helpNew, setHelpNew] = useState(0); // team replies not read yet
  const liveOn = useLiveOpen(); // Live chat only in its hours (unless the team replied and it isn't read yet)
  useEffect(() => {
    api('/help/unread')
      .then((d) => setHelpNew(d.unread))
      .catch(() => {});
  }, [sub]);

  const open = (c) => {
    onClose();
    nav('/chats/' + c.id);
  };

  // ✕ on these closes everything (just the chat button is left); ‹ comes back to this list
  const back = () => setSub('');
  if (sub === 'help') return <HelpSheet onClose={onClose} onBack={back} helpPath={helpPath} corner="next" />;
  if (sub === 'rate') return <RateSheet onClose={onClose} onBack={back} corner="next" />;
  if (sub === 'chat') return <HelpChat onClose={onClose} onBack={back} corner="next" />;

  return (
    <Sheet title="Messages & help" onClose={onClose} className="ms-sheet" corner="up">
      <ChatList onOpen={open} />

      {/* help rows: live chat with the AGENTX team, rating, contact */}
      <div className="card" style={{ overflow: 'hidden' }}>
        {(liveOn || helpNew > 0) && (
          <button className="srow" onClick={() => setSub('chat')}>
            <Icon name="chat" />
            <span className="grow">
              Live chat<small>Chat with the AGENTX team</small>
            </span>
            {helpNew > 0 && <span className="ms-count">{helpNew}</span>}
          </button>
        )}
        <button className="srow" onClick={() => setSub('rate')}>
          <Icon name="star" />
          <span className="grow">
            Rate AGENTX<small>Tell us what works and what to fix</small>
          </span>
        </button>
        <button className="srow" onClick={() => setSub('help')}>
          <Icon name="info" />
          <span className="grow">
            Help &amp; contact<small>Email AGENTX or read rent help</small>
          </span>
        </button>
      </div>
    </Sheet>
  );
}

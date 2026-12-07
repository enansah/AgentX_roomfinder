import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Sheet from './Sheet.jsx';
import Icon from './Icon.jsx';
import { api } from '../lib/api.js';
import { useToast } from '../lib/toast.jsx';
import { useLiveEvent } from '../lib/realtime.jsx';
import { HelpSheet, RateSheet } from '../pages/help/HelpSheets.jsx';

const initialsOf = (name) =>
  name
    .split(/\s+/)
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
const lastText = (c) =>
  c.last_kind === 'call' ? (c.last_secs == null ? 'Missed call' : c.last_body === 'phone' ? 'Phone call' : 'Call') : (c.last_mine ? 'You: ' : '') + c.last_body;

// one chat row: who, which room, the last message, unread count
function ChatRow({ c, open }) {
  return (
    <button className="srow ms-row" onClick={open}>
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

// "Messages & help": chats about rooms (landlords: chats about their rooms; renters: chats they started), then help rows
export default function MessagesSheet({ onClose, helpPath }) {
  const nav = useNavigate();
  const say = useToast();
  const [chats, setChats] = useState(null);
  const [sub, setSub] = useState(''); // 'help' or 'rate', shown in place of this sheet

  const load = () =>
    api('/chats')
      .then((d) => setChats(d.chats))
      .catch(() => setChats([]));
  useEffect(() => {
    load();
  }, []);
  // a new message or someone coming online updates the list
  useLiveEvent('msg', load);
  useLiveEvent('presence', ({ userId, online }) => setChats((L) => L && L.map((c) => (String(c.other_id) === String(userId) ? { ...c, online } : c))));

  const open = (c) => {
    onClose();
    nav('/chats/' + c.id);
  };
  const mine = (chats || []).filter((c) => c.about_my_room);
  const theirs = (chats || []).filter((c) => !c.about_my_room);

  if (sub === 'help') return <HelpSheet onClose={() => setSub('')} helpPath={helpPath} />;
  if (sub === 'rate') return <RateSheet onClose={() => setSub('')} />;

  return (
    <Sheet title="Messages & help" onClose={onClose} className="ms-sheet">
      {chats === null && <p className="muted">Loading your chats…</p>}
      {mine.length > 0 && (
        <>
          <h3 className="ms-h">Chats about your rooms</h3>
          <div className="card ms-list">
            {mine.map((c) => (
              <ChatRow key={c.id} c={c} open={() => open(c)} />
            ))}
          </div>
        </>
      )}
      {theirs.length > 0 && (
        <>
          <h3 className="ms-h">Your chats with landlords</h3>
          <div className="card ms-list">
            {theirs.map((c) => (
              <ChatRow key={c.id} c={c} open={() => open(c)} />
            ))}
          </div>
        </>
      )}

      {/* help rows (Live chat comes with the AGENTX team pages) */}
      <div className="card" style={{ overflow: 'hidden' }}>
        <button className="srow" onClick={() => say('Live chat with AGENTX opens soon.')}>
          <Icon name="chat" />
          <span className="grow">
            Live chat<small>Opens soon</small>
          </span>
        </button>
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

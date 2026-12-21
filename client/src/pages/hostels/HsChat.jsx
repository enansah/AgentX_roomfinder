import { useEffect, useRef, useState } from 'react';
import Icon from '../../components/Icon.jsx';

const ONE = 'M4 12.5l5 5L20 6.5';
const TWO = 'M1.5 12.5l5 5L17 7 M10.5 16l1.5 1.5L22.5 7';
const time = (t) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const dayOf = (t) => {
  const days = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 864e5);
  return days <= 0 ? 'Today' : days === 1 ? 'Yesterday' : new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
};
// "Missed call" or "Call · 3:12"
export const hsCallText = (secs) => (secs == null ? 'Missed call' : 'Call · ' + Math.floor(secs / 60) + ':' + String(secs % 60).padStart(2, '0'));
export const hsInitialsOf = (name) =>
  String(name || '?')
    .split(/\s+/)
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

// A chat between a student (a guest, no account) and a hostel, drawn like the room chats.
// side: 'guest' (the student) or 'staff' (the hostel); head: { name, sub, online, logo }; foot: shown in place of the
// typing bar (e.g. blocked); onDraft: told when typing (for "typing…"); tools: extra header buttons
export default function HsChat({ side, head, msgs, typing, onBack, onSend, onCall, onDraft, tools, foot, empty, className = '' }) {
  const [draft, setDraft] = useState('');
  const body = useRef(null);
  // keep the newest message in view
  useEffect(() => {
    if (body.current) body.current.scrollTop = body.current.scrollHeight;
  }, [msgs, typing]);

  const send = async (raw) => {
    const text = String(raw ?? draft).trim();
    if (!text) return;
    if (raw == null) setDraft('');
    if (!(await onSend(text)) && raw == null) setDraft(text); // not sent: keep the words
  };

  return (
    <div className={'lc-page ' + className}>
      {/* top: back, who, online, call */}
      <div className="lc-head">
        <button className="ib gh" onClick={onBack} aria-label="Back">
          <Icon name="back" />
        </button>
        <span className="lc-av">
          {head.logo ? <img className="av-img" src={head.logo} alt="" /> : hsInitialsOf(head.name)}
          <i className={head.online ? 'on' : ''}></i>
        </span>
        <span className="lc-who">
          <b>{head.name}</b>
          <small className={head.online ? 'on' : ''}>{typing ? 'typing…' : head.sub}</small>
        </span>
        {tools}
        {onCall && (
          <button className="ib gh" onClick={onCall} aria-label="Call" title="Call">
            <Icon name="phone" />
          </button>
        )}
      </div>

      <div className="lc-body" ref={body}>
        <div className="lc-note">
          <Icon name="shield" size={16} />
          <span>
            {side === 'guest'
              ? 'No account needed. Never pay anyone in chat. Pay only in the app or at the hostel office.'
              : 'Students chat without an account. Phone numbers typed in chat are hidden.'}
          </span>
        </div>
        {msgs.length === 0 && empty}
        {msgs.map((m, i) => {
          const mine = side === 'guest' ? m.from_guest : !m.from_guest;
          const day = dayOf(m.created_at);
          const newDay = i === 0 || dayOf(msgs[i - 1].created_at) !== day;
          return (
            <div key={m.id} className="lc-row">
              {newDay && <span className="lc-day">{day}</span>}
              {m.kind === 'call' ? (
                <span className="lc-call">
                  <Icon name="phone" size={14} /> {hsCallText(m.call_secs)} · {time(m.created_at)}
                </span>
              ) : (
                <div className={'lc-m ' + (mine ? 'me' : 'them')}>
                  <span>{m.body}</span>
                  <small>
                    {time(m.created_at)}
                    {mine && (
                      <svg className={'lc-tick' + (m.read_at ? ' read' : '')} viewBox="0 0 24 24" role="img" aria-label={m.read_at ? 'Read' : 'Sent'}>
                        <path d={m.read_at ? TWO : ONE} />
                      </svg>
                    )}
                  </small>
                </div>
              )}
            </div>
          );
        })}
        {typing && <div className="lc-m them lc-typing">typing…</div>}
      </div>

      {foot || (
        <div className="lc-foot">
          <input
            className="in"
            value={draft}
            onChange={(e) => (setDraft(e.target.value), onDraft?.())}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                send();
              }
            }}
            placeholder="Type a message…"
            aria-label="Message"
            maxLength={1000}
          />
          <button className="btn pri msg-send lc-send" onClick={() => send()}>
            Send
          </button>
        </div>
      )}
    </div>
  );
}

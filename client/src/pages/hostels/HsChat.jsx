import { useEffect, useRef, useState } from 'react';
import Icon from '../../components/Icon.jsx';
import MsgMenu, { Deleted, Edited } from '../../components/MsgMenu.jsx';
import SendBtn from '../../components/SendBtn.jsx';
import { api } from '../../lib/api.js';
import { useToast } from '../../lib/toast.jsx';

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

// "Kwame · Porter" over a reply someone else at the hostel sent
const ROLE = { manager: 'Manager', porter: 'Porter', left: 'No longer at the hostel' };
const byLine = (p) => (p ? String(p.name || 'Someone').split(' ')[0] + ' · ' + (ROLE[p.role] || 'Staff') : 'Someone at the hostel');

// A chat between a student (a guest, no account) and a hostel, drawn like the room chats.
// side: 'guest' (the student) or 'staff' (the hostel); head: { name, sub, online, logo }; foot: shown in place of the
// typing bar (e.g. blocked); onDraft: told when typing (for "typing…"); tools: extra header buttons;
// msgUrl: where my messages are edited and deleted (…/messages); onPut: a changed message goes back into the list;
// meId: the signed-in hostel member (staff side: only their own replies can be changed);
// staff: { id: { name, role } } of the hostel's people, so the hostel side sees who sent each reply
export default function HsChat({
  side,
  head,
  msgs,
  typing,
  onBack,
  onSend,
  onCall,
  onDraft,
  tools,
  foot,
  empty,
  className = '',
  msgUrl,
  onPut,
  meId,
  staff,
}) {
  const say = useToast();
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState(null); // the message I'm changing: { id, text }
  const body = useRef(null);
  // keep the newest message in view
  useEffect(() => {
    if (body.current) body.current.scrollTop = body.current.scrollHeight;
  }, [msgs, typing]);

  const send = async (raw) => {
    const text = String(raw ?? draft).trim();
    if (!text) return;
    if (editing && raw == null) return saveEdit(text);
    if (raw == null) setDraft('');
    if (!(await onSend(text)) && raw == null) setDraft(text); // not sent: keep the words
  };

  // edit and delete my own messages (the ⋮ on a message, or a long press)
  const startEdit = (m) => (setEditing({ id: m.id, text: m.body }), setDraft(m.body));
  const stopEdit = () => (setEditing(null), setDraft(''));
  const saveEdit = async (text) => {
    try {
      onPut((await api(msgUrl + '/' + editing.id, { method: 'PATCH', body: { text } })).message);
      stopEdit();
    } catch (e) {
      say(e.message);
    }
  };
  const delMsg = async (m) => onPut((await api(msgUrl + '/' + m.id, { method: 'DELETE' })).message);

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
          const own = side === 'guest' ? m.from_guest : String(m.staff_id) === String(meId);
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
                <div className={'lc-m ' + (mine ? 'me' : 'them') + (m.deleted_at ? '' : ' has-msgm')}>
                  {/* ⋮: copy, edit, delete (only mine can be changed, and not once the chat is closed) */}
                  {!m.deleted_at && (
                    <MsgMenu text={m.body} mine={own && !foot} sentAt={m.created_at} onEdit={() => startEdit(m)} onDelete={() => delMsg(m)} />
                  )}
                  {/* hostel side: who at the hostel sent a reply that isn't mine */}
                  {side === 'staff' && mine && !own && staff && <b className="lc-by">{byLine(staff[String(m.staff_id)])}</b>}
                  {m.deleted_at ? <Deleted /> : <span>{m.body}</span>}
                  <small>
                    {time(m.created_at)}
                    <Edited m={m} />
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

      {/* changing a message: the old words and ✕ */}
      {editing && !foot && (
        <div className="msg-editbar lc-editbar">
          <Icon name="edit" size={14} />
          <span>Editing: {editing.text}</span>
          <button type="button" onClick={stopEdit} aria-label="Cancel editing">
            <Icon name="close" size={14} />
          </button>
        </div>
      )}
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
          <SendBtn className="lc-send" editing={!!editing} onClick={() => send()} />
        </div>
      )}
    </div>
  );
}

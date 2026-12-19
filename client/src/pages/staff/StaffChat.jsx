import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useSearchParams } from 'react-router-dom';
import Icon from '../../components/Icon.jsx';
import { api } from '../../lib/api.js';
import { useToast } from '../../lib/toast.jsx';
import { staffInitials } from './staffUtil.js';
import { agxSound } from '../../lib/sound.js';
import { isMuted, setMuted, setViewing } from '../../lib/staffAlert.js';
import { VoiceButton, VoiceNote, postVoice } from '../../components/Voice.jsx';
import MsgMenu, { Deleted, Edited } from '../../components/MsgMenu.jsx';

const hm = (t) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const first = (n) => String(n || '').split(/\s+/)[0];
const QUICK = ['Thanks, we are checking this now.', 'Please send a photo of the room and your Ghana Card.', 'Done. Anything else?'];
const EMPTY = {
  mine: (me) => (me.away ? 'You are set to Away, so no new chats come to you.' : 'No chats assigned to you. Check Waiting.'),
  waiting: () => 'Nobody is waiting. Nice work.',
  open: () => 'No open chats.',
  solved: () => 'No solved chats yet.',
};

// the small tag on a chat: Waiting, Solved, You, or who has it
const tagOf = (c, me) =>
  c.status === 'waiting'
    ? { t: 'Waiting', cls: 'wait' }
    : c.status === 'solved'
      ? { t: 'Solved', cls: 'done' }
      : { t: String(c.assignee) === String(me.id) ? 'You' : first(c.assigneeName), cls: 'open' };

// a round picture or initials
function Ava({ name, photo, cls = '' }) {
  return <span className={'sxc-av ' + cls}>{photo ? <img className="av-img" src={photo} alt="" /> : staffInitials(name)}</span>;
}

// Chat: Team chat and people's help chats (Mine, Waiting, All open for the manager, Solved), and the open chat
export default function StaffChat({ me, socket, wide, onChange }) {
  const say = useToast();
  const isMgr = me.role === 'manager' && me.can?.chats !== false; // sees all chats and can move them
  const [params, setParams] = useSearchParams();
  const openId = params.get('c') || '';
  const [tab, setTab] = useState('mine');
  const [list, setList] = useState(null);
  const [th, setTh] = useState(null); // the open chat: { chat, msgs } or { team: true, msgs, members }
  const [people, setPeople] = useState([]); // teammates a manager can move a chat to
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState(null); // my message being changed: { id, text }
  const [note, setNote] = useState(false);
  const [typing, setTyping] = useState(false);
  const [busy, setBusy] = useState(false);
  const typedAt = useRef(0);
  const typeT = useRef(null);
  const end = useRef(null);
  const openRef = useRef(openId);
  openRef.current = openId;
  const [muted, setMute] = useState(() => isMuted(me.id));

  // tell the server which chat is on screen (none while the tab is hidden), so phone alerts skip it
  useEffect(() => {
    if (!socket) return;
    const say = () => {
      const id = !document.hidden && /^\d+$/.test(openId) ? openId : null;
      setViewing(id);
      socket.emit('help:view', { chatId: id });
    };
    say();
    socket.on('connect', say);
    document.addEventListener('visibilitychange', say);
    return () => {
      socket.off('connect', say);
      document.removeEventListener('visibilitychange', say);
      setViewing('');
      socket.emit('help:view', { chatId: null });
    };
  }, [socket, openId]);

  const loadList = useCallback(
    () =>
      api('/staff/chats')
        .then(setList)
        .catch((e) => say(e.message)),
    [say],
  );
  const loadThread = useCallback(
    (id = openRef.current) => {
      if (!id) return setTh(null);
      const p =
        id === 'team' ? api('/staff/team-chat').then((d) => ({ team: true, ...d })) : api('/staff/chats/' + id).then((d) => ({ chat: d.chat, msgs: d.msgs }));
      return p
        .then((d) => {
          if (openRef.current === id) setTh(d);
          onChange?.();
        })
        .catch((e) => {
          say(e.message);
          setParams({}, { replace: true });
        });
    },
    [onChange, say, setParams],
  );

  useEffect(() => {
    loadList();
  }, [loadList]);
  useEffect(() => {
    setTh(null);
    setDraft('');
    setNote(false);
    setTyping(false);
    loadThread(openId);
    setEditing(null); // another chat: stop changing a message
  }, [openId, loadThread]);
  // the manager's list of teammates for "Assign to" (fresh each time a chat opens, so online/away is current)
  useEffect(() => {
    if (isMgr && openId && openId !== 'team')
      api('/staff/chat-people')
        .then((d) => setPeople(d.people))
        .catch(() => {});
  }, [isMgr, openId, me.away]);

  // live: chats changing, Team chat messages, the person typing
  useEffect(() => {
    if (!socket) return;
    const onChat = ({ chatId }) => {
      loadList();
      if (chatId === openRef.current) {
        setTyping(false);
        loadThread(chatId);
      }
    };
    const onTeam = () => {
      loadList();
      if (openRef.current === 'team') loadThread('team');
    };
    const onTyping = ({ chatId }) => {
      if (chatId !== openRef.current) return;
      setTyping(true);
      clearTimeout(typeT.current);
      typeT.current = setTimeout(() => setTyping(false), 3500);
    };
    socket.on('help:chat', onChat);
    socket.on('team:msg', onTeam);
    socket.on('help:typing', onTyping);
    socket.on('help:access', loadList);
    return () => {
      socket.off('help:chat', onChat);
      socket.off('team:msg', onTeam);
      socket.off('help:typing', onTyping);
      socket.off('help:access', loadList);
    };
  }, [socket, loadList, loadThread]);

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [th, typing]);

  // opening a chat pops and closing it falls, the same sounds as the chat on the user side
  const open = (id) => (id !== openId && agxSound('msg'), setParams({ c: id }, { replace: !!openId }));
  const close = () => (agxSound('exit'), setParams({}, { replace: true }));

  // Take, Mark as solved, Assign to
  const act = async (path, body, done) => {
    try {
      await api('/staff/chats/' + th.chat.id + '/' + path, { method: 'POST', body });
      say(done);
      loadList();
      loadThread();
    } catch (e) {
      say(e.message);
    }
  };
  const send = async (text = draft) => {
    text = text.trim();
    if (!text || busy) return;
    setBusy(true);
    try {
      if (editing) await api(msgUrl(editing), { method: 'PATCH', body: { text } });
      else if (th.team) await api('/staff/team-chat', { method: 'POST', body: { text } });
      else await api('/staff/chats/' + th.chat.id + '/send', { method: 'POST', body: { text, note } });
      setEditing(null);
      setDraft('');
      loadList();
      loadThread();
    } catch (e) {
      say(e.message);
    } finally {
      setBusy(false);
    }
  };
  // edit and delete my own messages (the ⋮ on a message)
  const msgUrl = (m) => (th.team ? '/staff/team-chat/' : '/staff/chats/' + th.chat.id + '/messages/') + m.id;
  const startEdit = (m) => (setEditing({ id: m.id, text: m.body }), setDraft(m.body));
  const stopEdit = () => (setEditing(null), setDraft(''));
  const delMsg = async (m) => (await api(msgUrl(m), { method: 'DELETE' }), loadList(), loadThread());
  // a message's words or voice note, with its ⋮ (own: whether I wrote it)
  const bodyOf = (m, own) =>
    m.deleted_at ? (
      <Deleted />
    ) : (
      <>
        <MsgMenu text={m.voice_secs ? '' : m.body} mine={own} sentAt={m.created_at} onEdit={() => startEdit(m)} onDelete={() => delMsg(m)} />
        {voiceOf(m)}
      </>
    );
  const bub = (m) => (m.deleted_at ? '' : ' has-msgm');
  // a voice note: to the team, to the person, or a private note
  const sendVoice = async (blob, secs) => {
    await postVoice(th.team ? '/staff/team-chat/voice' : '/staff/chats/' + th.chat.id + '/voice' + (note ? '?note=1' : ''), blob, secs);
    loadList();
    loadThread();
  };
  // where a voice note in the open thread plays from (null once it expired)
  const voiceOf = (m) =>
    m.voice_secs ? (
      <VoiceNote
        src={m.voice_on ? (th.team ? '/api/staff/team-chat/voice/' : '/api/staff/chats/' + th.chat.id + '/voice/') + m.id : null}
        secs={m.voice_secs}
        mine={th.team ? String(m.staff_id) === String(me.id) : m.kind === 'staff'}
      />
    ) : (
      m.body
    );
  const onDraft = (e) => {
    setDraft(e.target.value);
    if (th?.chat && !note && Date.now() - typedAt.current > 2000) {
      typedAt.current = Date.now();
      socket?.emit('help:typing', { chatId: String(th.chat.id) });
    }
  };

  if (!list) return null;
  const nWait = list.chats.filter((c) => c.status === 'waiting').length;
  const tabs = [
    ['mine', 'Mine', 'user'],
    ['waiting', 'Waiting' + (nWait ? ' (' + nWait + ')' : ''), 'bell'],
    ...(isMgr ? [['open', 'All open', 'chat']] : []),
    ['solved', 'Solved', 'check'],
  ];
  const shown = list.chats.filter((c) =>
    tab === 'waiting'
      ? c.status === 'waiting'
      : tab === 'solved'
        ? c.status === 'solved'
        : tab === 'open'
          ? c.status === 'open'
          : c.status === 'open' && String(c.assignee) === String(me.id),
  );
  const t = list.team;

  // ---------- the open chat ----------
  let thread = null;
  if (openId) {
    const c = th?.chat;
    const mine = c && String(c.assignee) === String(me.id);
    const canType = th && (th.team || c.status !== 'solved');
    thread = (
      <div className="sx-thread">
        <div className="sxt-head">
          <button className="ib gh" onClick={close} aria-label="Back to chats">
            <Icon name="back" />
          </button>
          {th?.team ? <Ava name="Team chat" cls="team" /> : <Ava name={c?.name || ''} photo={c?.photo} />}
          <div className="sxt-who">
            <b>{th?.team ? 'Team chat' : c?.name || ''}</b>
            <small>{th?.team ? 'Staff only · ' + th.members + ' members' : c ? c.role + ' · ' + (c.phone || 'no phone') : ''}</small>
          </div>
        </div>

        {/* status, Take chat, Mark as solved, Assign to */}
        {c && (
          <div className="sxt-bar">
            <div className="sxt-row">
              <span className={'sxt-pill ' + tagOf(c, me).cls}>
                {c.status === 'waiting' ? 'Waiting' : c.status === 'solved' ? 'Solved' : mine ? 'With you' : 'With ' + first(c.assigneeName)}
              </span>
              <small>
                {c.status === 'waiting'
                  ? 'Nobody has picked this up yet.'
                  : c.status === 'solved'
                    ? 'Solved by ' +
                      (c.solvedBy === 'user' ? first(c.name) : c.solvedBy === 'auto' ? 'no reply for 24 hours' : first(c.solvedBy) || 'the team') +
                      (c.stars ? ' · Rated ' + c.stars + ' of 5' : '')
                    : 'Closes by itself after 24 hours with no reply.'}
              </small>
              {c.status === 'waiting' && (
                <button className="btn pri sm" onClick={() => act('take', {}, 'This chat is now yours.')}>
                  Take chat
                </button>
              )}
              {c.status === 'open' && (mine || isMgr) && (
                <button className="btn sec sm" onClick={() => act('solve', {}, 'Marked as solved. ' + first(c.name) + ' can start a new chat any time.')}>
                  Mark as solved
                </button>
              )}
            </div>
            {isMgr && c.status !== 'solved' && (
              <div className="sxt-assign">
                <small>Assign to</small>
                {people.map((p) => (
                  <button
                    key={p.id}
                    className={'seg' + (String(c.assignee) === String(p.id) ? ' on' : '')}
                    onClick={() => String(c.assignee) !== String(p.id) && act('assign', { staffId: p.id }, 'Chat moved to ' + first(p.name) + '.')}
                  >
                    {first(p.name) + (p.online ? ' · online' : ' · away')}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* the messages */}
        <div className="sxt-msgs">
          {th?.team && <div className="sxt-teamnote">Staff only · tenants and landlords never see this</div>}
          {th?.msgs.map((m) => {
            if (th.team) {
              const own = String(m.staff_id) === String(me.id);
              return (
                <div key={m.id} className={'sxt-m ' + (own ? 'me' : 'them') + bub(m)}>
                  {!own && <small className="sxt-top">{m.by || 'Former staff'}</small>}
                  {bodyOf(m, own)}
                  <small>
                    {(own ? first(me.name) + ' (you) · ' : '') + hm(m.created_at)}
                    <Edited m={m} />
                  </small>
                </div>
              );
            }
            if (m.kind === 'system')
              return (
                <div key={m.id} className="sxt-m sys">
                  {m.body}
                </div>
              );
            if (m.kind === 'note')
              return (
                <div key={m.id} className={'sxt-m note' + bub(m)}>
                  <small className="sxt-top">
                    <Icon name="file" size={12} /> Private note · {first(m.by)}
                    {String(m.staff_id) === String(me.id) ? ' (you)' : ''}
                  </small>
                  {bodyOf(m, String(m.staff_id) === String(me.id))}
                  <small>
                    {hm(m.created_at)}
                    <Edited m={m} />
                  </small>
                </div>
              );
            const staff = m.kind === 'staff';
            const own = staff && String(m.staff_id) === String(me.id);
            return (
              <div key={m.id} className={'sxt-m ' + (staff ? 'me' : 'them') + bub(m)}>
                {bodyOf(m, own)}
                <small>
                  {(staff ? first(m.by) + (own ? ' (you)' : '') + ' · ' : '') + hm(m.created_at)}
                  <Edited m={m} />
                </small>
              </div>
            );
          })}
          {typing && <div className="sxt-m them sxt-typing">typing…</div>}
          <span ref={end} />
        </div>

        {/* reply, private note or Team chat message */}
        {canType && (
          <div className="sxt-foot">
            {!th.team && (
              <div className="segs">
                <button className={'seg' + (!note ? ' on' : '')} onClick={() => setNote(false)}>
                  Reply to user
                </button>
                <button className={'seg' + (note ? ' on' : '')} onClick={() => setNote(true)}>
                  Private note
                </button>
              </div>
            )}
            {note && <span className="sxt-notehint">Only the team sees private notes. {c.name} won't see this.</span>}
            {!th.team && !note && (
              <div className="sxt-quick">
                {QUICK.map((q) => (
                  <button key={q} className="seg" onClick={() => send(q)}>
                    {q}
                  </button>
                ))}
              </div>
            )}
            {/* changing a message: the old words and ✕ */}
            {editing && (
              <div className="msg-editbar">
                <Icon name="edit" size={14} />
                <span>Editing: {editing.text}</span>
                <button type="button" onClick={stopEdit} aria-label="Cancel editing">
                  <Icon name="close" size={14} />
                </button>
              </div>
            )}
            <div className="sxt-send">
              <input
                className={'in' + (note ? ' note' : '')}
                value={draft}
                onChange={onDraft}
                onKeyDown={(e) => e.key === 'Enter' && send()}
                placeholder={th.team ? 'Message the team…' : note ? 'Write a note for the team…' : 'Type a reply…'}
                aria-label="Message"
              />
              {!editing && <VoiceButton onSend={sendVoice} disabled={busy} />}
              <button className="btn pri" onClick={() => send()} disabled={busy}>
                {editing ? 'Save' : 'Send'}
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }
  const root = document.querySelector('.sx-root');

  return (
    <>
      {list.access && (
        <div className="segs sxc-tabs" role="group" aria-label="Show chats">
          {tabs.map(([k, label, ic]) => (
            <button key={k} className={'seg' + (tab === k ? ' on' : '')} onClick={() => setTab(k)}>
              <Icon name={ic} size={15} />
              {label}
            </button>
          ))}
        </div>
      )}

      {/* sound for new chats and messages: on or off, kept on this device */}
      <button
        className={'sxc-mute' + (muted ? ' off' : '')}
        onClick={() => (setMuted(me.id, !muted), setMute(!muted))}
        aria-pressed={!muted}
      >
        <Icon name="speaker" size={15} />
        {muted ? 'Chat sound off' : 'Chat sound on'}
      </button>

      {/* Team chat, then the chats in this tab */}
      <div className="card sxc-list">
        <button className={'sxc-row' + (openId === 'team' ? ' on' : '')} onClick={() => open('team')}>
          <Ava name="Team chat" cls={t.unread ? 'new' : ''} />
          <span className="sxc-t">
            <span className="sxc-top">
              <b>Team chat</b>
              <span className="sxc-role">Staff only</span>
              <small>{t.last ? hm(t.last.created_at) : ''}</small>
            </span>
            <small className="sxc-last">{t.last ? first(t.last.name) + ': ' + (t.last.voice_secs ? '🎤 Voice note' : t.last.body) : t.members + ' members · say hello to the team'}</small>
          </span>
          {t.unread > 0 && <i className="sxc-dot" />}
        </button>
        {shown.map((c) => {
          const g = tagOf(c, me);
          return (
            <button key={c.id} className={'sxc-row' + (openId === String(c.id) ? ' on' : '')} onClick={() => open(String(c.id))}>
              <Ava name={c.name} photo={c.photo} cls={c.unread ? 'new' : ''} />
              <span className="sxc-t">
                <span className="sxc-top">
                  <b>{c.name}</b>
                  <span className="sxc-role">{c.role}</span>
                  {g.t && <span className={'sxc-tag ' + g.cls}>{g.t}</span>}
                  <small>{hm(c.lastAt)}</small>
                </span>
                <small className="sxc-last">{c.last}</small>
              </span>
              {c.unread && <i className="sxc-dot" />}
            </button>
          );
        })}
      </div>
      {list.access && shown.length === 0 && <div className="card sx-none">{EMPTY[tab](me)}</div>}
      {!list.access && (
        <div className="card sxc-noacc">
          <span className="sxc-noacc-ic">
            <Icon name="info" size={18} />
          </span>
          <span>
            <b>You can't answer users' chats yet</b>
            You can use Team chat. Ask the manager to give you chat access.
          </span>
        </div>
      )}
      <span className="sx-fine">New chats go to the online team member with the fewest open chats. If nobody is online they wait here.</span>

      {/* the open chat: over the page on phones, beside the list on tablet and PC */}
      {root && thread && createPortal(thread, root)}
      {root &&
        wide &&
        !openId &&
        createPortal(
          <div className="sx-thread sx-pick">
            <span className="sx-pick-ic">
              <Icon name="chat" size={28} />
            </span>
            <b>Pick a chat</b>
            <span>Choose a conversation on the left to read and reply.</span>
          </div>,
          root,
        )}
    </>
  );
}

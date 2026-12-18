import { useCallback, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import Sheet from './Sheet.jsx';
import Icon from './Icon.jsx';
import { api } from '../lib/api.js';
import { VoiceButton, VoiceNote, postVoice } from './Voice.jsx';
import '../pages/help/help.css';

const hm = (t) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

// the line at the top: who is helping, waiting, ended, or whether the team is online
const statusOf = (chat, on) =>
  chat?.status === 'open'
    ? { text: (chat.helper || 'A team member') + ' is helping you', cls: 'on' }
    : chat?.status === 'waiting'
      ? { text: 'Waiting for the next free team member', cls: 'wait' }
      : chat?.status === 'solved'
        ? { text: 'This chat has ended', cls: 'off' }
        : on
          ? { text: 'The team is online · usually replies in a few minutes', cls: 'on' }
          : { text: "We're offline · Mon to Sat, 8am to 6pm. Leave a message.", cls: 'off' };

// Live chat with the AGENTX team (app accounts, or hostel students with as="student")
export default function HelpChat({ onClose, onBack, as = 'user', draft: firstDraft = '', corner = '' }) {
  const q = as === 'student' ? '?as=student' : '';
  const [d, setD] = useState(null); // { chat, msgs, teamOn }
  const [draft, setDraft] = useState(firstDraft);
  const [fresh, setFresh] = useState(false); // "Start a new chat" was tapped
  const [typing, setTyping] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const sock = useRef(null);
  const end = useRef(null);
  const typedAt = useRef(0);
  const typeT = useRef(null);

  const load = useCallback(
    () =>
      api('/help/chat' + q)
        .then(setD)
        .catch((e) => setErr(e.message)),
    [q],
  );

  // live: new messages, the team typing, the team coming online or going offline
  useEffect(() => {
    load();
    const s = io('/help', { withCredentials: true, auth: { as } });
    sock.current = s;
    s.on('help:msg', () => {
      setTyping(false);
      load();
    });
    s.on('help:typing', () => {
      setTyping(true);
      clearTimeout(typeT.current);
      typeT.current = setTimeout(() => setTyping(false), 3500);
    });
    s.on('help:team', ({ on }) => setD((x) => x && { ...x, teamOn: on }));
    return () => {
      clearTimeout(typeT.current);
      s.disconnect();
    };
  }, [as, load]);

  // keep the newest message in view
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [d, typing]);

  const send = async () => {
    const text = draft.trim();
    if (!text || busy) return;
    setBusy(true);
    try {
      await api('/help/send' + q, { method: 'POST', body: { text } });
      setDraft('');
      setFresh(false);
      setErr('');
      await load();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };
  // a voice note to the team (starts a new chat like a typed message)
  const sendVoice = async (blob, secs) => {
    await postVoice('/help/voice' + q, blob, secs);
    setFresh(false);
    setErr('');
    await load();
  };
  const act = async (path, body) => {
    try {
      await api('/help/' + path + q, { method: 'POST', body });
      setErr('');
      await load();
    } catch (e) {
      setErr(e.message);
    }
  };
  // tell the team "typing…", at most every 2 seconds
  const onDraft = (e) => {
    setDraft(e.target.value);
    if (Date.now() - typedAt.current > 2000) {
      typedAt.current = Date.now();
      sock.current?.emit('help:typing');
    }
  };

  const chat = fresh ? null : d?.chat;
  const st = statusOf(chat, d?.teamOn);
  const ended = chat?.status === 'solved';
  const past = (d?.chat?.past || 0) + (fresh && d?.chat ? 1 : 0);
  return (
    <Sheet
      title="Live chat"
      onClose={onClose}
      onBack={onBack}
      corner={corner}
      className="hc-sheet"
      foot={
        d &&
        !ended && (
          <div className="hc-foot">
            <input
              className="in"
              value={draft}
              onChange={onDraft}
              onKeyDown={(e) => e.key === 'Enter' && send()}
              placeholder="Type a message…"
              aria-label="Message"
              autoFocus
            />
            <VoiceButton onSend={sendVoice} disabled={busy} />
            <button className="btn pri msg-send" onClick={send} disabled={busy}>
              Send
            </button>
          </div>
        )
      }
    >
      {!d && !err && <p className="muted">Loading your chat…</p>}
      {d && (
        <>
          {/* who is helping, or whether the team is online */}
          <div className={'hc-st ' + st.cls}>
            <i />
            <span>{st.text}</span>
            {chat && !ended && (
              <button className="btn ghost sm hc-end" onClick={() => act('end')}>
                End chat
              </button>
            )}
          </div>
          {past > 0 && <small className="hc-past">{past + (past === 1 ? ' earlier chat is' : ' earlier chats are') + ' saved'}</small>}

          {/* the messages */}
          <div className="hc-msgs">
            {(fresh ? [] : d.msgs).map((m) =>
              m.kind === 'system' ? (
                <div key={m.id} className="hc-m sys">
                  {m.body}
                </div>
              ) : (
                <div key={m.id} className={'hc-m ' + (m.kind === 'user' ? 'me' : 'them')}>
                  {m.voice_secs ? <VoiceNote src={m.voice_on ? `/api/help/voice/${m.id}${q}` : null} secs={m.voice_secs} mine={m.kind === 'user'} /> : m.body}
                  <small>{(m.kind === 'staff' && m.by ? m.by + ' · ' : '') + hm(m.created_at)}</small>
                </div>
              ),
            )}
            {typing && !ended && <div className="hc-m them hc-typing">{chat?.helper || 'The team'} is typing…</div>}
          </div>

          {/* ended: stars, then start again */}
          {ended && (
            <div className="card hc-done">
              <b>Chat ended</b>
              {!chat.stars ? (
                <>
                  <span>How did we do? Tap a star.</span>
                  <div className="fb-stars sm">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button key={n} className="fb-star" onClick={() => act('rate', { stars: n })} aria-label={n + (n === 1 ? ' star' : ' stars')}>
                        <Icon name="star" />
                      </button>
                    ))}
                  </div>
                </>
              ) : (
                <span className="hc-rated">{'You gave this chat ' + chat.stars + (chat.stars === 1 ? ' star' : ' stars') + '. Thank you!'}</span>
              )}
              <button className="btn pri" onClick={() => setFresh(true)}>
                Start a new chat
              </button>
              <small>Your messages stay saved here.</small>
            </div>
          )}
          <span ref={end} />
        </>
      )}
      {err && <span className="err">{err}</span>}
    </Sheet>
  );
}

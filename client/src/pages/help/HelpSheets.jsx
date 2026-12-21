import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Sheet from '../../components/Sheet.jsx';
import Icon from '../../components/Icon.jsx';
import { api } from '../../lib/api.js';
import HelpChat from '../../components/HelpChat.jsx';
import { useLiveOpen } from '../../lib/liveHours.js';

// the help address people email: VITE_SUPPORT_EMAIL in client/.env (the project Gmail while testing)
export const SUPPORT_EMAIL = import.meta.env.VITE_SUPPORT_EMAIL || 'support@myagentxrent.com';
const FB_WORDS = ['Tap a star to rate', 'Poor', 'Okay', 'Good', 'Very good', 'Excellent'];

// Help & contact: email AGENTX, live chat with the AGENTX team, rent help
// onLeave: closes every pop-up when Rent help opens its page (defaults to onClose); onBack: back to the pop-up it came from
// Live chat's ✕ closes everything; its ‹ comes back here.
export function HelpSheet({ onClose, onBack, onLeave = onClose, helpPath, corner = '' }) {
  const nav = useNavigate();
  const [chat, setChat] = useState(false);
  const liveOn = useLiveOpen(); // Live chat shows only in its hours
  if (chat) return <HelpChat onClose={onLeave} onBack={() => setChat(false)} corner={corner && 'next'} />;
  return (
    <Sheet title="Help & contact" onClose={onClose} onBack={onBack} corner={corner}>
      <div className="card" style={{ overflow: 'hidden' }}>
        <a className="srow" href={'mailto:' + SUPPORT_EMAIL}>
          <Icon name="mail" />
          <span className="grow">
            Email AGENTX<small>{SUPPORT_EMAIL}</small>
          </span>
        </a>
        {liveOn && (
          <button className="srow" onClick={() => setChat(true)}>
            <Icon name="chat" />
            <span className="grow">
              Live chat<small>Chat with the AGENTX team</small>
            </span>
          </button>
        )}
        {helpPath && (
          <button className="srow" onClick={() => (onLeave(), nav(helpPath))}>
            <Icon name="scale" />
            <span className="grow">
              Rent help<small>Your rights as a tenant or landlord</small>
            </span>
          </button>
        )}
      </div>
    </Sheet>
  );
}

// Help for hostel staff: live chat with the AGENTX team, Rate AGENTX, email
// as/ratePath: students chat and rate as themselves (as="student", ratePath="/student/feedback")
// Live chat and Rate AGENTX: ✕ closes everything (just the chat button is left), ‹ comes back to this list.
// top: shown above the help rows (the hostel's chats with students)
export function HostelHelpSheet({ onClose, corner = '', as, ratePath, title = 'Help', top }) {
  const [sub, setSub] = useState('');
  const liveOn = useLiveOpen(); // Live chat shows only in its hours
  if (sub === 'chat') return <HelpChat as={as} onClose={onClose} onBack={() => setSub('')} corner={corner && 'next'} />;
  if (sub === 'rate') return <RateSheet path={ratePath} onClose={onClose} onBack={() => setSub('')} corner={corner && 'next'} />;
  return (
    <Sheet title={title} onClose={onClose} corner={corner} className={top ? 'ms-sheet' : undefined}>
      {top}
      <div className="card" style={{ overflow: 'hidden' }}>
        {liveOn && (
          <button className="srow" onClick={() => setSub('chat')}>
            <Icon name="chat" />
            <span className="grow">
              Live chat<small>Chat with the AGENTX team</small>
            </span>
          </button>
        )}
        <button className="srow" onClick={() => setSub('rate')}>
          <Icon name="star" />
          <span className="grow">
            Rate AGENTX<small>Tell us what works and what to fix</small>
          </span>
        </button>
        <a className="srow" href={'mailto:' + SUPPORT_EMAIL}>
          <Icon name="mail" />
          <span className="grow">
            Email AGENTX<small>{SUPPORT_EMAIL}</small>
          </span>
        </a>
      </div>
    </Sheet>
  );
}

// Rate AGENTX: stars and a note; saved for the AGENTX team (students send theirs to their own path)
export function RateSheet({ onClose, onBack, path = '/account/feedback', corner = '' }) {
  const [stars, setStars] = useState(0);
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(0); // stars of the rating just sent

  const send = async () => {
    if (!stars) return setErr('Tap a star to rate first');
    setBusy(true);
    try {
      await api(path, { method: 'POST', body: { stars, note: note.trim() } });
      setSent(stars);
      setStars(0);
      setNote('');
      setErr('');
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet title="Rate AGENTX" onClose={onClose} onBack={onBack} corner={corner}>
      {sent ? (
        <div className="card fb-done">
          <span className="fb-done-ic">
            <Icon name="star" />
          </span>
          <b>Thanks for your feedback</b>
          <span>
            {sent <= 3
              ? 'Sorry it is not working well yet. The team will read what you wrote and work on it.'
              : 'Glad AGENTX is helping. The team reads every rating.'}
          </span>
          <button className="btn sec" onClick={() => setSent(0)}>
            Send more feedback
          </button>
        </div>
      ) : (
        <>
          <div className="card fb-card">
            <p className="fb-q">How is AGENTX working for you?</p>
            <div className="fb-stars" role="radiogroup" aria-label="Your rating">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  className={'fb-star' + (n <= stars ? ' on' : '')}
                  onClick={() => (setStars(n), setErr(''))}
                  role="radio"
                  aria-checked={n === stars}
                  aria-label={n + (n === 1 ? ' star' : ' stars')}
                >
                  <Icon name="star" />
                </button>
              ))}
            </div>
            <b className={'fb-word' + (stars ? ' on' : '')}>{FB_WORDS[stars]}</b>
          </div>
          <label className="fb-sec">
            <span className="fb-lab">{stars && stars <= 3 ? 'What went wrong? What should we fix first?' : 'What would make AGENTX even better?'}</span>
            <textarea
              className="in fb-ta"
              rows={4}
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value.slice(0, 500))}
              placeholder="Write here (optional)"
            />
            <small className="fb-count">{note.length}/500</small>
          </label>
          {err && <span className="err">{err}</span>}
          <button className="btn pri block" onClick={send} disabled={busy}>
            {busy ? 'Please wait…' : 'Send feedback'}
          </button>
        </>
      )}
    </Sheet>
  );
}

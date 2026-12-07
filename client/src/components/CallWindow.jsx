import { useRef, useState } from 'react';
import Icon from './Icon.jsx';

const initialsOf = (name) => name.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
const clock = (s) => String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');

// why a free call could not connect, as the caller reads it
const OFF = {
  offline: (f) => f + ' is not on the internet right now, so the free call could not connect.',
  declined: (f) => f + " can't talk right now. Send a chat and they will reply when they can.",
  noanswer: (f) => f + ' did not answer. Try again in a little while, or send a chat.',
  mic: () => 'AGENTX needs your microphone for calls. Allow it in your browser, then try again.',
  error: () => 'The call could not start. Check your connection and try again.',
};

// The call window: a card in the corner, full screen, or a small strip. Drag it by the top bar.
export default function CallWindow({ call: c, answer, decline, end, close, retry, mute, speaker, size, phoneCall, getCredit }) {
  const first = c.who.split(/\s+/)[0];
  const [pos, setPos] = useState(null);
  const box = useRef(null);
  const status = c.live ? clock(c.secs) : c.phase;

  // drag the card around the screen (not when it fills the screen)
  const drag = (e) => {
    if (c.size === 'max' || e.target.closest('button:not(.cmini-main)')) return;
    const r = box.current.getBoundingClientRect();
    const dx = e.clientX - r.left;
    const dy = e.clientY - r.top;
    const move = (ev) =>
      setPos({
        left: Math.min(Math.max(8, ev.clientX - dx), window.innerWidth - r.width - 8),
        top: Math.min(Math.max(8, ev.clientY - dy), window.innerHeight - r.height - 8),
      });
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  const at = pos && c.size !== 'max' ? { left: pos.left, top: pos.top, right: 'auto', bottom: 'auto', margin: 0 } : undefined;

  return (
    <div ref={box} className={'call' + (c.size === 'max' ? ' cmax' : c.size === 'min' ? ' cmin' : '')} style={at} role="dialog" aria-label="Call">
      {/* top bar: drag handle, title, make small, fill the screen */}
      <div className="ctop" onPointerDown={drag}>
        <span className="cgrab" title="Drag to move">
          <i></i>
          <i></i>
          <i></i>
        </span>
        <span className="ctop-t">{c.kind === 'phone' ? 'Phone call' : 'AGENTX call'}</span>
        <button className="cwin" onClick={() => size('min')} aria-label="Make the call window small" title="Minimise">
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" className="cwin-ic">
            <path d="M6 12h12" />
          </svg>
        </button>
        <button
          className="cwin"
          onClick={() => size(c.size === 'max' ? 'card' : 'max')}
          aria-label={c.size === 'max' ? 'Make the call window smaller' : 'Fill the screen'}
          title={c.size === 'max' ? 'Make the call window smaller' : 'Fill the screen'}
        >
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" className="cwin-ic">
            <path d={c.size === 'max' ? 'M9 4v5H4 M15 4v5h5 M9 20v-5H4 M15 20v-5h5' : 'M4 9V4h5 M20 9V4h-5 M4 15v5h5 M20 15v5h-5'} />
          </svg>
        </button>
      </div>

      {/* the small strip: tap to open again, or end */}
      <div className="cmini" onPointerDown={drag}>
        <button className="cmini-main" onClick={() => size('card')} aria-label="Open the call window">
          <span className="cmini-av">{initialsOf(c.who)}</span>
          <span className="cmini-t">
            <b>{c.who}</b>
            <small>{status}</small>
          </span>
        </button>
        <button className="cmini-end" onClick={c.incoming ? decline : c.off ? close : end} aria-label="End call">
          <Icon name="phone" />
        </button>
      </div>

      <span className="badge call-badge">
        <Icon name="shield" size={14} /> {c.kind === 'phone' ? 'Phone call' : 'Internet call'}
      </span>

      {/* who and how the call is going */}
      <div className="call-who">
        <span className={'call-av' + (c.live || c.off ? '' : ' ring')}>{initialsOf(c.who)}</span>
        <b className="call-name">{c.who}</b>
        <span className="call-sub">{c.sub}</span>
        <b className="call-st">{status}</b>
      </div>

      {/* someone is calling: answer or decline */}
      {c.incoming && (
        <div className="call-in">
          <button className="call-round red" onClick={decline} aria-label="Decline">
            <Icon name="phone" size={24} />
          </button>
          <button className="call-round green" onClick={answer} aria-label="Answer">
            <Icon name="phone" size={24} />
          </button>
        </div>
      )}

      {/* during the call: speaker, mute, phone call (not in use), end */}
      {!c.incoming && !c.off && (
        <>
          <div className="call-btns">
            <button className={'cb' + (c.speaker ? ' on' : '')} onClick={speaker}>
              <span>
                <Icon name="speaker" />
              </span>
              Speaker
            </button>
            <button className={'cb' + (c.muted ? ' on' : '')} onClick={mute}>
              <span>
                <Icon name="mic" />
              </span>
              {c.muted ? 'Unmute' : 'Mute'}
            </button>
            <button className="cb" disabled style={{ opacity: 0.45 }}>
              <span>
                <Icon name="phone" />
              </span>
              Phone call
            </button>
          </div>
          <div className="call-endrow">
            <button className="call-round red" onClick={end} aria-label="End call">
              <Icon name="phone" size={26} />
            </button>
          </div>
        </>
      )}

      {/* the free call could not connect */}
      {c.off && (
        <div className="hm-off">
          <p>{OFF[c.offWhy || 'offline'](first)}</p>
          {/* renters: ring their normal phone with call credit (c.credit is set for renters only) */}
          {c.credit != null && (
            <>
              <small>
                {c.credit ? 'You have ' + c.credit + ' min of call credit. Ringing their normal phone uses it.' : 'Get call credit to ring their normal phone. Your number stays private.'}
              </small>
              {c.credit ? (
                <button className="btn pri block" onClick={phoneCall}>
                  <Icon name="phone" /> Ring their phone · uses credit
                </button>
              ) : (
                <button className="btn pri block" onClick={getCredit}>
                  <Icon name="phone" /> Get call credit
                </button>
              )}
            </>
          )}
          <button className="btn block hm-off-sec" onClick={retry}>
            Try the free call again
          </button>
          <button className="btn ghost block hm-off-x" onClick={close}>
            Not now
          </button>
        </div>
      )}
    </div>
  );
}
